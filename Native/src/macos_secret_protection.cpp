#include "posix_key_file.hpp"
#include "agentflow/secret_protection.hpp"
#include <CommonCrypto/CommonCryptor.h>
#include <CommonCrypto/CommonDigest.h>
#include <CommonCrypto/CommonHMAC.h>
#include <Security/Security.h>
#include <array>
#include <cerrno>
#include <cstdlib>
#include <fcntl.h>
#include <memory>
#include <stdexcept>
#include <string_view>
#include <system_error>
#include <sys/stat.h>
#include <type_traits>
#include <utility>
#include <unistd.h>

namespace agentflow {
namespace {
constexpr std::size_t key_size = kCCKeySizeAES256;
constexpr std::size_t nonce_size = kCCBlockSizeAES128;
constexpr std::size_t tag_size = CC_SHA256_DIGEST_LENGTH;
constexpr std::size_t max_secret_size = 1024 * 1024;
constexpr std::string_view protection = "macos-keychain-aes256-hmac-v1";
constexpr std::string_view legacy_file_protection = "macos-keyfile-aes256-hmac-v1";
constexpr std::string_view file_protection = "macos-keyfile-aes256-hmac-v2";

struct CFReleaseObject {
    void operator()(CFTypeRef object) const { CFRelease(object); }
};
template<class T>
using ScopedCF = std::unique_ptr<std::remove_pointer_t<T>, CFReleaseObject>;

template<class Range>
void wipe(Range& bytes) noexcept {
    volatile std::uint8_t* target = bytes.data();
    for (std::size_t index = 0; index < bytes.size(); ++index) target[index] = 0;
}

struct WipedBytes {
    std::vector<std::uint8_t> value;
    ~WipedBytes() { wipe(value); }
};

void checked(OSStatus status, const char* operation) {
    if (status != errSecSuccess)
        throw std::system_error(static_cast<int>(status), std::system_category(), operation);
}

ScopedCF<CFMutableDictionaryRef> key_query() {
    ScopedCF<CFMutableDictionaryRef> query(
        CFDictionaryCreateMutable(nullptr, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks));
    if (!query) throw std::bad_alloc();
    CFDictionarySetValue(query.get(), kSecClass, kSecClassGenericPassword);
    CFDictionarySetValue(query.get(), kSecAttrService, CFSTR("org.xlang-foundation.xmind.credentials.v1"));
    CFDictionarySetValue(query.get(), kSecAttrAccount, CFSTR("repository-key"));
    return query;
}

SecretBytes repository_key(bool create) {
    auto query = key_query();
    CFDictionarySetValue(query.get(), kSecReturnData, kCFBooleanTrue);
    CFTypeRef result = nullptr;
    auto status = SecItemCopyMatching(query.get(), &result);
    if (status == errSecItemNotFound && create) {
        WipedBytes key{std::vector<std::uint8_t>(2 * key_size)};
        checked(SecRandomCopyBytes(kSecRandomDefault, key.value.size(), key.value.data()),
                "Cannot generate xMind Keychain key");
        auto attributes = key_query();
        const ScopedCF<CFDataRef> data(CFDataCreateWithBytesNoCopy(nullptr, key.value.data(),
            static_cast<CFIndex>(key.value.size()), kCFAllocatorNull));
        if (!data) throw std::bad_alloc();
        CFDictionarySetValue(attributes.get(), kSecValueData, data.get());
        const auto saved = SecItemAdd(attributes.get(), nullptr);
        if (saved == errSecSuccess) return SecretBytes(key.value);
        if (saved != errSecDuplicateItem) checked(saved, "Cannot save xMind Keychain key");
        // A second xMind process can enroll the user key while the first is starting.
        status = SecItemCopyMatching(query.get(), &result);
    }
    checked(status, "Cannot read xMind Keychain key");
    const ScopedCF<CFTypeRef> item(result);
    if (!item || CFGetTypeID(item.get()) != CFDataGetTypeID())
        throw std::runtime_error("Invalid xMind Keychain key type");
    const auto data = static_cast<CFDataRef>(item.get());
    if (CFDataGetLength(data) != 2 * key_size)
        throw std::runtime_error("Invalid xMind Keychain key size");
    return SecretBytes({CFDataGetBytePtr(data), 2 * key_size});
}

void check_context(const std::string& context) {
    if (context.empty() || context.size() > 65536)
        throw std::invalid_argument("Invalid secret context");
}

std::array<std::uint8_t, tag_size> authenticate(std::span<const std::uint8_t> key,
    std::string_view scheme, const std::string& context, std::span<const std::uint8_t> encrypted) {
    // Domain separation and the explicit context length bind the bytes to a
    // single repository scope, record ID, purpose and revision.
    const std::array<std::uint8_t, 4> length{
        static_cast<std::uint8_t>(context.size() >> 24), static_cast<std::uint8_t>(context.size() >> 16),
        static_cast<std::uint8_t>(context.size() >> 8), static_cast<std::uint8_t>(context.size())};
    CCHmacContext state{};
    const auto signing_key=key.subspan(key_size);
    CCHmacInit(&state, kCCHmacAlgSHA256, signing_key.data(), signing_key.size());
    CCHmacUpdate(&state, scheme.data(), scheme.size());
    // Bind the encryption half too. Replacing it alone must fail before
    // decryption, even if the resulting bytes happen to have valid padding.
    if(scheme==file_protection)CCHmacUpdate(&state,key.data(),key_size);
    CCHmacUpdate(&state, length.data(), length.size());
    CCHmacUpdate(&state, context.data(), context.size());
    CCHmacUpdate(&state, encrypted.data(), encrypted.size());
    std::array<std::uint8_t, tag_size> tag{};
    CCHmacFinal(&state, tag.data());
    auto state_bytes = std::span(reinterpret_cast<std::uint8_t*>(&state), sizeof(state));
    wipe(state_bytes);
    return tag;
}

std::size_t cipher(CCOperation operation, std::span<const std::uint8_t> key,
    std::span<const std::uint8_t> nonce, std::span<const std::uint8_t> input,
    std::span<std::uint8_t> output) {
    std::size_t written = 0;
    const auto status = CCCrypt(operation, kCCAlgorithmAES, kCCOptionPKCS7Padding,
        key.data(), key.size(), nonce.data(), input.data(), input.size(), output.data(), output.size(), &written);
    if (status != kCCSuccess)
        throw std::system_error(status, std::system_category(), "xMind credential cipher failed");
    return written;
}
}

ProtectedSecret protect_secret(const SecretBytes& secret, const std::string& context) {
    check_context(context);
    if (secret.view().empty()) throw std::invalid_argument("Secret must not be empty");
    if (secret.view().size() > max_secret_size) throw std::length_error("Secret payload exceeds its size limit");
    const auto* path = std::getenv("XMIND_CREDENTIAL_KEY_FILE");
    const auto scheme = path ? file_protection : protection;
    const auto key = path ? read_key_file(path) : repository_key(true);
    std::vector<std::uint8_t> payload(nonce_size + secret.view().size() + kCCBlockSizeAES128);
    checked(SecRandomCopyBytes(kSecRandomDefault, nonce_size, payload.data()), "Cannot generate credential nonce");
    const auto bytes = std::span(payload);
    const auto size = cipher(kCCEncrypt, key.view().first(key_size), bytes.first(nonce_size),
        secret.view(), bytes.subspan(nonce_size));
    payload.resize(nonce_size + size);
    const auto tag = authenticate(key.view(), scheme, context, payload);
    payload.insert(payload.end(), tag.begin(), tag.end());
    return {std::string(scheme), std::move(payload)};
}

SecretBytes reveal_secret(const ProtectedSecret& secret, const std::string& context) {
    check_context(context);
    const auto size = secret.ciphertext.size();
    const auto* path = std::getenv("XMIND_CREDENTIAL_KEY_FILE");
    const std::string_view scheme = secret.protection;
    if (path ? (scheme != file_protection && scheme != legacy_file_protection) : scheme != protection)
        throw std::invalid_argument("The saved credential uses another storage mode. Re-enter the API key in Settings.");
    if (size < nonce_size + kCCBlockSizeAES128 + tag_size ||
        size > nonce_size + max_secret_size + kCCBlockSizeAES128 + tag_size ||
        (size - nonce_size - tag_size) % kCCBlockSizeAES128)
        throw std::invalid_argument("Invalid encrypted secret size");
    const auto key = path ? read_key_file(path) : repository_key(false);
    const auto bytes = std::span(secret.ciphertext);
    const auto encrypted = bytes.first(size - tag_size);
    const auto expected = authenticate(key.view(), scheme, context, encrypted);
    const auto actual = bytes.last(tag_size);
    unsigned difference = 0;
    for (std::size_t index = 0; index < tag_size; ++index) difference |= expected[index] ^ actual[index];
    if (difference) throw std::system_error(std::make_error_code(std::errc::permission_denied),
        "xMind credential authentication failed");
    WipedBytes plaintext{std::vector<std::uint8_t>(size - nonce_size - tag_size)};
    const auto written = cipher(kCCDecrypt, key.view().first(key_size), encrypted.first(nonce_size),
        encrypted.subspan(nonce_size), plaintext.value);
    if (!written || written > max_secret_size) throw std::length_error("Decrypted secret exceeds its size limit");
    return SecretBytes(std::span(plaintext.value).first(written));
}
}

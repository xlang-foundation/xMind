#include "posix_key_file.hpp"
#include <openssl/evp.h>
#include <openssl/rand.h>
#include <cstdlib>
#include <memory>

namespace agentflow {
namespace {
constexpr auto scheme="linux-keyfile-aes256-gcm-v1";
constexpr std::size_t nonce=12, tag=16, limit=1024*1024;
using Cipher=std::unique_ptr<EVP_CIPHER_CTX,decltype(&EVP_CIPHER_CTX_free)>;

void check(int result){
    if(result!=1) throw std::runtime_error("Credential authentication or encryption failed");
}

Cipher initialize(const std::string& context,const unsigned char* iv,bool encrypt){
    if(context.empty() || context.size()>65536)throw std::invalid_argument("Invalid credential context");
    const char* path=std::getenv("XMIND_CREDENTIAL_KEY_FILE");
    if(!path) throw std::invalid_argument("Configure XMIND_CREDENTIAL_KEY_FILE on Linux");
    auto master=read_key_file(path);
    struct Key {
        unsigned char bytes[32];
        ~Key(){OPENSSL_cleanse(bytes,sizeof(bytes));}
    } key;
    check(EVP_Digest(master.view().data(),master.view().size(),key.bytes,nullptr,EVP_sha256(),nullptr));
    Cipher cipher(EVP_CIPHER_CTX_new(),EVP_CIPHER_CTX_free);
    if(!cipher)throw std::bad_alloc();
    check(EVP_CipherInit_ex(cipher.get(),EVP_aes_256_gcm(),nullptr,key.bytes,iv,encrypt));
    int size=0;
    check(EVP_CipherUpdate(cipher.get(),nullptr,&size,reinterpret_cast<const unsigned char*>(context.data()),context.size()));
    return cipher;
}
}

ProtectedSecret protect_secret(const SecretBytes& secret,const std::string& context){
    auto bytes=secret.view();
    if(bytes.empty() || bytes.size()>limit)throw std::invalid_argument("Invalid credential size");
    ProtectedSecret result{scheme,std::vector<std::uint8_t>(nonce+bytes.size()+tag)};
    auto* out=result.ciphertext.data();
    check(RAND_bytes(out,nonce));
    auto cipher=initialize(context,out,true);
    int count=0,last=0;
    check(EVP_CipherUpdate(cipher.get(),out+nonce,&count,bytes.data(),bytes.size()));
    check(EVP_CipherFinal_ex(cipher.get(),out+nonce+count,&last));
    if(count+last!=bytes.size())throw std::runtime_error("Unexpected encrypted size");
    check(EVP_CIPHER_CTX_ctrl(cipher.get(),EVP_CTRL_GCM_GET_TAG,tag,out+nonce+bytes.size()));
    return result;
}

SecretBytes reveal_secret(const ProtectedSecret& secret,const std::string& context){
    const auto& input=secret.ciphertext;
    if(secret.protection!=scheme || input.size()<=nonce+tag || input.size()>limit+nonce+tag)
        throw std::invalid_argument("Unsupported or malformed protected credential");
    auto cipher=initialize(context,input.data(),false);
    const auto size=input.size()-nonce-tag;
    struct Temporary {
        std::vector<unsigned char> bytes;
        ~Temporary(){OPENSSL_cleanse(bytes.data(),bytes.size());}
    } out{std::vector<unsigned char>(size+EVP_MAX_BLOCK_LENGTH)};
    int count=0,last=0;
    check(EVP_CipherUpdate(cipher.get(),out.bytes.data(),&count,input.data()+nonce,size));
    check(EVP_CIPHER_CTX_ctrl(cipher.get(),EVP_CTRL_GCM_SET_TAG,tag,const_cast<unsigned char*>(input.data()+nonce+size)));
    check(EVP_CipherFinal_ex(cipher.get(),out.bytes.data()+count,&last));
    if(count+last!=size)throw std::runtime_error("Unexpected decrypted size");
    return SecretBytes({out.bytes.data(),size});
}
}

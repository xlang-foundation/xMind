#pragma once
#include "agentflow/secret_protection.hpp"
#include <cerrno>
#include <fcntl.h>
#include <stdexcept>
#include <system_error>
#include <sys/stat.h>
#include <unistd.h>

namespace agentflow {
inline SecretBytes read_key_file(const char* path) {
    if (*path != '/') throw std::invalid_argument("XMIND_CREDENTIAL_KEY_FILE requires an absolute path");
    struct File {
        int descriptor;
        ~File() { if (descriptor >= 0) close(descriptor); }
    } file{open(path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)};
    if (file.descriptor < 0)
        throw std::system_error(errno, std::generic_category(), "Cannot open xMind credential key file");
    struct stat metadata{};
    if (fstat(file.descriptor, &metadata) != 0)
        throw std::system_error(errno, std::generic_category(), "Cannot inspect xMind credential key file");
    if (!S_ISREG(metadata.st_mode) || metadata.st_uid != geteuid() ||
        (metadata.st_mode & ACCESSPERMS) != (S_IRUSR | S_IWUSR) ||
        metadata.st_size != 64)
        throw std::invalid_argument("xMind credential key file must contain 64 bytes and be owned by the current user with mode 0600");
    struct Buffer {
        std::vector<std::uint8_t> value;
        ~Buffer(){volatile auto* p=value.data();for(std::size_t i=0;i<value.size();++i)p[i]=0;}
    } key{std::vector<std::uint8_t>(64)};
    std::size_t offset = 0;
    while (offset < key.value.size()) {
        const auto count = read(file.descriptor, key.value.data() + offset, key.value.size() - offset);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) throw std::runtime_error("Cannot read the complete xMind credential key file");
        offset += static_cast<std::size_t>(count);
    }
    return SecretBytes(key.value);
}

} // namespace agentflow

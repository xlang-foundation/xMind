#include "posix_web.hpp"
#include "embedded_web.hpp"
#include "agentflow/http_server.hpp"
#include "agentflow/persistence_service.hpp"
#include <array>
#include <cerrno>
#include <cstdlib>
#include <dirent.h>
#include <fcntl.h>
#include <filesystem>
#include <sys/stat.h>
#if defined(__linux__)
#include <sys/random.h>
#endif
#include <unistd.h>

namespace agentflow {
namespace {
using Json = nlohmann::json;

class FileHandle {
    int descriptor_;
public:
    explicit FileHandle(int descriptor) : descriptor_(descriptor) {
        if (descriptor_ < 0) throw RunUnavailable("Cannot open the workspace path");
    }
    FileHandle(const FileHandle&) = delete;
    FileHandle& operator=(const FileHandle&) = delete;
    FileHandle(FileHandle&& other) noexcept : descriptor_(std::exchange(other.descriptor_, -1)) {}
    FileHandle& operator=(FileHandle&& other) noexcept {
        std::swap(descriptor_, other.descriptor_);
        return *this;
    }
    ~FileHandle() { if (descriptor_ >= 0) ::close(descriptor_); }
    int get() const { return descriptor_; }
};

std::string random_token() {
    std::array<unsigned char, 32> bytes{};
#if defined(__APPLE__)
    ::arc4random_buf(bytes.data(), bytes.size());
#else
    if (::getentropy(bytes.data(), bytes.size()) != 0)
        throw std::runtime_error("Cannot generate xMind browser credentials");
#endif
    std::string token;
    for (const auto byte : bytes) {
        constexpr char hex[] = "0123456789abcdef";
        token += hex[byte >> 4];
        token += hex[byte & 15];
    }
    return token;
}

bool visible_component(const std::string& component) {
    return !component.empty() && component.front() != '.' && component != "node_modules" &&
           component != "venv" && component != "site-packages" && component != "__pycache__" &&
           component.find('\\') == std::string::npos && component.find('\0') == std::string::npos;
}

// Each path component is resolved relative to an already-open directory.
// Symlinks cannot redirect reads outside the workspace, including during rename.
class PosixWebWorkspace final : public RunExecutor {
    std::string root_;
    FileHandle directory_;
    std::string identity_;
    std::string authority_ = random_token().substr(0, 32);

    FileHandle open(const std::string& relative, bool directory) const {
        FileHandle current(::openat(directory_.get(), ".", O_RDONLY | O_DIRECTORY | O_CLOEXEC));
        if (relative == "." && directory) return current;
        const auto path = std::filesystem::path(relative);
        if (path.is_absolute()) throw std::invalid_argument("Workspace paths must be relative");
        for (auto part = path.begin(); part != path.end(); ++part) {
            if (!visible_component(part->string())) throw std::invalid_argument("Workspace path is unavailable");
            const auto directory_flag = directory || std::next(part) != path.end() ? O_DIRECTORY : 0;
            current = FileHandle(::openat(current.get(), part->c_str(), O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK | directory_flag));
        }
        return current;
    }
public:
    explicit PosixWebWorkspace(const std::string& root)
        : root_(std::filesystem::canonical(root).string()),
          directory_(::open(root_.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW)) {
        struct stat status{};
        if (::fstat(directory_.get(), &status) != 0) throw std::runtime_error("Cannot identify the workspace");
        identity_ = "posix-local-file-v1:" + std::to_string(status.st_dev) + ":" + std::to_string(status.st_ino);
    }
    Run submit(std::string, std::string, std::string) override { throw RunUnavailable("No agent provider is configured"); }
    void cancel(const std::string&) override { throw RunUnavailable("No agent provider is configured"); }
    bool healthy() const override { return true; }
    bool available() const override { return false; }
    ExecutionWorkspaceMetadata execution_workspace() const override { return {true, root_, identity_, authority_}; }
    bool supports_workspace_browsing() const override { return true; }
    WorkspaceListing browse_workspace_files(const std::string& path) const override {
        auto handle = open(path, true);
        const int descriptor = ::dup(handle.get());
        if (descriptor < 0) throw RunUnavailable("Cannot inspect the workspace directory");
        auto* stream = ::fdopendir(descriptor);
        if (!stream) { ::close(descriptor); throw RunUnavailable("Cannot inspect the workspace directory"); }
        const std::unique_ptr<DIR, int(*)(DIR*)> directory(stream, ::closedir);
        WorkspaceListing result;
        for (;;) {
            errno = 0;
            const auto* entry = ::readdir(directory.get());
            if (!entry) {
                if (errno) throw RunUnavailable("Cannot enumerate the workspace directory");
                break;
            }
            const std::string name = entry->d_name;
            if (!visible_component(name)) continue;
            struct stat status{};
            if (::fstatat(handle.get(), name.c_str(), &status, AT_SYMLINK_NOFOLLOW) != 0) continue;
            if (!S_ISDIR(status.st_mode) && !S_ISREG(status.st_mode)) continue;
            if (result.entries.size() == 1000) { result.truncated = true; break; }
            result.entries.push_back({name, S_ISDIR(status.st_mode) ? "directory" : "file"});
        }
        std::ranges::sort(result.entries, {}, &WorkspaceEntry::name);
        return result;
    }
    WorkspaceFile browse_workspace_file(const std::string& path) const override {
        const auto handle = open(path, false);
        struct stat status{};
        if (::fstat(handle.get(), &status) != 0 || !S_ISREG(status.st_mode))
            throw RunUnavailable("Workspace preview requires a regular file");
        std::string content;
        std::array<char, 4096> buffer{};
        for (;;) {
            const auto size = ::read(handle.get(), buffer.data(), buffer.size());
            if (size < 0 && errno == EINTR) continue;
            if (size < 0) throw RunUnavailable("Cannot read the workspace file");
            if (size == 0) break;
            if (content.size() + static_cast<std::size_t>(size) > 256 * 1024 ||
                std::string_view(buffer.data(), static_cast<std::size_t>(size)).find('\0') != std::string_view::npos)
                throw RunUnavailable("Workspace preview is limited to text files up to 256 KiB");
            content.append(buffer.data(), static_cast<std::size_t>(size));
        }
        return {path, std::move(content)};
    }
};

void reply(httplib::Response& response, int status, const Json& body) {
    response.status = status;
    response.set_content(body.dump(), "application/json");
}

class BrowserSessions {
    using Clock = std::chrono::system_clock;
    static constexpr auto lifetime = std::chrono::hours(8);
    std::mutex mutex_;
    std::map<std::string, Clock::time_point> credentials_;
public:
    void issue(httplib::Response& response) {
        std::lock_guard lock(mutex_);
        const auto now = Clock::now();
        std::erase_if(credentials_, [&](const auto& entry) { return entry.second <= now; });
        if (credentials_.size() >= 32) {
            reply(response, 409, {{"detail", "Too many active browser sessions"}});
            return;
        }
        const auto credential = random_token() + "." + random_token();
        const auto expiry = now + lifetime;
        credentials_.emplace(credential, expiry);
        reply(response, 200, {{"credential", credential},
            {"expires_unix_ms", std::chrono::duration_cast<std::chrono::milliseconds>(expiry.time_since_epoch()).count()},
            {"max_age_seconds", std::chrono::duration_cast<std::chrono::seconds>(lifetime).count()}});
    }
    bool authorize(const std::string& credential, bool revoke) {
        std::lock_guard lock(mutex_);
        const auto found = credentials_.find(credential);
        if (found == credentials_.end()) return false;
        const bool active = found->second > Clock::now();
        if (!active || revoke) credentials_.erase(found);
        return active;
    }
};
}

std::unique_ptr<RunExecutor> open_web_workspace(const std::string& root) {
    return std::make_unique<PosixWebWorkspace>(root);
}

bool run_posix_web(HttpServer& server, PersistenceService& persistence, const RunExecutor& workspace,
                   int backend_port, const std::string& token, const std::map<std::string,std::string>& options) {
    const auto host = [&] {
        const auto port = options.find("--web-port");
        if (port == options.end()) return 0;
        std::size_t consumed = 0;
        const int value = std::stoi(port->second, &consumed);
        if (consumed != port->second.size() || value < 0 || value > 65535)
            throw std::invalid_argument("Invalid browser port");
        return value;
    }();
    std::vector<std::string> roots{options.at("--web-module-dir"), options.at("--modules"), options.at("--stdlib")};
    if (options.contains("--web-packages")) roots.insert(roots.begin()+1, options.at("--web-packages"));
    BrowserSessions sessions;
    EmbeddedWeb web(roots, {"xmind", "web"}, host);
    const std::string origin = "http://127.0.0.1:" + std::to_string(web.port());
    const std::string backend_host = "127.0.0.1:" + std::to_string(backend_port);
    const std::string authorization = "Bearer " + token;
    const auto metadata = workspace.execution_workspace();
    const auto dispatch = server.bound_requests();
    web.bind([&](httplib::Request& request, httplib::Response& response) {
        const auto supplied = request.get_header_value("Authorization");
        if (request.path == "/v1/view-sessions" && request.method == "POST" && supplied == authorization) {
            if (Json::parse(request.body, nullptr, false) != Json{{"origin", origin}}) {
                reply(response, 403, {{"detail", "Invalid browser origin"}});
                return;
            }
            sessions.issue(response);
            return;
        }
        const bool revoke = request.path == "/v1/view-sessions/revoke" && request.method == "POST";
        if (!supplied.starts_with("View ") || request.get_header_value("X-XMind-View-Origin") != origin ||
            !sessions.authorize(supplied.substr(5), revoke)) {
            reply(response, 401, {{"detail", "Valid browser session required"}});
            return;
        }
        if (revoke || request.path == "/v1/view-sessions/current") {
            reply(response, 200, {{"connected", !revoke}});
        } else if (request.path == "/v1/workspaces" && request.method == "GET") {
            auto name = std::filesystem::path(metadata.root).filename().string();
            if (name.empty()) name = metadata.root;
            reply(response, 200, {{"selected_workspace_id", metadata.workspace_id}, {"can_add", false},
                {"workspaces", Json::array({{{"workspace_id", metadata.workspace_id}, {"name", name}, {"root", metadata.root}}})}});
        } else if (request.path == "/v1/workspaces/sessions" && request.method == "GET") {
            if (request.get_param_value("workspace_id") != metadata.workspace_id) {
                reply(response, 404, {{"detail", "Workspace is not registered"}});
                return;
            }
            auto rows = Json::array();
            for (const auto& session : persistence.sessions().get())
                rows.push_back({{"id", session.id}, {"title", session.title}, {"active", false}, {"archived", false}});
            reply(response, 200, {{"workspace_id", metadata.workspace_id}, {"sessions", std::move(rows)}});
        } else {
            request.headers.erase("Authorization");
            request.headers.erase("X-XMind-View-Origin");
            request.headers.erase("Host");
            request.headers.emplace("Authorization", authorization);
            request.headers.emplace("Host", backend_host);
            dispatch(request, response);
        }
    }, authorization, server.bound_running());
    std::cout << "xMind Browser listening on " << origin << "/ui/" << std::endl;
    web.serve(options.at("--web-assets"));
    return true;
}
}

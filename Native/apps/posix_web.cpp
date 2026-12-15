#include "posix_web.hpp"
#include "../src/posix_workspace_files.hpp"
#include "agentflow/skill_context.hpp"
#include "embedded_web.hpp"
#include "agentflow/http_server.hpp"
#include "agentflow/persistence_service.hpp"
#include <array>
#include <cstdlib>
#include <exception>
#include <filesystem>
#include <thread>
#if defined(__linux__)
#include <sys/random.h>
#endif
#include <unistd.h>

namespace agentflow {
namespace {
using Json = nlohmann::json;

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

class PosixWebWorkspace final : public RunExecutor {
    PosixWorkspaceFiles files_;
    std::string authority_ = random_token().substr(0, 32);
public:
    explicit PosixWebWorkspace(const std::string& root) : files_(root) {}
    Run submit(std::string, std::string, std::string) override { throw RunUnavailable("No agent provider is configured"); }
    void cancel(const std::string&) override { throw RunUnavailable("No agent provider is configured"); }
    bool healthy() const override { return true; }
    bool available() const override { return false; }
    ExecutionWorkspaceMetadata execution_workspace() const override {
        return {true, files_.root_path(), files_.identity(), authority_};
    }
    WorkspaceMembershipSnapshot workspace_membership_snapshot() const override {
        return {files_.identity(), 1, {{files_.identity(), files_.root_path()}}};
    }
    bool supports_workspace_browsing() const override { return true; }
    bool supports_skill_catalogue() const override { return true; }
    WorkspaceSkillCatalogue workspace_skills() const override {
        return {execution_workspace(), SkillContext(files_).catalogue_json()};
    }
    WorkspaceListing browse_workspace_files(const std::string& path) const override { return files_.browse_files(path); }
    WorkspaceFile browse_workspace_file(const std::string& path) const override { return files_.browse_file(path); }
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
            for (const auto& session : persistence.sessions().get()) {
                const auto runs = persistence.runs(session.id).get();
                const auto active = std::ranges::any_of(runs, [](const Run& run) {
                    return run.state == RunState::queued || run.state == RunState::running || run.state == RunState::paused;
                });
                rows.push_back({{"id", session.id}, {"title", session.title}, {"active", active}, {"archived", false}});
            }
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
    // Embedded browser requests use dispatch() directly. Independent CLI
    // callers also need the authenticated loopback socket to accept requests.
    std::exception_ptr api_error;
    bool api_ok=false;
    std::thread api([&]{
        try{api_ok=server.listen();}
        catch(...){api_error=std::current_exception();}
        server.stop();
    });
    try{
        std::cout << "xMind Browser listening on " << origin << "/ui/" << std::endl;
        web.serve(options.at("--web-assets"));
    }catch(...){
        server.stop();
        api.join();
        throw;
    }
    server.stop();
    api.join();
    if(api_error)std::rethrow_exception(api_error);
    return api_ok;
}
}

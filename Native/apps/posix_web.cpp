#include "posix_web.hpp"
#include "posix_owner.hpp"
#include "posix_web_catalogue.hpp"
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
    struct Session { Clock::time_point expiry; std::string workspace; };
    std::map<std::string, Session> credentials_;
public:
    void issue(httplib::Response& response,const PosixWebEntry& entry,const std::string& previous={}) {
        std::lock_guard lock(mutex_);
        const auto now = Clock::now();
        std::erase_if(credentials_, [&](const auto& entry) { return entry.second.expiry <= now; });
        if(!previous.empty()&&!credentials_.erase(previous)){
            reply(response,401,{{"detail","Valid browser session required"}});
            return;
        }
        if (credentials_.size() >= 32) {
            reply(response, 409, {{"detail", "Too many active browser sessions"}});
            return;
        }
        const auto credential = random_token() + "." + random_token();
        const auto expiry = now + lifetime;
        credentials_.emplace(credential, Session{expiry,entry.metadata.workspace_id});
        reply(response, 200, {{"credential", credential},{"workspace",entry.describe()},
            {"expires_unix_ms", std::chrono::duration_cast<std::chrono::milliseconds>(expiry.time_since_epoch()).count()},
            {"max_age_seconds", std::chrono::duration_cast<std::chrono::seconds>(lifetime).count()}});
    }
    std::string authorize(const std::string& credential, bool revoke) {
        std::lock_guard lock(mutex_);
        const auto found = credentials_.find(credential);
        if (found == credentials_.end()) return {};
        const bool active = found->second.expiry > Clock::now();
        const auto selected=active?found->second.workspace:std::string{};
        if (!active || revoke) credentials_.erase(found);
        return selected;
    }
};
}

std::unique_ptr<RunExecutor> open_web_workspace(const std::string& root) {
    return std::make_unique<PosixWebWorkspace>(root);
}

bool run_posix_web(HttpServer& server, PersistenceService& persistence, RunExecutor& workspace,
                   PosixProviderSetup* profiles, int backend_port, const std::string& token,
                   const std::map<std::string,std::string>& options,const std::function<void(int)>& ready) {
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
    PosixWebEntries entries;
    const auto primary=workspace.execution_workspace();
    entries.try_emplace(primary.workspace_id,primary,persistence,server);
    register_posix_workspaces(entries,options,token,backend_port,profiles);
    for(auto& [id,entry]:entries)if(entry.backend)server.mount_console_workspace(id,*entry.backend);
    EmbeddedWeb web(roots, {"xmind", "web"}, host);
    const std::string origin = "http://127.0.0.1:" + std::to_string(web.port());
    const std::string backend_host = "127.0.0.1:" + std::to_string(backend_port);
    const std::string authorization = "Bearer " + token;

    web.bind([&](httplib::Request& request, httplib::Response& response) {
        const auto supplied = request.get_header_value("Authorization");
        if (request.path == "/v1/view-sessions" && request.method == "POST" && supplied == authorization) {
            if (Json::parse(request.body, nullptr, false) != Json{{"origin", origin}}) {
                reply(response, 403, {{"detail", "Invalid browser origin"}});
                return;
            }
            sessions.issue(response,entries.at(primary.workspace_id));
            return;
        }
        const bool revoke = request.path == "/v1/view-sessions/revoke" && request.method == "POST";
        std::string selected;
        if(supplied.starts_with("View ")&&request.get_header_value("X-XMind-View-Origin")==origin)
            selected=sessions.authorize(supplied.substr(5),revoke);
        if(selected.empty()){
            reply(response, 401, {{"detail", "Valid browser session required"}});
            return;
        }
        if (revoke || request.path == "/v1/view-sessions/current") {
            reply(response, 200, {{"connected", !revoke}});
        } else if (request.path == "/v1/workspaces" && request.method == "GET") {
            auto catalogue=Json::array();
            for(const auto& [id,entry]:entries)catalogue.push_back(entry.describe());
            reply(response,200,{{"selected_workspace_id",selected},{"can_add",false},
                {"require_workspace_header",entries.size()>1},{"workspaces",std::move(catalogue)}});
        } else if (request.path=="/v1/workspaces/select" && request.method=="POST"){
            const auto data=Json::parse(request.body,nullptr,false);
            if(!data.is_object()||data.size()!=1||!data.contains("workspace_id")||!data["workspace_id"].is_string()){
                reply(response,400,{{"detail","Choose one registered workspace"}});
                return;
            }
            const auto target=entries.find(data["workspace_id"].get<std::string>());
            if(target==entries.end()){
                reply(response,404,{{"detail","Workspace is not registered"}});
                return;
            }
            sessions.issue(response,target->second,supplied.substr(5));
        } else if (request.path == "/v1/workspaces/sessions" && request.method == "GET") {
            const auto target=entries.find(request.get_param_value("workspace_id"));
            if(target==entries.end()){
                reply(response,404,{{"detail","Workspace is not registered"}});
                return;
            }
            const auto& metadata=target->second.metadata;
            auto& persistence=*target->second.store;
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
            const auto expected=request.get_header_value("X-XMind-Workspace");
            const bool bootstrap=request.method=="GET"&&(request.path=="/v1/health"||request.path=="/v1/workspace");
            if(entries.size()>1&&expected!=selected&&!(bootstrap&&expected.empty())){
                reply(response,409,{{"detail","Workspace changed in another tab. Reload this view before continuing."}});
                return;
            }
            request.headers.erase("X-XMind-Workspace");
            request.headers.erase("Authorization");
            request.headers.erase("X-XMind-View-Origin");
            request.headers.erase("Host");
            request.headers.emplace("Authorization", authorization);
            request.headers.emplace("Host", backend_host);
            entries.at(selected).dispatch(request,response);
        }
    }, authorization, server.bound_running());
    // Capture the same catalogue the browser has mounted. Retire IPC before
    // destroying the per-workspace executors and their stores.
    std::vector<ExecutionWorkspaceMetadata> catalogue{primary};
    for(const auto& [id,entry]:entries)if(entry.backend)catalogue.push_back(entry.metadata);
    XMindIpcServer ipc_api(persistence,&workspace,token);
    ipc_api.bind_workspaces(posix_workspace_commands(catalogue));
    ipc_api.bind_web_requests(server.console_requests(),backend_port,server.bound_running());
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
        ready(web.port());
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

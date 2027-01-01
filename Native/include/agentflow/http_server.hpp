#pragma once
#include "agentflow/persistence_service.hpp"
#include "agentflow/run_executor.hpp"
#include <string_view>
#include <functional>
namespace httplib { struct Request; struct Response; }

namespace agentflow {
class EditRecoveryReader;
class ProviderSetup;
class ProviderProfileSetup;
class GraphExecution;
class BackendOwnerControl;
class LocalConnectionBindings;
class McpOAuthSetup;
class McpResourceCatalog;
class PtySessions;
struct McpServerMetadata {std::string id;std::int64_t revision;bool enabled;std::string transport="stdio";bool prompt_selection=false;};
struct ProcessProfileMetadata {std::string id;std::int64_t revision,max_timeout_ms;};
struct AgentInstructionMetadata {std::int64_t revision=0;std::size_t byte_count=0;};
void validate_local_auth_token(std::string_view token);
// Loopback transport adapter. No HTTP/Electron/WebRTC dependencies in core.
class HttpServer {
public:
    HttpServer(PersistenceService& persistence,std::string auth_token,RunExecutor* executor=nullptr,EditRecoveryReader* recovery=nullptr,std::vector<McpServerMetadata> mcp_servers={},std::vector<ProcessProfileMetadata> process_profiles={},AgentInstructionMetadata instructions={},ProviderSetup* provider_setup=nullptr,GraphExecution* graphs=nullptr,ProviderProfileSetup* provider_profiles=nullptr,BackendOwnerControl* owner_control=nullptr,McpOAuthSetup* mcp_oauth=nullptr,PtySessions* terminals=nullptr,McpResourceCatalog* mcp_resources=nullptr,LocalConnectionBindings* connection_bindings=nullptr);
    ~HttpServer();
    HttpServer(const HttpServer&)=delete;
    HttpServer& operator=(const HttpServer&)=delete;
    int bind(int port); // 0 selects an available loopback port.
    bool listen();
    void stop();
    std::function<void(httplib::Request&,httplib::Response&)> bound_requests();
    std::function<void(httplib::Request&,httplib::Response&)> embedded_requests(int host_port);
#if !defined(_WIN32)
    // Configure before listen(). Mounted routes are never available to a bound browser view.
    void mount_console_workspace(const std::string& id,HttpServer& workspace);
    // Only the authenticated native console can select a mounted workspace.
    std::function<void(httplib::Request&,httplib::Response&)> console_requests();
#endif
    std::function<bool()> bound_running();
private:
    struct Impl;
    std::shared_ptr<Impl> impl_;
};
}

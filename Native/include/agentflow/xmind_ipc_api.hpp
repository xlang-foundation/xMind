#pragma once
#include <memory>
#include <string>
#include <functional>
#include "agentflow/workspace_registry.hpp"
namespace httplib { struct Request; struct Response; }
namespace agentflow {
class PersistenceService;
class RunExecutor;
class BackendOwnerControl;
class LocalConnectionBindings;
// Captured by the backend for a single authenticated workspace. The caller
// cannot supply a registry path, primary identity or alternate database.
struct WorkspaceCommands {
    std::function<std::vector<WorkspaceGroupRecord>()> list;
    std::function<WorkspaceGroupRecord()> info;
    std::function<WorkspaceGroupRecord(const std::string&)> add_folder;
    std::function<std::vector<WorkspaceGroupRecord>(const std::string&)> resolve;
};
// Register the process root independently of public backend service binding.
void ensure_xmind_ipc_api();
// Binds public backend services to the process root and closes their admission
// before backend teardown. The SDK runtime/listener is shared process-wide.
class XMindIpcServer final {
public:
    XMindIpcServer(PersistenceService&,RunExecutor*,const std::string& local_auth_token,BackendOwnerControl* owner=nullptr);
    ~XMindIpcServer();
    XMindIpcServer(const XMindIpcServer&)=delete;
    XMindIpcServer& operator=(const XMindIpcServer&)=delete;
#if defined(_WIN32)
    LocalConnectionBindings& connection_bindings()noexcept;
#endif
    const std::string& endpoint()const noexcept;
    void bind_workspaces(WorkspaceCommands);
    void bind_web_requests(std::function<void(httplib::Request&,httplib::Response&)>,int port,std::function<bool()> running={});
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

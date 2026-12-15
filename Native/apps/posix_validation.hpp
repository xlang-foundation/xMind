#pragma once
#include "agentflow/model_provider.hpp"
#include <memory>
#include "nlohmann/json.hpp"

namespace agentflow {
class PersistenceService;
struct ExecutionWorkspaceMetadata;
// Keep the activity row and the root command in agreement. Publish only
// known failure categories, never the server output or browser page text.
inline std::string server_failure(std::string_view action,const nlohmann::json& result) {
    if(result.contains("error")){
        const auto code=result.at("error").value("code","");
        if(code=="permission_denied" || code=="no_server_in_session" || code=="port_in_use" ||
           code=="already_started_use_status" || code=="invalid_page_path" || code=="server_not_ready")return code;
        return "server_request_failed";
    }
    if(action=="check")return result.value("passed",false)?"":"browser_check_failed";
    const auto state=result.value("state","");
    if(action=="stop")return state=="stopped"?"":"server_stop_unconfirmed";
    if(state=="http_error")return "server_http_error";
    if(state=="stopped")return "server_exited";
    return state=="ready"?"":"server_not_ready";
}
class PosixValidation {
public:
    PosixValidation(std::string configuration, const ExecutionWorkspaceMetadata& workspace);
    ~PosixValidation();
    std::string server(PersistenceService&, const std::string& run, const std::string& operation,
        const std::string& request, std::int64_t expiry, std::stop_token);
    std::string output(PersistenceService&,const std::string& run,const std::string& request) const;
    std::string observation(PersistenceService&,const std::string& run,const std::string& receipt) const;
    bool has_profiles() const;
    std::string command(PersistenceService&, const std::string& run, const std::string& operation,
        std::string executable, std::vector<std::string> arguments, std::int64_t expiry, std::stop_token);
    ModelToolDefinition definition() const;
    std::string execute(PersistenceService& store, const std::string& run, const std::string& operation,
        const std::string& profile, std::int64_t expiry, std::stop_token cancel);
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

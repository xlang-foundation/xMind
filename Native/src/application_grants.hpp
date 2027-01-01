#pragma once
#include "agentflow/run_executor.hpp"
#include <chrono>
#include <functional>
#include <map>
#include <mutex>
#include <optional>
#include <string>
#include <string_view>

namespace agentflow {
struct ApplicationGrant {
    std::string id,session,scope;
    WorkspaceAdmission workspace;
    std::chrono::steady_clock::time_point deadline;
    std::int64_t expires_unix_ms;
    bool permits(std::string_view method,std::string_view path,
                 const std::function<bool(const std::string&)>& owns_run)const;
    bool matches(const WorkspaceAdmission&)const;
};

// Owned by one workspace listener. Never persist a bearer or put one into a
// run, event, prompt or workspace record. A replacement listener starts empty.
class ApplicationGrants {
    std::mutex mutex_;
    std::map<std::string,ApplicationGrant> grants_;
public:
    static WorkspaceAdmission binding(RunExecutor*);
    std::pair<ApplicationGrant,std::string> issue(WorkspaceAdmission,std::string session,
                                                  std::string scope,std::int64_t seconds);
    std::optional<ApplicationGrant> lookup(std::string_view authorization);
    bool revoke(const std::string& id);
    void forget_session(const std::string& session);
};
}

#pragma once
#include "agentflow/local_profile.hpp"
#include "agentflow/run_executor.hpp"
#include "agentflow/xmind_ipc_api.hpp"
#include <map>

namespace agentflow {
bool posix_service_installed();
void verify_posix_service_launch();
std::string prepare_posix_owner(std::map<std::string,std::string>& options);
LocalProfileConnection connect_posix_owner(const std::string& workspace);
WorkspaceCommands posix_workspace_commands(const std::vector<ExecutionWorkspaceMetadata>& roots);
}

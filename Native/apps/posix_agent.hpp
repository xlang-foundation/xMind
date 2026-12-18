#pragma once
#include "agentflow/run_executor.hpp"
#include <memory>

namespace agentflow {
class PersistenceService;
class PosixProviderSetup;
class PosixMcpServers;
class PosixXlangTools;
std::unique_ptr<RunExecutor> open_posix_agent(PersistenceService& store, PosixProviderSetup& provider,
    const std::string& root, const ExecutionWorkspaceMetadata& workspace, bool approved_edits,
    PosixMcpServers servers,PosixXlangTools workers,std::string validation_config = {}, bool commands = false, std::string library = {});
}

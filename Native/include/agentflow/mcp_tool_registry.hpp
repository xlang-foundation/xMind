#pragma once
#include "agentflow/mcp_tool_client.hpp"
#include "agentflow/permission_waiter.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/workspace_tools.hpp"
#include "agentflow/instruction_precondition.hpp"
#include "agentflow/secret_protection.hpp"
#include <atomic>
#include <memory>

namespace agentflow {
#ifdef _WIN32
using McpWorkspace = WorkspaceTools;
#else
class PosixWorkspaceFiles;
using McpWorkspace = PosixWorkspaceFiles;
#endif
struct McpEffectUncertain : std::runtime_error {using std::runtime_error::runtime_error;};
struct McpCatalogueChanged : std::runtime_error {using std::runtime_error::runtime_error;};
struct McpOutcomeUnrecorded : std::runtime_error {using std::runtime_error::runtime_error;};
struct McpEffectNotDispatched : std::runtime_error {using std::runtime_error::runtime_error;};
struct McpReadFailed : std::runtime_error {using std::runtime_error::runtime_error;};
// Owning backend adapter; config identity/revision comes from trusted backend
// configuration, workspace identity from the opened directory. One caller.
// Discovery completes before any alias becomes usable. All remote calls require
// exact durable controller approval, regardless of untrusted tool annotations.
// Client/store/workspace outlive this registry. Views cannot supply configuration
// commands, raw peer names, approval actors, claims or operation outcomes.
class McpToolRegistry {
public:
    McpToolRegistry(McpToolClient& client,PersistenceService& store,McpWorkspace& workspace,
        std::string config_id,std::int64_t config_revision,McpToolClient::Deadline deadline,
        std::stop_token cancel={},const std::vector<SecretBytes>* private_credentials=nullptr,
        std::shared_ptr<std::atomic<bool>> catalogue_invalidated={},
        std::vector<WorkspaceToolFolder> admitted_roots={});
    ~McpToolRegistry();
    McpToolRegistry(const McpToolRegistry&)=delete;
    McpToolRegistry& operator=(const McpToolRegistry&)=delete;
    std::vector<ModelToolDefinition> definitions() const;
    // Only display names and kinds. Excludes aliases, URIs, schema and approval data.
    std::string display_catalogue_json() const;
    // Backend-private immutable approval metadata for each actual discovered
    // alias, as a JSON array. No arguments, credentials or peer access. This
    // snapshot belongs in sealed native authority, never model/public DTOs.
    std::string approval_bindings_json() const;
    std::string invoke(const std::string& operation_id,const std::string& run_id,
        const std::string& alias,const std::string& arguments,std::int64_t approval_expiry,
        McpToolClient::Deadline deadline,std::stop_token cancel={},InstructionPrecondition guidance={},
        const std::function<bool()>& still_bound={});
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

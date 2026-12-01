#pragma once
#include "agentflow/permission_waiter.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/workspace_tools.hpp"
#include "agentflow/instruction_precondition.hpp"
#include <cstddef>
#include <optional>

namespace agentflow {
struct EditOutcomeUnrecorded : std::runtime_error {using std::runtime_error::runtime_error;};
struct ToolEditNeedsPatch : std::runtime_error {using std::runtime_error::runtime_error;};
inline constexpr std::size_t edit_file_full_replacement_limit=4096;
enum class EditSnapshotMatch {before,after,different};
struct EditRecoveryInspection {
    Operation operation;
    WorkspaceFingerprint observed;
    EditSnapshotMatch match;
    bool same_file;
    std::int64_t observed_unix_ms;
    std::string action;
    std::vector<WorkspacePathFingerprint> paths;
};
class EditRecoveryReader {
public:
    virtual ~EditRecoveryReader()=default;
    virtual EditRecoveryInspection inspect_uncertain(const std::string& operation_id,std::stop_token cancel={})=0;
};
// Owning backend adapter. Never called by a view directly. The durable proposal
// contains the exact before/after bytes; controllers authorize that payload.
// Journal failures after claim require stopping execution and recovery, never retry.
class EditExecutor : public EditRecoveryReader {
public:
    EditExecutor(PersistenceService& store,WorkspaceTools& workspace,std::string owner_workspace={},std::string folder_id={},std::int64_t workspace_revision=1)
        :store_(store),workspace_(workspace),owner_workspace_(owner_workspace.empty()?workspace.identity():std::move(owner_workspace)),folder_id_(folder_id.empty()?workspace.identity():std::move(folder_id)),workspace_revision_(workspace_revision) {}
    WorkspaceSnapshot execute(const std::string& operation_id,const std::string& run_id,
        WorkspaceEditPlan plan,std::int64_t expires_unix_ms,std::stop_token cancel={},InstructionPrecondition guidance={});
    static ModelToolDefinition definition();
    std::string invoke(const std::string& operation_id,const std::string& run_id,
        const std::string& arguments_json,std::int64_t expires_unix_ms,std::stop_token cancel={},InstructionPrecondition guidance={},
        const std::optional<std::string>& observed_content={});
    // Backend-only read of a quarantined edit. Observed bytes do not prove who
    // performed an effect; this does not journal success, replay or release it.
    EditRecoveryInspection inspect_uncertain(const std::string& operation_id,std::stop_token cancel={}) override;
private:
    PersistenceService& store_;
    WorkspaceTools& workspace_;
    std::string owner_workspace_,folder_id_;
    std::int64_t workspace_revision_=1;
};
}

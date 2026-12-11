#pragma once
#include "agentflow/edit_executor.hpp"

namespace agentflow {
WorkspaceSnapshot execute_approved_workspace_edit(PersistenceService& store,
    const std::string& id, const std::string& run, const std::string& workspace,
    const std::string& owner_workspace, const std::string& folder_id, std::int64_t workspace_revision,
    const WorkspaceEditPlan& plan, std::int64_t expiry, std::stop_token cancel,
    InstructionPrecondition guidance,
    const std::function<WorkspaceSnapshot(const WorkspaceEditPlan&, std::stop_token)>& apply);
}

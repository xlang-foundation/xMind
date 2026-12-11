#include "approved_workspace_edit.hpp"
#include "nlohmann/json.hpp"

namespace agentflow {
WorkspaceSnapshot execute_approved_workspace_edit(PersistenceService& store,
    const std::string& id, const std::string& run, const std::string& workspace,
    const std::string& owner_workspace, const std::string& folder_id, std::int64_t workspace_revision,
    const WorkspaceEditPlan& plan, std::int64_t expiry, std::stop_token cancel,
    InstructionPrecondition guidance,
    const std::function<WorkspaceSnapshot(const WorkspaceEditPlan&, std::stop_token)>& apply) {
    using Json=nlohmann::json;
    if(plan.before.workspace_id!=workspace) throw ToolAccessDenied("Edit proposal belongs to another workspace folder");
    // Owned plan bytes cannot change while the controller reviews them. The
    // repository bounds this JSON before any grant or filesystem effect.
    OperationSpec spec{run,owner_workspace,"replace_file",Json{
        {"workspace_id",owner_workspace},{"folder_id",folder_id},{"workspace_revision",workspace_revision},{"target_workspace_id",workspace},
        {"path",plan.before.path},{"file_id",plan.before.file_id},
        {"before_content",plan.before.content},{"before_sha256",plan.before.content_sha256},
        {"after_content",plan.after_content},{"after_sha256",plan.after_sha256},
        {"replaced_occurrences",plan.replaced_occurrences}}.dump()};
    if(!plan.parent_id.empty()){auto payload=Json::parse(spec.arguments_json);payload["parent_id"]=plan.parent_id;spec.arguments_json=payload.dump();}
    guidance.validate();if(guidance.verify){auto payload=Json::parse(spec.arguments_json);payload["repository_guidance"]=Json::parse(guidance.metadata_json);spec.arguments_json=payload.dump();}
    PermissionWaiter(store).acquire(id,spec,expiry,cancel);
    auto finish=[&](OperationState outcome,const std::string& result) {
        try {store.finish_operation(id,outcome,result).get();}
        catch(...) {throw EditOutcomeUnrecorded("Edit outcome could not be recorded; stop execution and recover the claimed operation");}
    };
    WorkspaceSnapshot actual;
    if(guidance.verify){try{guidance.verify(cancel);}catch(...){finish(OperationState::failed,R"({"reason":"repository_guidance_changed_or_unavailable_before_effect"})");throw;}}
    if(guidance.before_effect){try{guidance.before_effect(id,cancel);}catch(...){finish(OperationState::failed,R"({"reason":"owner_authority_unavailable_before_effect"})");throw;}}
    try {actual=apply(plan,cancel);}
    catch(const ToolMutationUncertain&) {finish(OperationState::uncertain,R"({"reason":"file_effect_uncertain"})");throw;}
    catch(const ToolContentConflict&) {finish(OperationState::failed,R"({"reason":"stale_edit_precondition"})");throw;}
    catch(const ToolAccessDenied&) {finish(OperationState::failed,R"({"reason":"workspace_access_denied_before_effect"})");throw;}
    catch(const ToolFileError&) {finish(OperationState::failed,R"({"reason":"file_unavailable_before_effect"})");throw;}
    catch(const ToolCancelled&) {finish(OperationState::failed,R"({"reason":"cancelled_before_effect"})");throw;}
    catch(const std::invalid_argument&) {finish(OperationState::failed,R"({"reason":"invalid_edit_before_effect"})");throw;}
    catch(...) {finish(OperationState::uncertain,R"({"reason":"unexpected_edit_failure"})");throw;}
    // No cancellation check after actual application: record what happened.
    // Result construction/journaling failure leaves an executing claim for
    // startup recovery; it must never be converted into a no-effect failure.
    try {
        finish(OperationState::succeeded,Json{{"path",actual.path},{"workspace_id",actual.workspace_id},
            {"file_id",actual.file_id},{"before_sha256",plan.before.content_sha256},
            {"after_sha256",actual.content_sha256},{"size",actual.content.size()}}.dump());
    } catch(const EditOutcomeUnrecorded&) {throw;}
    catch(...) {throw EditOutcomeUnrecorded("Applied edit outcome could not be encoded; recovery is required");}
    return actual;
}
}

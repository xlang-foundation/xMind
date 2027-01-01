#pragma once
#include "agentflow/agent_service.hpp"
#include "agentflow/graph_service.hpp"
#include <map>
#include <functional>
#include <mutex>
namespace agentflow {
using AgentRootExecutorFactory=std::function<std::shared_ptr<AgentRootExecutor>(PersistenceService&,const AgentSettings&)>;
// A configured backend execution generation. Provider changes are permitted
// only when both single-agent and graph ownership have become idle.
class ExecutionPlatform final : public RunExecutor,public GraphExecution {
public:
    ExecutionPlatform(PersistenceService& store,AgentSettings settings,
        std::size_t workers=2,std::size_t capacity=128,AgentRootExecutorFactory root_executor_factory={});
    ~ExecutionPlatform();
    Run submit(std::string id,std::string session,std::string prompt) override;
    Run submit_model(std::string id,std::string session,std::string prompt,std::string model) override;
    Run submit_with_attachments(std::string id,std::string session,std::string prompt,std::string model,
        std::vector<PromptFileAttachment> files,std::optional<WorkspaceAdmission> workspace={},
        std::optional<ProviderProfileAdmission> profile={}) override;
    Run submit_queued(std::string id,std::string session,std::string prompt,std::string model,std::string inbox_id,
        std::optional<WorkspaceAdmission> workspace={},std::optional<ProviderProfileAdmission> profile={},std::vector<PromptFileAttachment> files={}) override;
    Run submit_message(std::string id,std::string context,std::string message,std::string content,std::string identity) override;
    Run continue_a2a_task(std::string task,std::string message,std::string context,std::string identity,std::string content,std::string payload,std::string input_json,std::string human_request_id = {}) override;
    std::vector<std::string> models() const override;
    ExecutionWorkspaceMetadata execution_workspace()const override;
    WorkspaceMembershipSnapshot workspace_membership_snapshot()const override;
    void initialize_vcs(std::string_view provider,std::string folder_id={})override;
    std::vector<WorkspaceVcsFileStatus> vcs_status(std::string folder_id={})const override;
    WorkspaceVcsInfo vcs_info(std::string folder_id={})const override;
    std::optional<WorkspaceVcsReviewBase> vcs_base(std::string folder_id={})const override;
    std::vector<WorkspaceVcsFileDiff> vcs_diff(std::string_view,std::optional<std::string>,unsigned,std::string folder_id={})const override;
    bool supports_workspace_browsing()const override{return static_cast<bool>(workspace_binding_);}
    WorkspaceListing browse_workspace_files(const std::string& path)const override;
    WorkspaceFind find_workspace_files(const std::string& query,const std::string& path,std::size_t limit,bool hidden,bool respect_ignore,std::string type)const override;
    WorkspaceFile browse_workspace_file(const std::string& path)const override;
    bool supports_skill_catalogue()const override;
    bool supports_session_skills()const override{return supports_skill_catalogue();}
    bool supports_agent_selection()const override{return true;}
    std::vector<AgentDefinitionMetadata> agent_definitions()const override;
    AgentDefinition agent_definition(const std::string& id)const override;
    SessionAgentState session_agent(const std::string& session)const override;
    SessionAgentState select_session_agent(const std::string& session,std::optional<AgentDefinitionMetadata> selected,std::int64_t expected_revision)override;
    WorkspaceSkillCatalogue workspace_skills()const override;
    std::vector<LanguageServerMetadata> language_server_profiles()const override;
    std::string language_server_query(const LanguageServerRequest& request)override;
    WorkspaceSessionSkills session_skills(const std::string& session)const override;
    WorkspaceSessionSkills replace_session_skills(const std::string& session,std::vector<std::string> ids,std::int64_t revision,WorkspaceAdmission expected)override;
    Run submit_workspace(std::string id,std::string session,std::string prompt,std::string model,
        WorkspaceAdmission expected,std::optional<ProviderProfileAdmission> profile={})override;
    Run submit_goal_graph(GoalGraphRequest request) override;
    Run submit_graph_workspace(std::string id,std::string session,std::string graph,std::int64_t revision,
        std::string prompt,std::string model,WorkspaceAdmission expected,std::optional<ProviderProfileAdmission> profile={})override;
    Run submit_graph_workspace_with_attachments(std::string id,std::string session,std::string graph,std::int64_t revision,
        std::string prompt,std::string model,WorkspaceAdmission expected,std::optional<ProviderProfileAdmission> profile,
        std::vector<PromptFileAttachment> files)override;
    bool supports_delegation() const override;
    bool supports_dynamic_planning() const override;
    bool supports_context() const override;
    ContextControlSnapshot context_status(const std::string& session,const std::string& model={})const override;
    ContextManualStatus context_request(const std::string& session,const std::string& request,const std::string& model={})const override;
    ContextManualStatus request_context(const std::string& session,const std::string& request,
        const std::string& actor,std::int64_t expected_head_revision,const std::string& model={})override;
    Run plan_input(const std::string& root,const std::string& request,std::string input_json,
        const std::string& actor,std::int64_t revision,std::int64_t state_sequence) override;
    Run resume_plan(const std::string& root,const std::string& actor,
        std::int64_t revision,std::int64_t state_sequence) override;
    void cancel(const std::string& id) override;
    bool healthy() const override;
    bool available() const override;
    bool supports_file_edit_proposals()const override{return file_edit_proposals_;}
    bool idle() const override;
    std::vector<GraphExecutionMetadata> graphs() const override;
    Run submit_graph(std::string id,std::string session,std::string graph,std::int64_t revision,
        std::string prompt,std::string model={}) override;
    Run start_validation(std::string id,std::string session,ValidationRequest request) override;
    Run start_validation(std::string id,std::string session,ValidationRequest request,const std::string& public_authority);
    Run restore_operation(std::string id,std::string session,std::string operation_id) override;
    bool supports_graph_tree_human_input()const override;
    GraphRootRecord tree_human_input(const std::string& root,const std::string& owner,const std::string& node,
        const std::string& input,const std::string& actor,std::int64_t root_revision,std::int64_t owner_revision) override;
    GraphRootRecord human_input(const std::string& root,const std::string& node,
        const std::string& input,const std::string& actor,std::int64_t revision) override;
    Run resume_graph(const std::string& root,const std::string& actor,std::int64_t revision)override;
    GraphContextMetadata graph_context(const std::string& root)const override;
private:
    struct LanguageServerWorkspace;
    std::unique_ptr<WorkspaceToolSet> workspace_membership()const;
    std::string language_server_query_admitted(const LanguageServerRequest& request,const std::vector<WorkspaceToolFolder>& folders,bool prune_cache,const std::string& server_id={});
    WorkspaceTools& vcs_folder(WorkspaceToolSet& membership,const std::string& folder_id)const;
    PersistenceService& store_;
    bool file_edit_proposals_=false;
    std::unique_ptr<WorkspaceTools> workspace_binding_;
    std::string workspace_authority_;
    std::function<WorkspaceMembershipSnapshot()> workspace_membership_snapshot_;
    std::shared_ptr<LanguageServerToolRegistry> language_servers_;
    mutable std::mutex language_server_workspaces_mutex_;
    mutable std::map<std::string,std::shared_ptr<LanguageServerWorkspace>> language_server_workspaces_;
    // Agent and graph services retain independent executors, but all top-level
    // roots reserve from this one backend-wide ownership budget.
    std::shared_ptr<RootAdmissionPool> root_admission_;
    std::unique_ptr<AgentService> agents_;
    std::unique_ptr<GraphService> graphs_;
};
}

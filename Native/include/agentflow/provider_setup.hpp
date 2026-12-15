#pragma once
#include "agentflow/agent_service.hpp"
#include "agentflow/graph_service.hpp"
namespace agentflow {
struct ProviderSetupMetadata {std::int64_t revision=0;std::string provider,model,endpoint;bool configured=false;ProviderWire wire=ProviderWire::chat_completions;};
// Full-access local-owner setup. The endpoint/workspace remain backend policy;
// clients supply model identity and a key, never an arbitrary destination.
class ProviderSetup {
public:
    virtual ~ProviderSetup()=default;
    virtual ProviderSetupMetadata configuration() const=0;
    virtual std::vector<std::string> discover(SecretBytes key,std::int64_t expected_revision)=0;
    virtual ProviderSetupMetadata configure(std::string model,SecretBytes key,std::int64_t expected_revision)=0;
};
class ProviderRuntime final : public RunExecutor,public ProviderSetup,public GraphExecution {
public:
    ProviderRuntime(PersistenceService& store,AgentSettings base,std::size_t workers=2,std::size_t capacity=128,
        std::string endpoint="https://api.openai.com/v1/chat/completions",
        std::string discovery_endpoint="https://api.openai.com/v1/models",std::string responses_endpoint={});
    ~ProviderRuntime();
    ProviderSetupMetadata configuration() const override;
    std::vector<std::string> discover(SecretBytes key,std::int64_t expected_revision) override;
    ProviderSetupMetadata configure(std::string model,SecretBytes key,std::int64_t expected_revision) override;
    Run submit(std::string id,std::string session,std::string prompt) override;
    Run submit_model(std::string id,std::string session,std::string prompt,std::string model) override;
    Run submit_queued(std::string id,std::string session,std::string prompt,std::string model,std::string inbox_id,
        std::optional<WorkspaceAdmission> workspace={},std::optional<ProviderProfileAdmission> profile={},std::vector<PromptFileAttachment> files={}) override;
    Run submit_message(std::string id,std::string context,std::string message,std::string content,std::string identity) override;
    Run continue_a2a_task(std::string task,std::string message,std::string context,std::string identity,std::string content,std::string payload,std::string input_json,std::string human_request_id = {}) override;
    ExecutionWorkspaceMetadata execution_workspace()const override;
    WorkspaceMembershipSnapshot workspace_membership_snapshot()const override;
    std::vector<std::string> models() const override;
    void initialize_vcs(std::string_view provider,std::string folder_id={})override;
    std::vector<WorkspaceVcsFileStatus> vcs_status(std::string folder_id={})const override;
    WorkspaceVcsInfo vcs_info(std::string folder_id={})const override;
    std::optional<WorkspaceVcsReviewBase> vcs_base(std::string folder_id={})const override;
    std::vector<WorkspaceVcsFileDiff> vcs_diff(std::string_view,std::optional<std::string>,unsigned,std::string folder_id={})const override;
    bool supports_delegation() const override;
    bool supports_dynamic_planning() const override;
    Run plan_input(const std::string& root,const std::string& request,std::string input_json,
        const std::string& actor,std::int64_t revision,std::int64_t state_sequence) override;
    Run resume_plan(const std::string& root,const std::string& actor,
        std::int64_t revision,std::int64_t state_sequence) override;
    void cancel(const std::string& id) override;
    bool healthy() const override;
    bool available() const override;
    std::vector<GraphExecutionMetadata> graphs() const override;
    Run restore_operation(std::string id,std::string session,std::string operation_id) override;
    Run submit_graph(std::string id,std::string session,std::string graph,std::int64_t revision,
        std::string prompt,std::string model={}) override;
    bool supports_graph_tree_human_input()const override;
    GraphRootRecord tree_human_input(const std::string& root,const std::string& owner,const std::string& node,
        const std::string& input,const std::string& actor,std::int64_t root_revision,std::int64_t owner_revision) override;
    GraphRootRecord human_input(const std::string& root,const std::string& node,
        const std::string& input,const std::string& actor,std::int64_t revision) override;
private:
    struct Impl;std::unique_ptr<Impl> impl_;
};
}

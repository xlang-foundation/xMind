#pragma once
#include "agentflow/graph_runner.hpp"
#include "agentflow/run_executor.hpp"
#include "agentflow/root_admission_pool.hpp"

namespace agentflow {
struct GoalGraphRequest {
    std::string id,session,graph,model;
    std::int64_t graph_revision=0,goal_revision=0;
    WorkspaceAdmission workspace;
    std::optional<ProviderProfileAdmission> profile;
};
struct ValidationRequest {
    WorkspaceAdmission workspace;
    std::string profile_id, workdir, folder_id;
    std::int64_t profile_revision=0;
    std::vector<std::string> arguments;
};
std::string validation_repair_evidence(PersistenceService&, const std::string& session,
    const std::string& run, const WorkspaceAdmission&);

struct GraphExecutionMetadata {
    std::string id;
    std::int64_t revision;
    std::size_t node_count;
    bool executable;
};
struct GraphContextMetadata {
    bool enabled=false,resumable=false;
    std::optional<std::int64_t> remaining_active_ms;
};
// Access adapters authenticate/authorize callers before invoking this boundary.
// Plans are immutable backend catalog entries, never request-supplied code.
class GraphExecution {
public:
    virtual ~GraphExecution()=default;
    virtual bool healthy()const{return false;}
    virtual bool idle()const{return false;}
    virtual std::vector<GraphExecutionMetadata> graphs() const=0;
    virtual bool supports_graph_profile_admission()const{return false;}
    virtual Run submit_goal_graph(GoalGraphRequest){throw RunUnavailable("Goal execution is unavailable");}
    virtual Run submit_graph_workspace(std::string,std::string,std::string,std::int64_t,std::string,std::string,
        WorkspaceAdmission,std::optional<ProviderProfileAdmission> = {}){throw RunUnavailable("Graph workspace-bound admission is unavailable");}
    virtual Run submit_graph_workspace_with_attachments(std::string id,std::string session,std::string graph,std::int64_t revision,
        std::string prompt,std::string model,WorkspaceAdmission workspace,std::optional<ProviderProfileAdmission> profile,
        std::vector<PromptFileAttachment> files){
        if(!files.empty())throw RunUnavailable("Graph file attachments are unavailable");
        return submit_graph_workspace(std::move(id),std::move(session),std::move(graph),revision,std::move(prompt),std::move(model),std::move(workspace),std::move(profile));
    }
    virtual Run submit_graph_profile(std::string,std::string,std::string,std::int64_t,std::string,std::string,ProviderProfileAdmission){throw RunUnavailable("Graph provider profile admission is unavailable");}
    virtual Run submit_graph(std::string id,std::string session,std::string graph,
        std::int64_t revision,std::string prompt,std::string model={})=0;
    virtual Run start_validation(std::string,std::string,ValidationRequest){throw RunUnavailable("Direct validation is unavailable");}
    virtual Run restore_operation(std::string,std::string,std::string){throw RunUnavailable("Direct file restore is unavailable");}
    virtual GraphRootRecord human_input(const std::string& root,const std::string& node,
        const std::string& input,const std::string& actor,std::int64_t revision)=0;
    virtual bool supports_graph_tree_human_input()const{return false;}
    virtual GraphRootRecord tree_human_input(const std::string&,const std::string&,const std::string&,const std::string&,const std::string&,std::int64_t,std::int64_t){throw RunUnavailable("Nested graph human input is unavailable");}
    virtual Run resume_graph(const std::string&,const std::string&,std::int64_t){throw RunUnavailable("Graph resume is unavailable");}
    virtual GraphContextMetadata graph_context(const std::string&)const{return {};}
};
// Owns queued/running/paused graph roots independently of connected views.
// Persistence must outlive the service and its bounded worker pool.
class GraphService final : public GraphExecution {
public:
    GraphService(PersistenceService& store,AgentSettings settings,
        std::size_t workers=2,std::size_t capacity=128,std::size_t node_parallel=2,
        std::shared_ptr<RootAdmissionPool> root_admission={});
    ~GraphService();
    std::vector<GraphExecutionMetadata> graphs() const override;
    Run submit_graph(std::string id,std::string session,std::string graph,
        std::int64_t revision,std::string prompt,std::string model={}) override;
    Run submit_graph_with_attachments(std::string id,std::string session,std::string graph,std::int64_t revision,
        std::string prompt,std::string model,std::vector<PromptFileAttachment> files,std::int64_t expected_workspace_revision,
        std::int64_t goal_revision=0);
    Run start_validation(std::string id,std::string session,ValidationRequest request) override;
    Run restore_operation(std::string id,std::string session,std::string operation_id) override;
    GraphRootRecord human_input(const std::string& root,const std::string& node,
        const std::string& input,const std::string& actor,std::int64_t revision) override;
    bool supports_graph_tree_human_input()const override{return true;}
    GraphRootRecord tree_human_input(const std::string& root,const std::string& owner,const std::string& node,
        const std::string& input,const std::string& actor,std::int64_t root_revision,std::int64_t owner_revision) override;
    Run resume_graph(const std::string& root,const std::string& authenticated_actor,
        std::int64_t expected_checkpoint_revision) override;
    GraphContextMetadata graph_context(const std::string& root)const override;
    void cancel(const std::string& id,const std::string& actor);
    bool healthy() const override;
    bool idle() const override;
    void close();
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

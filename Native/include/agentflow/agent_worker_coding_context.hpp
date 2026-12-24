#pragma once
#include "agentflow/agent_worker_channel.hpp"
#include "agentflow/agent_worker_read_context.hpp"
#include "agentflow/agent_worker_file_host.hpp"
#include "agentflow/agent_worker_process_host.hpp"
#include "agentflow/agent_worker_process_service.hpp"
#include "agentflow/agent_worker_remote_host.hpp"
#include "agentflow/agent_worker_callable_host.hpp"
#include "agentflow/process_executor.hpp"
#include <deque>
#include <map>
#include <set>
#include <string_view>

namespace agentflow {
// Backend-only composition. File operations share the guidance window actually
// admitted to the model and the same serialized native workspace ownership.
class AgentWorkerCodingContext final:public AgentReadToolHost,public AgentFileToolHost,public AgentWorkerProcessService,public AgentRemoteToolHost,public AgentWorkerCallableService {
public:
    AgentWorkerCodingContext(PersistenceService&,AgentWorkerLeaseSpec,AgentReadToolOwnerContext,
        AgentWorkerReadRequestPolicy,AgentWorkerChannel::Deadline,std::stop_token={},std::shared_ptr<AgentProcessToolHost> process_owner={},std::optional<AgentRemoteToolOwnerContext> remote_owner={},std::optional<AgentCallableToolOwnerContext> callable_owner={});
    InstructionPrecondition planning_guidance(const std::string& directory,std::stop_token stop={}){return reads_.planning_guidance(directory,stop);}
    ModelRequest prepare(std::stop_token={});
    bool has_native_history_read()const;
    std::optional<ModelRequest> try_chat_input_recovery(const std::string& attempt,const ModelRequest&,
        const ProviderInputLimitDetails&,std::stop_token);
    ModelRequest rebuild_chat_input(const std::string& attempt,const ModelRequest&,std::stop_token);
    void validate_completion(const ModelRequest&,const ModelCompletion&);
    void admit(const std::string&,const ModelRequest&,std::stop_token={});
    AgentReadToolResult invoke(const AgentWorkspaceInvocation&,std::stop_token={})override;
    AgentFileToolResult invoke(const AgentFileToolInvocation&,std::stop_token={})override;
    AgentProcessToolResult invoke(const AgentProcessToolInvocation&,std::stop_token={})override;
    bool join_processes(const std::string& attempt,std::stop_token={})override;
    void drain_process_dispatch(AgentWorkerChannel::Deadline deadline){
        if(processes_&&!processes_->drain_until(deadline))
            throw AgentWorkerChannelTimeout("Waiting for the active process receipt during retirement");
    }
    AgentRemoteToolResult invoke(const AgentRemoteToolInvocation&,std::stop_token={})override;
    AgentCallableToolResult invoke(const AgentCallableInvocation&,std::stop_token={})override;
    std::vector<std::string> tool_names(std::stop_token={})override;
    AgentWorkerFileHost& files()noexcept{return *files_;}
private:
    struct ObservedRead {
        std::string call_id,arguments_json,output_json,folder_id,path;
    };
    using ObservedFile=std::pair<std::string,std::string>;
    using ObservedContent=std::map<ObservedFile,std::string>;
    struct LiteralEditRecovery {
        std::string attempt_id,call_id,arguments_json,output_json;
        ObservedFile file;
        std::string observed_content,feedback_json;
        std::optional<ModelRecoveryRead> required_read;
    };
    struct UnobservedLiteralMiss {
        std::string attempt_id,normalized_arguments;
        ObservedFile file;
    };
    struct ChatInputRecovery {
        std::string rejected_attempt,rejected_request_binding;
        std::uint32_t input_limit;
        bool compact_palette;
        ModelRequest request;
    };
    ModelRequest prepare_request(std::stop_token,ModelRequest* read_window,
        std::optional<std::uint32_t> proposed_chat_limit={},bool propose_compact=false);
    ObservedContent observations_in(const ModelRequest&)const;
    void bind_observed_edits(const std::string& attempt,const ModelRequest& request);
    std::optional<std::string> observed_edit_content(const AgentFileToolInvocation&)const;
    void remember_edit_anchor_source(const AgentFileToolInvocation&,const AgentFileToolResult&,
                                     const ObservedFile&,std::string_view old_text);
    void remember_literal_edit_recovery(const AgentFileToolInvocation&,const AgentFileToolResult&);
    void project_literal_edit_recovery(ModelRequest&);

    AgentWorkerReadContext reads_;
    std::optional<ChatInputRecovery> chat_input_recovery_;
    std::deque<ObservedRead> observed_reads_;
    ObservedContent delivered_edit_content_;
    std::string observed_edit_attempt_;
    std::optional<LiteralEditRecovery> literal_edit_recovery_;
    std::optional<UnobservedLiteralMiss> unobserved_literal_miss_;
    // A recovery read can only be recorded against this admitted attempt.
    std::string literal_read_recovery_attempt_;

    std::vector<ModelToolDefinition> tools_;
    std::unique_ptr<AgentWorkerFileHost> files_;
    std::shared_ptr<AgentProcessToolHost> process_;
    std::unique_ptr<AgentWorkerProcessHost> processes_;
    std::unique_ptr<AgentWorkerRemoteHost> remotes_;
    std::unique_ptr<AgentWorkerCallableHost> callables_;
    std::set<std::string> callable_names_;
    std::function<std::vector<ModelToolDefinition>(std::stop_token)> refresh_catalogue_;
    bool remote_catalogue_invalidated_=false;
    std::vector<std::string> joined_process_notes_;
    std::map<std::string,bool> joined_attempts_;
    bool join_outcome_unrecorded_=false;
};
}

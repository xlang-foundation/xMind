#include "agentflow/agent_worker_coding_owner.hpp"
#include "agentflow/agent_worker_native_model.hpp"
#include "agentflow/agent_worker_coding_context.hpp"
#include "agentflow/agent_worker_context_window.hpp"
#include "agentflow/agent_worker_planning_owner.hpp"
#include "agentflow/persistence_service.hpp"
#include <algorithm>

namespace agentflow {
struct AgentWorkerCodingOwner::Impl {
    AgentWorkerCodingContext context;
    std::unique_ptr<AgentWorkerContextWindow> context_window;
    std::unique_ptr<AgentWorkerModelHost> model;
    std::unique_ptr<AgentWorkerJournalHost> native_journal;
    std::unique_ptr<NativePlanningBinding> native_planning;
    std::unique_ptr<NativeWorkerModelBinding> native_model;
    Impl(PersistenceService& store,AgentWorkerLeaseSpec lease,const AgentWorkerScope& scope,
        AgentReadToolOwnerContext owner,AgentWorkerReadRequestPolicy policy,ChatProviderConfig provider,
        std::string identity,std::shared_ptr<AgentModelGateway> gateway,AgentWorkerChannel::Deadline deadline,std::stop_token cancel,std::shared_ptr<AgentProcessToolHost> process_owner,std::optional<AgentRemoteToolOwnerContext> remote_owner,std::optional<AgentCallableToolOwnerContext> callable_owner)
        :context(store,lease,std::move(owner),policy,deadline,cancel,std::move(process_owner),std::move(remote_owner),std::move(callable_owner)){
        if(scope!=AgentWorkerScope{lease.root_run_id,lease.owner_run_id,lease.workspace_id,lease.generation,lease.workspace_revision})throw Conflict("Coding worker scope differs from captured lease");
        AgentWorkerModelPolicy model_policy{policy.include_usage,policy.max_output_tokens,std::move(identity)};
        const auto offers=[&](std::string_view name){
            return std::any_of(policy.tools.begin(),policy.tools.end(),[&](const auto& tool){return tool.name==name;});
        };
        model_policy.project_plan_revision=policy.planning&&!policy.context&&lease.owner_run_id==lease.root_run_id&&
            provider.wire==ProviderWire::chat_completions&&provider.chat_dialect==ChatDialect::openai&&
            offers("plan_tasks")&&offers("revise_plan");
        model_policy.request_context=[this](std::stop_token stop){return context.prepare(stop);};
        model_policy.admit_context=[this](const std::string& attempt,const ModelRequest& request,std::stop_token stop){context.admit(attempt,request,stop);};
        AgentWorkerJournalModelHooks hooks;
        if(policy.context){
            context_window=std::make_unique<AgentWorkerContextWindow>(store,lease,provider,*policy.context,gateway,
                [this](std::stop_token stop){return context.prepare(stop);},
                [this](const std::string& attempt,const ModelRequest& raw,std::stop_token stop){context.admit(attempt,raw,stop);},deadline,cancel,policy.planning?policy.planning->budget:policy.context_budget);
            model_policy.request_context=[this](std::stop_token stop){return context_window->prepare(stop);};
            model_policy.admit_context=[this](const std::string& attempt,const ModelRequest& request,std::stop_token stop){context_window->admit(attempt,request,stop);};
            model_policy.reject_context=[this](const std::string& attempt,const ModelRequest& request,std::int64_t elapsed,std::stop_token stop){return context_window->reject(attempt,request,elapsed,stop);};
            model_policy.rebuild_context=[this](const std::string& attempt,const ModelRequest& request,std::stop_token stop){return context_window->rebuild(attempt,request,stop);};
            hooks.reserve=[this](const std::string& attempt,std::stop_token stop){return context_window->reserve(attempt,stop);};
            hooks.start=[this](const std::string& attempt,std::stop_token stop){return context_window->start(attempt,stop);};
            hooks.finish=[this](const std::string& attempt,std::stop_token stop){return context_window->finish(attempt,stop);};
            if(policy.planning)hooks.reserve_planning_continuation=[this](const std::string& call,const std::string& attempt,std::stop_token stop){return context_window->reserve_planning_continuation(call,attempt,stop);};
        }else if(policy.observed_line_edits&&lease.owner_run_id==lease.root_run_id&&
                 provider.wire==ProviderWire::chat_completions&&provider.chat_dialect==ChatDialect::openai&&
                 !provider.max_input_tokens()&&policy.history_provider&&
                 policy.history_provider->model==provider.model&&policy.history_provider->endpoint==provider.endpoint&&
                 policy.history_provider->wire==provider.wire&&policy.history_provider->chat_dialect==provider.chat_dialect&&
                 !policy.history_provider->max_input_tokens()&&context.has_native_history_read()){
            const auto budget_policy=store.root_budget(lease.root_run_id).get().spec.policy_id;
            if(budget_policy=="native.direct-agent"||(budget_policy=="native.dynamic-plan"&&policy.planning)){
                model_policy.try_chat_input_recovery=[this](const std::string& attempt,const ModelRequest& request,
                        const ProviderInputLimitDetails& limit,std::stop_token stop){
                    return context.try_chat_input_recovery(attempt,request,limit,stop);
                };
                model_policy.rebuild_context=[this](const std::string& attempt,const ModelRequest& request,std::stop_token stop){
                    return context.rebuild_chat_input(attempt,request,stop);
                };
                model_policy.validate_completion=[this](const ModelRequest& request,const ModelCompletion& response){
                    context.validate_completion(request,response);
                };
            }
        }
        if(policy.planning&&!context_window)hooks.reserve_planning_continuation=[&store,lease,deadline,cancel,budget=policy.planning->budget](const std::string& call,const std::string& attempt,std::stop_token stop){if(!attempt.empty()&&store.dynamic_plan_call(call).get().continuation_attempt_id!=attempt)throw Conflict("Worker changed the backend-selected continuation attempt");return budget->reserve_continuation(call,stop,[&](const std::string& id,const std::string& selected,std::stop_token token){return store.reserve_agent_worker_planning_continuation(lease,id,selected,deadline,cancel,token).get();});};
        if(policy.planning)hooks.complete=[&store,lease,budget=policy.planning->budget,deadline,cancel](const std::string& attempt,std::stop_token stop){budget->check(stop);if(lease.owner_run_id!=lease.root_run_id)return store.complete_agent_worker_run(lease,attempt,deadline,cancel,stop).get();return store.complete_agent_worker_dynamic_run(lease,attempt,budget->segment_id(),budget->active_elapsed_ms(),deadline,cancel,stop).get();};
        if(policy.planning)native_planning=std::make_unique<NativePlanningBinding>(bind_agent_worker_planning_context(policy.planning->callbacks,store,lease,context_window.get(),[this](const std::string& directory,std::stop_token stop){return context.planning_guidance(directory,stop);}));
        model=std::make_unique<AgentWorkerModelHost>(store,lease,std::move(provider),std::move(policy.tools),std::move(model_policy),std::move(gateway),deadline,cancel);
        native_journal=std::make_unique<AgentWorkerJournalHost>(store,context.files(),deadline,cancel,hooks);
        native_model=std::make_unique<NativeWorkerModelBinding>(*model,native_journal.get(),&context,&context,&context,&context,&context,native_planning.get());
    }
};
AgentWorkerCodingOwner::AgentWorkerCodingOwner(PersistenceService& store,AgentWorkerLeaseSpec lease,const AgentWorkerScope& scope,
    AgentReadToolOwnerContext owner,AgentWorkerReadRequestPolicy policy,ChatProviderConfig provider,std::string identity,
    std::shared_ptr<AgentModelGateway> gateway,AgentWorkerChannel::Deadline deadline,std::stop_token cancel,std::shared_ptr<AgentProcessToolHost> process_owner,std::optional<AgentRemoteToolOwnerContext> remote_owner,std::optional<AgentCallableToolOwnerContext> callable_owner)
    :impl_(std::make_unique<Impl>(store,std::move(lease),scope,std::move(owner),std::move(policy),std::move(provider),std::move(identity),std::move(gateway),deadline,cancel,std::move(process_owner),std::move(remote_owner),std::move(callable_owner))){}
AgentWorkerCodingOwner::~AgentWorkerCodingOwner()=default;
bool AgentWorkerCodingOwner::outcome_unrecorded()const noexcept{return impl_->native_model->outcome_unrecorded();}
void AgentWorkerCodingOwner::drain_process_dispatch(AgentWorkerChannel::Deadline deadline){
    impl_->context.drain_process_dispatch(deadline);
}
NativeWorkerModelAccess AgentWorkerCodingOwner::native_model_access()const{return impl_->native_model->access();}
}

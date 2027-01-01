#include "agentflow/agent_service.hpp"
#include "agentflow/agent_definitions.hpp"
#include "agentflow/delegation_executor.hpp"
#include "agentflow/dynamic_plan_executor.hpp"
#include "agentflow/http_stream_transport.hpp"
#include <atomic>
#include <random>
#include <sstream>
#include <iomanip>
#include <algorithm>
#include <condition_variable>
#include <list>
#include <map>
#include <mutex>
#include <set>
#include <thread>
#include "nlohmann/json.hpp"

namespace agentflow {
namespace {
using Json=nlohmann::json;
bool terminal(RunState state){return state==RunState::completed||state==RunState::failed||state==RunState::cancelled;}
void controller(const std::string& actor){
    if(actor.empty()||actor.size()>128||actor.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")!=std::string::npos)
        throw std::invalid_argument("Invalid authenticated plan controller");
}
AgentSettings ordinary_settings(AgentSettings settings){
    // Ordinary agents retain the direct model/tool loop unless their registered
    // workspace policy exposes the bounded planning tools for model selection.
    return settings;
}
bool runnable(const DynamicPlanRecord& plan){const auto decision=inspect_dynamic_plan(plan);return !decision.halted&&(!decision.ready.empty()||decision.report_ready);}
std::int64_t now_ms(){return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();}
std::string context_owner_id(){std::random_device source;std::ostringstream result;result<<std::hex<<std::setfill('0');for(int i=0;i<4;++i)result<<std::setw(8)<<source();return result.str();}
ContextFailureCode context_failure(const std::exception_ptr& failure){
    try{std::rethrow_exception(failure);}
    catch(const TransportCancelled&){return ContextFailureCode::cancelled;}
    catch(const TransportTimeout&){return ContextFailureCode::deadline;}
    catch(const RootBudgetDeadlineExceeded&){return ContextFailureCode::deadline;}
    catch(const ContextSourceChanged&){return ContextFailureCode::source_changed;}
    catch(const ContextBindingChanged&){return ContextFailureCode::binding_changed;}
    catch(const ContextCapacityExceeded&){return ContextFailureCode::capacity_exceeded;}
    catch(const ModelRequestCapacityExceeded&){return ContextFailureCode::capacity_exceeded;}
    catch(const ResponsesContextError&){return ContextFailureCode::invalid_result;}
    catch(const ProviderHttpError&){return ContextFailureCode::provider_failure;}
    catch(const TransportError&){return ContextFailureCode::provider_failure;}
    catch(...){return ContextFailureCode::native_failure;}
}
}
struct AgentService::Impl {
    enum class Phase {queued,working,waiting,faulted};
    struct Job {bool inbox_dispatch=false;std::string id,model,agent_instructions,placement;std::optional<std::vector<std::string>> agent_tools;std::vector<AgentPermissionRule> agent_permissions;std::shared_ptr<const WorkspaceMembershipSnapshot> execution_workspace;Phase phase=Phase::queued;std::stop_source stop;bool user_cancel=false;std::unique_ptr<RootAdmissionPool::Lease> admission;std::unique_ptr<RootAdmissionPool::DispatchTicket> dispatch;std::unique_ptr<RootWorkExecutor::Ticket> work;bool work_committed=false;};
    struct ContextJob {std::string request_id,session,model,owner_id;std::optional<AgentDefinition> agent;ContextBinding binding;std::int64_t head_revision=0;Phase phase=Phase::queued;};
    struct Prepared {};
    PersistenceService& persistence;
    std::shared_ptr<RootAdmissionPool> root_admission;
    std::shared_ptr<RootWorkExecutor> work_pool;
    std::vector<std::shared_future<void>> work_results;
    std::string provider_context;
    bool planning_enabled;
    std::optional<ContextPolicy> context_policy;
    std::shared_ptr<NativeChildExecutor> children;
    std::shared_ptr<DelegationExecutor> delegation;
    std::shared_ptr<DynamicPlanExecutor> planning;
    AgentRunner runner;
    std::shared_ptr<AgentRootExecutor> root_executor;
    AgentRootExecutionRequest execution_request(const std::shared_ptr<Job>& job)const{return {job->id,job->model,job->agent_instructions,job->agent_tools,job->agent_permissions,job->execution_workspace,job->placement};}
    std::optional<AgentDefinition> context_agent(const std::string& session)const{auto saved=persistence.session_agent(session).get().selected;if(saved)return saved;const auto catalog=AgentDefinitionStore(persistence).load();const auto found=std::find_if(catalog.entries.begin(),catalog.entries.end(),[](const auto& entry){return entry.is_default;});return found==catalog.entries.end()?std::optional<AgentDefinition>{}:*found;}
    ContextBinding context_binding(const std::string& session,const std::string& model)const{const auto agent=context_agent(session);return runner.context_binding(model,agent?agent->instructions:std::string{},agent?agent->tools:std::optional<std::vector<std::string>>{},agent?agent->permissions:std::vector<AgentPermissionRule>{});}
    void validate_dynamic_owner(const std::shared_ptr<Job>& job)const{runner.validate_dynamic_owner(job->id,job->model,job->agent_instructions,job->agent_tools,job->agent_permissions);}
    bool uses_executor(const std::shared_ptr<Job>& job)const{return root_executor&&job->placement!="thread";}
    void validate_execution(const std::shared_ptr<Job>& job)const{if(job->placement=="process"&&!root_executor)throw RunUnavailable("Process agent placement has no configured worker owner");if(uses_executor(job))root_executor->validate(execution_request(job));}
    void capture_execution(const std::shared_ptr<Job>& job)const{
        if(!uses_executor(job)){validate_execution(job);return;}
        const auto budget=runner.execution_budget(job->model);
        if(budget&&budget->workspace_identity!="workspace:none")job->execution_workspace=std::make_shared<const WorkspaceMembershipSnapshot>(runner.workspace_membership_snapshot());
        validate_execution(job);
    }
    mutable std::mutex mutex;
    std::mutex close_mutex;
    std::condition_variable changed;
    // The expiry waiter has a different predicate. It must not consume a
    // single work-queue notification intended for an Agent owner.
    std::condition_variable expiry_changed;
    // A working job may hold a reserved wake ticket, but only queued jobs can
    // dispatch. Human input cannot create a second concurrently running owner.
    std::list<std::shared_ptr<Job>> pending;
    std::map<std::string,std::shared_ptr<Job>> active;
    std::vector<std::thread> workers;
    std::thread expiry_worker;
    std::condition_variable context_changed;
    std::list<std::shared_ptr<ContextJob>> context_pending;
    std::map<std::string,std::shared_ptr<ContextJob>> context_jobs;
    std::thread context_worker;
    std::stop_source context_stop;
    std::atomic<bool> context_shutdown=false;
    std::size_t limit,owned_limit;
    bool accepting=true,faulted=false;

    std::optional<AgentDefinition> profile_for_new_run(const std::string& session){
        const auto selected=persistence.session_agent(session).get();
        if(selected.selected)return selected.selected;
        const auto catalog=AgentDefinitionStore(persistence).load();
        const auto configured=std::find_if(catalog.entries.begin(),catalog.entries.end(),[](const auto& value){return value.is_default;});
        if(configured==catalog.entries.end())return {};
        return persistence.replace_session_agent(session,*configured,selected.revision).get().selected;
    }

    Impl(PersistenceService& store,AgentSettings settings,std::size_t count,std::size_t capacity,std::shared_ptr<RootAdmissionPool> budget,std::shared_ptr<AgentRootExecutor> execution)
        :Impl(store,ordinary_settings(std::move(settings)),count,capacity,std::move(budget),std::move(execution),Prepared{}){}
    Impl(PersistenceService& store,AgentSettings settings,std::size_t count,std::size_t capacity,std::shared_ptr<RootAdmissionPool> budget,std::shared_ptr<AgentRootExecutor> execution,Prepared)
        :persistence(store),root_admission(budget?std::move(budget):std::make_shared<RootAdmissionPool>(capacity+count)),work_pool(root_admission->executor()),provider_context(provider_context_json(settings)),planning_enabled(settings.planning.has_value()),
         context_policy(settings.context?std::optional<ContextPolicy>(settings.context->compaction):std::nullopt),
         children(settings.delegation||settings.planning?(execution&&execution->shared_children()?execution->shared_children():std::make_shared<NativeChildExecutor>()):nullptr),
         delegation(settings.delegation?(execution&&execution->shared_delegation()?execution->shared_delegation():std::make_shared<DelegationExecutor>(store,children)):nullptr),
         planning(settings.planning?(execution&&execution->shared_planning()?execution->shared_planning():std::make_shared<DynamicPlanExecutor>(store,children)):nullptr),
         runner(store,std::move(settings),delegation,planning),root_executor(std::move(execution)),limit(capacity),owned_limit(capacity+count){
        if(count==0||count>16||capacity==0||capacity>4096)throw std::invalid_argument("Invalid agent worker capacity");
        // Recovery already interrupts every non-clean owner. Adopt only ordinary
        // typed closed human pauses. Stale authority retains inspection/cancel.
        for(const auto& session:store.sessions().get())for(const auto& run:store.runs(session.id).get()){
            if(run.graph_root||!run.parent_id.empty()||run.state!=RunState::paused)continue;
            const auto plan=store.dynamic_plan_for_root(run.id).get();if(!plan)throw DatabaseError("Ordinary pause has no owned dynamic plan");
            if(active.size()>=limit)throw RunBusy("Paused agent ownership exceeds service capacity");
            verify_pause(run,*plan);
            auto job=std::make_shared<Job>();job->id=run.id;job->phase=Phase::waiting;
            job->admission=root_admission->try_reserve();if(!job->admission)throw RunBusy("Combined agent and graph root capacity is full");
            try{job->model=runner.admitted_dynamic_model(run.id);}
            catch(const DynamicPlanUnavailable&){}
            const auto selected=store.session_agent(run.session_id).get();if(selected.selected){job->agent_instructions=selected.selected->instructions;job->agent_tools=selected.selected->tools;job->agent_permissions=selected.selected->permissions;job->placement=selected.selected->placement;}
            if(uses_executor(job)){
                // Reopen the exact admitted folder set; a current callback can
                // describe another workspace revision after a clean pause.
                for(const auto& event:store.events(run.id).get())if(event.kind=="agent.workspace_membership"){
                    if(job->execution_workspace)throw DatabaseError("Paused worker has duplicate membership receipts");
                    const auto value=Json::parse(event.json);auto captured=std::make_shared<WorkspaceMembershipSnapshot>();captured->workspace_id=value.at("workspace_id");captured->revision=value.at("revision");for(const auto& folder:value.at("folders"))captured->folders.push_back({folder.at("folder_id").get<std::string>(),folder.at("root").get<std::string>()});job->execution_workspace=std::move(captured);
                }
                if(!job->execution_workspace)throw DatabaseError("Paused worker lost its admitted workspace membership");
            }
            active.emplace(run.id,job);
            // Even an already-answered clean pause waits for an authenticated
            // duplicate answer or explicit resume; startup never replays it.
        }
        try{for(std::size_t i=0;i<(work_pool?0:count);++i)workers.emplace_back([this]{work();});expiry_worker=std::thread([this]{expire_waiting();});
            if(context_policy)context_worker=std::thread([this]{work_context();});}
        catch(...){close();throw;}
    }
    ~Impl(){close();}
    void require_available()const{
        if(!accepting||faulted||(children&&!children->healthy()))throw RunUnavailable("Agent executor is unavailable");
    }
    void verify_effects(const std::string& id){for(const auto& op:persistence.operations(id).get())
        if(op.state==OperationState::executing||op.state==OperationState::ready||op.state==OperationState::awaiting_approval||op.state==OperationState::uncertain)
            throw DatabaseError("Paused dynamic owner retains an unresolved effect");}
    void verify_pause(const Run& run,const DynamicPlanRecord& plan){
        const auto segment=persistence.dynamic_budget_segment(run.id).get();
        const auto binding=persistence.dynamic_owner_pause(run.id).get();
        const auto waiting=persistence.dynamic_plan(binding.plan_id).get();const auto decision=inspect_dynamic_plan(waiting);
        if(plan.root_run_id!=run.id||(plan.state!="active"&&plan.state!="waiting_human")||!plan.capabilities.catalogue_finalized||
           waiting.root_run_id!=run.id||waiting.state!="waiting_human"||binding.plan_call_id.empty()||
           segment.state!="closed"||!segment.closed_event_seq||decision.halted||!decision.claimed.empty())
            throw DatabaseError("Paused dynamic owner is not clean");
        const std::set<std::string> owners(binding.owner_runs.begin(),binding.owner_runs.end());
        for(const auto& child:persistence.owned_children(run.id).get()){
            if(owners.contains(child.run.id)){if(child.run.state!=RunState::paused)throw DatabaseError("Paused dynamic owner chain changed state");}
            else if(!terminal(child.run.state))throw DatabaseError("Paused dynamic owner has an unrelated live child");
            verify_effects(child.run.id);
        }
        verify_effects(run.id);
    }
    std::vector<std::shared_ptr<Job>> fault_locked(){
        faulted=true;accepting=false;context_shutdown=true;std::vector<std::shared_ptr<Job>> jobs;jobs.reserve(active.size());
        for(const auto& [id,job]:active){(void)id;
            // A queued wake still owns a closed pause. Fault stops its token,
            // but removes its scheduler entry before a stopped Runner could
            // accidentally retire that durable pause as user cancellation.
            if(job->phase==Phase::queued&&!job->user_cancel)try{
                const auto current=persistence.run(job->id).get();
                if(current.state==RunState::paused){const auto plan=persistence.dynamic_plan_for_root(job->id).get();
                    if(!plan)throw DatabaseError("Queued pause lost its plan");verify_pause(current,*plan);remove_ticket(job);job->phase=Phase::waiting;}
            }catch(...){}
            jobs.push_back(job);
        }changed.notify_all();context_changed.notify_all();return jobs;
    }
    void stop_jobs(const std::vector<std::shared_ptr<Job>>& jobs){for(const auto& job:jobs)job->stop.request_stop();
        if(context_shutdown.load())context_stop.request_stop();changed.notify_all();expiry_changed.notify_all();context_changed.notify_all();}
    void fail(){std::vector<std::shared_ptr<Job>> jobs;{std::lock_guard lock(mutex);jobs=fault_locked();}stop_jobs(jobs);if(children)children->fail();}
    std::unique_ptr<RootWorkExecutor::Ticket> stage_work(const std::shared_ptr<Job>& job){
        work_results.erase(std::remove_if(work_results.begin(),work_results.end(),[](const auto& value){return value.wait_for(std::chrono::seconds(0))==std::future_status::ready;}),work_results.end());
        auto work=work_pool->stage([this,job](std::stop_token stop){
            std::stop_callback stopped(stop,[job]{job->stop.request_stop();});
            {
                std::lock_guard lock(mutex);
                if(!accepting||!active.contains(job->id)||active.at(job->id)!=job||job->phase!=Phase::queued)return;
                pending.remove(job);job->phase=Phase::working;
            }
            execute_job(job,{});
        });
        work_results.push_back(work->result());job->work_committed=false;return work;
    }
    void publish_locked(){
        if(!work_pool)return;
        for(const auto& job:pending)if(job->phase==Phase::queued&&job->work&&!job->work_committed){
            // A committed handle is detached immediately; result ownership is
            // retained in work_results until service close drains it.
            job->work->commit();job->work->detach();job->work_committed=true;
        }
    }
    auto ticket(const std::shared_ptr<Job>& job){return std::find(pending.begin(),pending.end(),job);}
    bool reserve_wake(const std::shared_ptr<Job>& job){
        if(ticket(job)!=pending.end())return false;if(pending.size()>=limit)throw RunBusy("Agent wake queue is full");
        if(work_pool){auto work=stage_work(job);pending.push_back(job);job->work=std::move(work);}
        else{auto dispatch=root_admission->queue_execution();pending.push_back(job);job->dispatch=std::move(dispatch);}return true;
    }
    void remove_ticket(const std::shared_ptr<Job>& job){const auto found=ticket(job);if(found!=pending.end())pending.erase(found);job->dispatch.reset();job->work.reset();}
    std::size_t waiting_count()const{std::size_t count=0;for(const auto& [id,job]:active){(void)id;if(job->phase==Phase::waiting)++count;}return count;}
    void require_admission()const{
        require_available();if(active.size()>=owned_limit||pending.size()+waiting_count()>=limit)throw RunBusy("Agent ownership queue is full");
    }
    void reserve_root(const std::shared_ptr<Job>& job){job->admission=root_admission->try_reserve();if(!job->admission)throw RunBusy("Combined agent and graph root capacity is full");}
    void retire_waiting(const std::shared_ptr<Job>& job,RunState state,const std::string& reason){
        persistence.retire_dynamic_owner(job->id,state,reason).get();remove_ticket(job);active.erase(job->id);
    }
    void expire_waiting(){
        try{for(;;){
            std::unique_lock lock(mutex);expiry_changed.wait_for(lock,std::chrono::milliseconds(100),[&]{return !accepting;});if(!accepting)return;
            for(auto item=active.begin();item!=active.end();){const auto job=item->second;++item;if(job->phase!=Phase::waiting)continue;
                const auto plan=persistence.dynamic_plan_for_root(job->id).get();if(!plan)throw DatabaseError("Waiting owner lost its plan");
                bool expired=false;for(const auto& request:persistence.dynamic_human_requests(plan->id).get()){
                    if(request.state=="expired"){expired=true;break;}
                    if(request.state=="waiting"&&request.expires_unix_ms<=now_ms()){
                        if(persistence.expire_dynamic_human(plan->id,request.id).get().state=="expired"){expired=true;break;}
                    }
                }
                // Closed-segment retirement consumes no provider attempt and
                // never starts the held parent continuation.
                if(expired)retire_waiting(job,RunState::failed,R"({"reason":"human_input_expired"})");
            }
        }}catch(...){fail();}
    }
    void execute_job(const std::shared_ptr<Job>& job,std::unique_ptr<RootAdmissionPool::DispatchTicket> dispatch){
            if(children&&!children->healthy())fail();
            try{
                // Waiting never holds the service mutex. Cancelled roots still
                // enter the runner with their stopped token for durable retirement.
                if(!work_pool&&!dispatch)throw DatabaseError("Agent root lost its shared dispatch ticket");
                auto execution=work_pool?std::unique_ptr<RootAdmissionPool::Execution>{}:root_admission->acquire_execution(*dispatch,job->stop.get_token());
                validate_execution(job);
                if(job->inbox_dispatch){
                    persistence.begin_inbox_dispatch(job->id).get();
                    job->inbox_dispatch=false;
                }
                const auto observed=uses_executor(job)?root_executor->execute(execution_request(job),job->stop.get_token()):runner.execute(job->id,job->stop.get_token(),job->model,{},job->agent_instructions,job->agent_tools,false,job->agent_permissions);
                if(uses_executor(job)){const auto actual=persistence.run(job->id).get();
                    if(observed.id!=actual.id||observed.session_id!=actual.session_id||(terminal(observed.state)&&observed.state!=actual.state))throw DatabaseError("Agent root executor returned without matching durable facts");}
                std::unique_lock lock(mutex);
                if(terminal(observed.state)){remove_ticket(job);active.erase(job->id);changed.notify_all();return;}
                if(observed.state!=RunState::paused)throw DatabaseError("Agent worker returned without actual retirement or a human pause");
                // Re-read under the input owner lock: a final answer may have
                // committed between the runner pause and worker retirement.
                const auto current=persistence.run(job->id).get();
                if(terminal(current.state)){remove_ticket(job);active.erase(job->id);changed.notify_all();return;}
                const auto plan=persistence.dynamic_plan_for_root(job->id).get();if(!plan||current.state!=RunState::paused)throw DatabaseError("Dynamic pause ownership changed unexpectedly");
                verify_pause(current,*plan);
                if(job->user_cancel)retire_waiting(job,RunState::cancelled,R"({"reason":"cancelled_during_human_wait"})");
                // Shutdown can observe Running just before Runner atomically
                // closes a pause. Preserve that now-clean owner even if the
                // shutdown stop request arrived after its commit. Explicit
                // controller cancellation has a separate owner-lock flag.
                else if(!accepting||job->stop.stop_requested()){remove_ticket(job);job->phase=Phase::waiting;}
                else if(runnable(*plan)){reserve_wake(job);job->phase=Phase::queued;publish_locked();changed.notify_one();}
                else{remove_ticket(job);job->phase=Phase::waiting;changed.notify_all();}
            }catch(const DynamicPlanUnavailable&){
                // Metadata may drift after an answer commits but before this
                // physical wake. A still-closed pause has not dispatched: keep
                // its owner inspectable/cancellable rather than faulting peers.
                bool retained=false;
                try{const auto current=persistence.run(job->id).get();const auto plan=persistence.dynamic_plan_for_root(job->id).get();
                    if(current.state==RunState::paused&&plan){std::lock_guard lock(mutex);verify_pause(current,*plan);
                        if(job->user_cancel)retire_waiting(job,RunState::cancelled,R"({"reason":"cancelled_during_human_wait"})");
                        else{remove_ticket(job);job->phase=Phase::waiting;changed.notify_all();}retained=true;}}
                catch(...){}
                if(!retained){{std::lock_guard lock(mutex);job->phase=Phase::faulted;remove_ticket(job);}fail();}
            }catch(const Conflict&){
                // A lost claim never authorizes modifying another owner's run.
                // A live local owner remains quarantined rather than erased.
                try{const auto current=persistence.run(job->id).get();if(terminal(current.state)){std::lock_guard lock(mutex);remove_ticket(job);active.erase(job->id);return;}}catch(...){}
                {std::lock_guard lock(mutex);job->phase=Phase::faulted;remove_ticket(job);}fail();
            }catch(...){
                {std::lock_guard lock(mutex);job->phase=Phase::faulted;remove_ticket(job);}fail();
                // Actual children are drained by Runner/executor. Keep an
                // unrecorded or uncertain ledger for recovery; invent no result.
            }
    }
    void work(){
        for(;;){std::shared_ptr<Job> job;std::unique_ptr<RootAdmissionPool::DispatchTicket> dispatch;
            {
                std::unique_lock lock(mutex);
                changed.wait(lock,[&]{return !accepting||std::any_of(pending.begin(),pending.end(),[](const auto& value){return value->phase==Phase::queued;});});
                const auto next=std::find_if(pending.begin(),pending.end(),[](const auto& value){return value->phase==Phase::queued;});
                if(next==pending.end())return;job=*next;pending.erase(next);dispatch=std::move(job->dispatch);job->phase=Phase::working;
            }
            execute_job(job,std::move(dispatch));
        }
    }
    bool session_busy(const std::string& session){
        for(const auto& run:persistence.runs(session).get())if(run.parent_id.empty()&&!terminal(run.state))return true;
        return false;
    }
    void remove_context_ticket(const std::shared_ptr<ContextJob>& job){
        context_pending.remove(job);context_jobs.erase(job->request_id);
    }
    void defer_context_ticket(const std::shared_ptr<ContextJob>& job){
        // Keep the preallocated list node and exact authenticated binding. A
        // newly admitted root can use another model and cannot consume it.
        job->phase=Phase::waiting;
        const auto item=std::find(context_pending.begin(),context_pending.end(),job);
        if(item==context_pending.end())throw DatabaseError("Context owner lost its scheduler ticket");
        context_pending.splice(context_pending.end(),context_pending,item);
    }
    void work_context(){
        for(;;){std::shared_ptr<ContextJob> job;
            {std::unique_lock lock(mutex);
                // Waiting tickets also cover graph/racing owners whose actual
                // retirement occurs outside this service's ordinary workers.
                // Poll their durable state at a bounded cadence; reopening a
                // backend does not automatically adopt/replay old requests.
                context_changed.wait_for(lock,std::chrono::milliseconds(200),[&]{return !accepting||
                    std::any_of(context_pending.begin(),context_pending.end(),[](const auto& value){return value->phase==Phase::queued;});});
                if(!accepting)return;
                auto next=std::find_if(context_pending.begin(),context_pending.end(),[](const auto& value){return value->phase==Phase::queued;});
                if(next==context_pending.end())next=std::find_if(context_pending.begin(),context_pending.end(),[](const auto& value){return value->phase==Phase::waiting;});
                if(next==context_pending.end())continue;job=*next;job->phase=Phase::working;
            }
            std::optional<IdleContextOwnerRecord> lease;
            const auto started=std::chrono::steady_clock::now();
            try{
                const auto request=persistence.context_manual_request(job->request_id,job->binding).get();
                if(request.state!="pending"){
                    // The actual ordinary owner may already have consumed or
                    // retired this request. Never issue an idle second attempt.
                    std::lock_guard lock(mutex);remove_context_ticket(job);continue;
                }
                if(session_busy(job->session)){
                    std::lock_guard lock(mutex);defer_context_ticket(job);continue;
                }
                if(context_stop.stop_requested())throw TransportCancelled("Idle context cancelled before claim");
                IdleContextOwnerSpec spec{job->owner_id,job->request_id,{ContextScopeKind::session,job->session},
                    job->binding,job->head_revision,context_policy->max_maintenance_calls,context_policy->maintenance_deadline_ms};
                lease=persistence.claim_idle_context_owner(spec).get();
                if(lease->state!="active")throw ContextUnavailable("Idle request has already been retired");
                const auto deadline=started+std::chrono::milliseconds(spec.wall_limit_ms);
                if(context_binding(job->session,job->model)!=job->binding)throw ContextBindingChanged("Selected agent changed before idle context ownership");
                runner.compact_idle_context(*lease,deadline,job->model,context_stop.get_token(),job->agent?job->agent->instructions:std::string{},job->agent?job->agent->tools:std::optional<std::vector<std::string>>{},job->agent?job->agent->permissions:std::vector<AgentPermissionRule>{});
                std::lock_guard lock(mutex);remove_context_ticket(job);
            }catch(const ContextOutcomeUnrecorded&){
                {std::lock_guard lock(mutex);job->phase=Phase::faulted;}fail();
            }catch(...){
                const auto failure=std::current_exception();
                try{
                    if(lease){
                        const auto actual=persistence.idle_context_owner(lease->spec.id).get();
                        if(actual.state=="active")persistence.retire_idle_context_owner(actual.spec.id,context_failure(failure),
                            std::chrono::ceil<std::chrono::milliseconds>(std::chrono::steady_clock::now()-started).count()).get();
                    }else{
                        const auto request=persistence.context_manual_request(job->request_id,job->binding).get();
                        if(request.state=="pending"&&!request.owner_id){
                            // A root can win the transaction between the idle
                            // observation and lease claim. Retain the ticket
                            // rather than losing the exact model-A request.
                            if(session_busy(job->session)){
                                std::lock_guard lock(mutex);defer_context_ticket(job);continue;
                            }
                            persistence.retire_context_request(job->request_id,job->binding,context_failure(failure)).get();
                        }else if(request.state=="pending"){
                            throw ContextOutcomeUnrecorded("Pending context request has an unobserved owner");
                        }
                    }
                    std::lock_guard lock(mutex);remove_context_ticket(job);
                }catch(...){
                    {std::lock_guard lock(mutex);job->phase=Phase::faulted;}fail();
                }
            }
        }
    }
    void close(){
        std::lock_guard serial(close_mutex);std::vector<std::shared_ptr<Job>> stopping,queued;
        {
            std::lock_guard lock(mutex);accepting=false;context_shutdown=true;
            for(const auto& [id,job]:active){(void)id;
                if(job->phase==Phase::working){
                    // Runner can already have committed a clean pause while
                    // its return/worker retirement still awaits this mutex.
                    // Shutdown retains that actual closed owner, not merely
                    // jobs whose in-memory phase has caught up to waiting.
                    try{const auto current=persistence.run(job->id).get();
                        if(current.state==RunState::paused){const auto plan=persistence.dynamic_plan_for_root(job->id).get();
                            if(!plan)throw DatabaseError("Paused shutdown owner lost its plan");verify_pause(current,*plan);}
                        else stopping.push_back(job);
                    }catch(...){faulted=true;stopping.push_back(job);}
                }
                else if(job->phase==Phase::queued){
                    if(work_pool)queued.push_back(job);
                    try{const auto current=persistence.run(job->id).get();
                        if(current.state==RunState::paused){remove_ticket(job);job->phase=Phase::waiting;}
                        else stopping.push_back(job);
                    }catch(...){faulted=true;stopping.push_back(job);}
                }
            }
        }
        if(work_pool){std::lock_guard lock(mutex);for(const auto& job:queued)if(active.contains(job->id)){
            try{const auto current=persistence.run(job->id).get();if(current.state==RunState::queued)persistence.transition(job->id,RunState::queued,RunState::cancelled,R"({"reason":"agent_service_shutdown_before_dispatch"})").get();remove_ticket(job);active.erase(job->id);}catch(...){faulted=true;}
        }}
        stop_jobs(stopping);changed.notify_all();
        for(auto& worker:workers)if(worker.joinable())worker.join();if(expiry_worker.joinable())expiry_worker.join();
        if(context_worker.joinable())context_worker.join();
        for(const auto& result:work_results)result.wait();
        // Undispatched idle tickets have no model/effect to replay on shutdown.
        // A request already claimed by an actual root keeps that owner's ledger.
        {std::lock_guard lock(mutex);
            for(const auto& job:context_pending)try{
                if(job->phase==Phase::faulted)continue;
                const auto request=persistence.context_manual_request(job->request_id,job->binding).get();
                if(request.state=="pending"&&!request.owner_id)persistence.retire_context_request(job->request_id,job->binding,ContextFailureCode::cancelled).get();
                context_jobs.erase(job->request_id);
            }catch(...){faulted=true;}
            context_pending.clear();
        }
        // Roots drain all actual/staged batches first. Both execution paths
        // share this pool's four workers and 64 pending reservations.
        if(children)children->close();
    }
};
AgentService::AgentService(PersistenceService& store,AgentSettings settings,std::size_t workers,std::size_t capacity,
    std::shared_ptr<RootAdmissionPool> root_admission,std::shared_ptr<AgentRootExecutor> root_executor)
    :impl_(std::make_unique<Impl>(store,std::move(settings),workers,capacity,std::move(root_admission),std::move(root_executor))){}
AgentService::~AgentService()=default;
Run AgentService::submit(std::string id,std::string session,std::string prompt){return submit_model(std::move(id),std::move(session),std::move(prompt),{});}
std::vector<std::string> AgentService::models()const{return impl_->runner.models();}
WorkspaceMembershipSnapshot AgentService::workspace_membership_snapshot()const{return impl_->runner.workspace_membership_snapshot();}
std::vector<AgentDefinitionMetadata> AgentService::agent_definitions()const{
    std::lock_guard lock(impl_->mutex);impl_->require_available();std::vector<AgentDefinitionMetadata> result;
    for(const auto& item:AgentDefinitionStore(impl_->persistence).load().entries)result.push_back({item.id,item.revision,item.model_id,item.name,item.description,item.mode,item.hidden,item.is_default,item.permissions,item.placement});return result;
}
AgentDefinition AgentService::agent_definition(const std::string& id)const{
    std::lock_guard lock(impl_->mutex);impl_->require_available();const auto catalog=AgentDefinitionStore(impl_->persistence).load();
    const auto found=std::find_if(catalog.entries.begin(),catalog.entries.end(),[&](const auto& item){return item.id==id;});
    if(found==catalog.entries.end())throw NotFound("Named agent definition not found");return *found;
}
SessionAgentState AgentService::session_agent(const std::string& session)const{
    std::lock_guard lock(impl_->mutex);impl_->require_available();auto state=impl_->persistence.session_agent(session).get();
    if(!state.selected){const auto catalog=AgentDefinitionStore(impl_->persistence).load();const auto configured=std::find_if(catalog.entries.begin(),catalog.entries.end(),[](const auto& value){return value.is_default;});if(configured!=catalog.entries.end())state.selected=*configured;}
    return state;
}
SessionAgentState AgentService::select_session_agent(const std::string& session,std::optional<AgentDefinitionMetadata> selected,std::int64_t expected){
    std::lock_guard lock(impl_->mutex);impl_->require_available();std::optional<AgentDefinition> pinned;
    if(selected){if(selected->id.empty()||selected->revision<1)throw std::invalid_argument("Invalid named agent selection");const auto catalog=AgentDefinitionStore(impl_->persistence).load();const auto found=std::find_if(catalog.entries.begin(),catalog.entries.end(),[&](const auto& item){return item.id==selected->id;});
        if(found==catalog.entries.end()||found->revision!=selected->revision||found->model_id!=selected->model_id)throw Conflict("Named agent definition changed; refresh before selecting it");
        if(found->mode=="subagent")throw std::invalid_argument("Subagent definitions cannot be selected as the conversation's primary agent");pinned=*found;}
    return impl_->persistence.replace_session_agent(session,std::move(pinned),expected).get();
}
bool AgentService::supports_delegation()const{std::lock_guard lock(impl_->mutex);return impl_->accepting&&!impl_->faulted&&impl_->delegation&&impl_->children->healthy();}
bool AgentService::supports_dynamic_planning()const{std::lock_guard lock(impl_->mutex);return impl_->accepting&&!impl_->faulted&&impl_->planning_enabled&&impl_->children->healthy();}
bool AgentService::supports_context()const{std::lock_guard lock(impl_->mutex);return impl_->accepting&&!impl_->faulted&&impl_->runner.supports_context();}
ContextControlSnapshot AgentService::context_status(const std::string& session,const std::string& model)const{
    std::lock_guard lock(impl_->mutex);impl_->require_available();const auto agent=impl_->context_agent(session);return impl_->runner.context_status(session,model,agent?agent->instructions:std::string{},agent?agent->tools:std::optional<std::vector<std::string>>{},agent?agent->permissions:std::vector<AgentPermissionRule>{});
}
ContextManualStatus AgentService::context_request(const std::string& session,const std::string& request,const std::string& model)const{
    std::lock_guard lock(impl_->mutex);impl_->require_available();impl_->persistence.session(session).get();
    const auto recorded=impl_->persistence.context_manual_request(request,impl_->context_binding(session,model),ContextScope{ContextScopeKind::session,session}).get();
    if(recorded.scope!=ContextScope{ContextScopeKind::session,session})throw NotFound("Context request belongs to another scope");
    return {recorded.id,recorded.state};
}
ContextManualStatus AgentService::request_context(const std::string& session,const std::string& request_id,const std::string& actor,std::int64_t revision,const std::string& model){
    controller(actor);std::unique_lock lock(impl_->mutex);impl_->require_available();
    if(!impl_->context_policy)throw RunUnavailable("This provider has no registered context strategy");
    impl_->persistence.session(session).get();auto selected=model;bool busy=false;
    for(const auto& run:impl_->persistence.runs(session).get())if(run.parent_id.empty()&&!terminal(run.state)){
        if(run.graph_root)throw Conflict("Select an ordinary conversation for manual session compaction");
        const auto owned=impl_->active.find(run.id);if(owned==impl_->active.end())throw RunUnavailable("Context root is not owned by this service");
        const auto actual_model=owned->second->model.empty()?impl_->runner.models().front():owned->second->model;
        if(!selected.empty()&&selected!=actual_model)throw ContextBindingChanged("Manual context model differs from its active owner");
        selected=actual_model;busy=true;
    }
    const auto binding=impl_->context_binding(session,selected);
    std::shared_ptr<Impl::ContextJob> job;
    if(!impl_->context_jobs.contains(request_id)){
        if(impl_->context_jobs.size()>=impl_->limit)throw RunBusy("Idle context ownership capacity is full");
        job=std::make_shared<Impl::ContextJob>();job->request_id=request_id;job->session=session;job->model=selected;
        job->owner_id=context_owner_id();job->agent=impl_->context_agent(session);job->binding=binding;job->head_revision=revision;
        job->phase=busy?Impl::Phase::waiting:Impl::Phase::queued;
        impl_->context_jobs.emplace(request_id,job);
        try{impl_->context_pending.push_back(job);}catch(...){impl_->context_jobs.erase(request_id);throw;}
    }
    ContextManualRequest admitted;
    try{admitted=impl_->persistence.request_context_compaction({request_id,actor,{ContextScopeKind::session,session},binding,revision}).get();}
    catch(...){if(job){impl_->context_pending.remove(job);impl_->context_jobs.erase(request_id);}throw;}
    if(job&&admitted.state!="pending"){impl_->context_pending.remove(job);impl_->context_jobs.erase(request_id);}
    const auto result=ContextManualStatus{admitted.id,admitted.state};lock.unlock();impl_->context_changed.notify_one();return result;
}
Run AgentService::submit_model(std::string id,std::string session,std::string prompt,std::string model){
    return submit_with_attachments(std::move(id),std::move(session),std::move(prompt),std::move(model),{});
}
Run AgentService::submit_with_attachments(std::string id,std::string session,std::string prompt,std::string model,std::vector<PromptFileAttachment> files,std::optional<WorkspaceAdmission> workspace,std::optional<ProviderProfileAdmission> provider_profile){
    if(provider_profile)throw RunUnavailable("Provider authority must be checked by the execution platform");
    auto job=std::make_shared<Impl::Job>();job->id=id;
    std::unique_lock lock(impl_->mutex);impl_->require_admission();impl_->reserve_root(job);
    std::optional<AgentDefinition> profile=impl_->profile_for_new_run(session);
    if(profile){job->agent_instructions=profile->instructions;job->agent_tools=profile->tools;job->agent_permissions=profile->permissions;job->placement=profile->placement;if(model.empty()&&!profile->model_id.empty())model=profile->model_id;}
    if(!model.empty()&&!impl_->runner.provider_bound_model_overrides()){const auto configured=impl_->runner.models();if(std::find(configured.begin(),configured.end(),model)==configured.end())throw std::invalid_argument("Model is not configured on this backend");}
    job->model=std::move(model);impl_->capture_execution(job);
    if(workspace && workspace->revision>0 && job->execution_workspace && job->execution_workspace->revision!=workspace->revision)
        throw Conflict("Workspace membership changed before agent admission");
    if(!impl_->active.emplace(id,job).second)throw Conflict("Run already exists");
    try{impl_->reserve_wake(job);}catch(...){impl_->active.erase(id);throw;}
    Run result;try{result=impl_->runner.start(id,std::move(session),std::move(prompt),job->model,profile,{},std::move(files),workspace?workspace->revision:0);}
    catch(...){impl_->remove_ticket(job);impl_->active.erase(id);throw;}
    impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return result;
}
Run AgentService::submit_queued(std::string id,std::string session,std::string prompt,std::string model,std::string inbox_id,std::optional<WorkspaceAdmission> workspace,std::optional<ProviderProfileAdmission> profile,std::vector<PromptFileAttachment> files){
    if(inbox_id.empty())throw std::invalid_argument("Queued session input identity is required");if(profile)throw RunUnavailable("Provider authority must be checked by the execution platform");if(!files.empty()&&(!workspace||workspace->revision<1))throw ToolAccessDenied("Queued attachments require workspace membership admission");
    auto job=std::make_shared<Impl::Job>();job->id=id;std::unique_lock lock(impl_->mutex);impl_->require_admission();impl_->reserve_root(job);
    std::optional<AgentDefinition> agent=impl_->profile_for_new_run(session);
    if(agent){job->agent_instructions=agent->instructions;job->agent_tools=agent->tools;job->agent_permissions=agent->permissions;job->placement=agent->placement;if(model.empty()&&!agent->model_id.empty())model=agent->model_id;}
    if(!model.empty()&&!impl_->runner.provider_bound_model_overrides()){const auto configured=impl_->runner.models();if(std::find(configured.begin(),configured.end(),model)==configured.end())throw std::invalid_argument("Model is not configured on this backend");}
    job->model=std::move(model);impl_->capture_execution(job);if(!impl_->active.emplace(id,job).second)throw Conflict("Run already exists");
    try{impl_->reserve_wake(job);}catch(...){impl_->active.erase(id);throw;}
    job->inbox_dispatch=true;
    Run result;try{result=impl_->runner.start(id,std::move(session),std::move(prompt),job->model,agent,inbox_id,std::move(files),workspace?workspace->revision:0);}
    catch(...){impl_->remove_ticket(job);impl_->active.erase(id);throw;}
    impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return result;
}
Run AgentService::submit_message(std::string id,std::string context,std::string message,std::string content,std::string identity){
    if(content.empty()||content.size()>65536||content.find('\0')!=std::string::npos)throw std::invalid_argument("Invalid incoming message content");
    std::unique_lock lock(impl_->mutex);if(const auto replay=impl_->persistence.incoming_message(message,context,identity,content).get())return *replay;
    impl_->require_admission();auto job=std::make_shared<Impl::Job>();job->id=id;impl_->reserve_root(job);impl_->capture_execution(job);if(!impl_->active.emplace(id,job).second)throw Conflict("Run already exists");
    try{impl_->reserve_wake(job);}catch(...){impl_->active.erase(id);throw;}
    auto prompt=Json{{"content",content},{"a2a_message_id",message}};if(!impl_->provider_context.empty())prompt["provider_context"]=Json::parse(impl_->provider_context);
    Run result;try{result=impl_->persistence.start_incoming_message(id,context,message,prompt.dump(),identity,impl_->runner.execution_budget(),impl_->runner.execution_capabilities()).get();}
    catch(...){impl_->remove_ticket(job);impl_->active.erase(id);throw;}
    if(result.id!=id){impl_->remove_ticket(job);impl_->active.erase(id);return result;}
    impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return result;
}
Run AgentService::continue_a2a_task(std::string task,std::string message,std::string context,std::string identity,std::string content,std::string payload,std::string input,std::string human_request_id){
    std::unique_lock lock(impl_->mutex);if(const auto replay=impl_->persistence.a2a_continuation(message,task,context,identity,content,payload).get())return *replay;impl_->require_available();
    const auto owned=impl_->active.find(task);if(owned==impl_->active.end())throw NotFound("A2A task is not owned by this agent service");const auto job=owned->second;if(job->phase==Impl::Phase::faulted||job->user_cancel||job->stop.stop_requested())throw Conflict("A2A task cancellation or recovery is pending");if(job->phase==Impl::Phase::working){impl_->changed.wait(lock,[&]{return job->phase!=Impl::Phase::working||!impl_->active.contains(task)||!impl_->accepting||impl_->faulted;});if(!impl_->active.contains(task)||!impl_->accepting||impl_->faulted)throw RunUnavailable("A2A owner stopped while its pause was settling");if(job->phase!=Impl::Phase::waiting)throw Conflict("A2A owner did not settle into a human-wait pause");}if(job->phase!=Impl::Phase::waiting)throw Conflict("A2A task is not waiting for agent input");const auto current=impl_->persistence.run(task).get();if(current.state!=RunState::paused)throw Conflict("A2A task is not waiting for agent input");if(!context.empty()&&current.session_id!=context)throw Conflict("A2A context does not match its task");
    impl_->validate_dynamic_owner(job);
    const auto plan=impl_->persistence.dynamic_plan_for_root(task).get();if(!plan)throw Conflict("A2A task has no dynamic human-input plan");impl_->verify_pause(current,*plan);
    const auto binding=impl_->persistence.dynamic_owner_pause(task).get();std::vector<std::pair<DynamicPlanRecord,DynamicHumanRequest>> waiting;for(const auto& entry:binding.waits){const auto plan=impl_->persistence.dynamic_plan(entry.plan_id).get();for(const auto& request:impl_->persistence.dynamic_human_requests(plan.id).get())if(request.state=="waiting")waiting.emplace_back(plan,request);}if(waiting.empty())throw Conflict("A2A continuation has no pending human question");if(human_request_id.empty()&&waiting.size()!=1)throw Conflict("A2A continuation must identify a human question when multiple questions are pending");const auto selected=human_request_id.empty()?waiting.begin():std::find_if(waiting.begin(),waiting.end(),[&](const auto& entry){return entry.second.id==human_request_id;});if(selected==waiting.end())throw Conflict("A2A human request is not pending on this task");const auto waiting_plan=selected->first;const auto waiting_request=selected->second;
    const bool reserved=impl_->reserve_wake(job);DynamicHumanInputSpec answer;answer.plan_id=waiting_plan.id;answer.request_id=waiting_request.id;answer.input_json=std::move(input);answer.authenticated_actor="a2a-owner";answer.backend_identity=waiting_plan.capabilities.backend_identity;answer.expected_revision=waiting_plan.revision;answer.expected_state_sequence=waiting_plan.state_sequence;
    try{impl_->persistence.continue_a2a_message(std::move(answer),task,message,current.session_id,identity,content,payload).get();}catch(...){if(reserved)impl_->remove_ticket(job);throw;}
    try{const auto updated=impl_->persistence.dynamic_plan(waiting_plan.id).get();if(job->phase==Impl::Phase::waiting){if(runnable(updated))job->phase=Impl::Phase::queued;else impl_->remove_ticket(job);}const auto result=impl_->persistence.run(task).get();impl_->publish_locked();lock.unlock();impl_->changed.notify_all();return result;}
    catch(...){const auto stopping=impl_->fault_locked();lock.unlock();impl_->stop_jobs(stopping);if(impl_->children)impl_->children->fail();throw DynamicOutcomeUnrecorded("Committed A2A answer could not be observed by its native owner");}
}
Run AgentService::plan_input(const std::string& root,const std::string& request,std::string input,const std::string& actor,std::int64_t revision,std::int64_t sequence){
    controller(actor);std::unique_lock lock(impl_->mutex);impl_->require_available();
    const auto owned=impl_->active.find(root);if(owned==impl_->active.end())throw NotFound("Dynamic root is not owned by this service");const auto job=owned->second;
    if(job->phase==Impl::Phase::faulted||job->user_cancel||job->stop.stop_requested())throw Conflict("Dynamic cancellation or recovery is pending");
    // A nested pause is committed by the descendant runner before the root
    // worker has necessarily unwound and marked its service job as waiting.
    // Let that physical owner finish its pause boundary before mutating the
    // human node; otherwise the worker can observe an answered request while
    // validating the still-closed pause and discard the reserved wake.
    if(job->phase==Impl::Phase::working){
        impl_->changed.wait(lock,[&]{return job->phase!=Impl::Phase::working||!impl_->active.contains(root)||!impl_->accepting||impl_->faulted;});
        if(!impl_->active.contains(root)||!impl_->accepting||impl_->faulted)throw RunUnavailable("Dynamic owner stopped while its pause was settling");
        if(job->phase!=Impl::Phase::waiting)throw Conflict("Dynamic owner did not settle into a human-wait pause");
    }
    impl_->validate_dynamic_owner(job);const auto plan=impl_->persistence.dynamic_plan_for_root(root).get();if(!plan)throw NotFound("Owned root has no dynamic plan");
    const auto binding=impl_->persistence.dynamic_owner_pause(root).get();std::optional<DynamicPlanRecord> waiting;for(const auto& entry:binding.waits){const auto candidate=impl_->persistence.dynamic_plan(entry.plan_id).get();const auto requests=impl_->persistence.dynamic_human_requests(candidate.id).get();if(std::any_of(requests.begin(),requests.end(),[&](const auto& value){return value.id==request;})){waiting=candidate;break;}}if(!waiting)throw NotFound("Human request does not belong to this paused dynamic wait set");impl_->verify_pause(impl_->persistence.run(root).get(),*plan);
    const bool reserved=impl_->reserve_wake(job);
    DynamicHumanInputSpec spec;spec.plan_id=waiting->id;spec.request_id=request;spec.input_json=std::move(input);spec.authenticated_actor=actor;
    spec.backend_identity=waiting->capabilities.backend_identity;spec.expected_revision=revision;spec.expected_state_sequence=sequence;
    try{impl_->persistence.input_dynamic_human(std::move(spec)).get();}catch(...){if(reserved)impl_->remove_ticket(job);throw;}
    try{const auto current=impl_->persistence.dynamic_plan(waiting->id).get();
        if(job->phase==Impl::Phase::waiting){if(runnable(current))job->phase=Impl::Phase::queued;else impl_->remove_ticket(job);}
        // A working owner keeps its preallocated wake until pause re-read. A
        // queued owner already has exactly one scheduler entry.
        const auto result=impl_->persistence.run(root).get();impl_->publish_locked();lock.unlock();impl_->changed.notify_all();return result;
    }catch(...){
        // Input already committed. An unavailable scheduling observation cannot
        // be reported as a rejected answer or authorize an unobserved wake.
        const auto stopping=impl_->fault_locked();lock.unlock();impl_->stop_jobs(stopping);if(impl_->children)impl_->children->fail();
        throw DynamicOutcomeUnrecorded("Committed human answer could not be observed by its native owner");
    }
}
Run AgentService::resume_plan(const std::string& root,const std::string& actor,std::int64_t revision,std::int64_t sequence){
    controller(actor);std::unique_lock lock(impl_->mutex);impl_->require_available();
    const auto owned=impl_->active.find(root);if(owned==impl_->active.end())throw NotFound("Dynamic root is not owned by this service");const auto job=owned->second;
    if(job->phase!=Impl::Phase::waiting||job->user_cancel||job->stop.stop_requested())throw Conflict("Dynamic owner is not waiting for resume");
    impl_->validate_dynamic_owner(job);const auto current=impl_->persistence.run(root).get();const auto plan=impl_->persistence.dynamic_plan_for_root(root).get();
    if(!plan||current.state!=RunState::paused)throw Conflict("Dynamic owner is not durably paused");
    if(plan->revision!=revision||plan->state_sequence!=sequence)throw DynamicPlanChanged("Dynamic plan observation changed");
    impl_->verify_pause(current,*plan);const auto binding=impl_->persistence.dynamic_owner_pause(root).get();const bool can_resume=std::any_of(binding.waits.begin(),binding.waits.end(),[&](const auto& entry){return runnable(impl_->persistence.dynamic_plan(entry.plan_id).get());});
    if(!can_resume)throw Conflict("Dynamic owner has no ready frontier or report");
    impl_->reserve_wake(job);job->phase=Impl::Phase::queued;impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return current;
}
void AgentService::cancel(const std::string& id){
    std::shared_ptr<Impl::Job> job;
    {
        std::lock_guard lock(impl_->mutex);if(impl_->faulted)throw RunUnavailable("Agent executor is unavailable");const auto found=impl_->active.find(id);
        if(found==impl_->active.end()){impl_->persistence.run(id).get();throw Conflict("Run is no longer owned by this executor");}job=found->second;
        if(job->phase==Impl::Phase::working)job->user_cancel=true;
        else{const auto current=impl_->persistence.run(id).get();
            if(current.state==RunState::paused)impl_->retire_waiting(job,RunState::cancelled,R"({"reason":"cancelled_during_human_wait"})");
            else{impl_->persistence.transition(id,RunState::queued,RunState::cancelled,R"({"reason":"cancelled_before_start"})").get();impl_->remove_ticket(job);impl_->active.erase(found);}
        }
    }
    // Synchronous stop callbacks may inspect this service.
    job->stop.request_stop();impl_->changed.notify_all();
}
bool AgentService::healthy()const{std::lock_guard lock(impl_->mutex);return impl_->accepting&&!impl_->faulted&&(!impl_->children||impl_->children->healthy());}
bool AgentService::idle()const{std::lock_guard lock(impl_->mutex);return impl_->accepting&&!impl_->faulted&&impl_->active.empty()&&impl_->context_jobs.empty();}
void AgentService::close(){impl_->close();}
}

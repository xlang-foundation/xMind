#include "agentflow/graph_service.hpp"
#include "agentflow/context_records.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <condition_variable>
#include <deque>
#include <map>
#include <mutex>
#include <set>
#include <thread>

namespace agentflow {
namespace {
using Json=nlohmann::json;
bool terminal(RunState state) {
    return state==RunState::completed || state==RunState::failed || state==RunState::cancelled;
}
std::size_t quoted_byte_cost(unsigned char byte) {
    if(byte=='"'||byte==92||byte==8||byte==9||byte==10||byte==12||byte==13)return 2;
    return byte<32?6:1;
}
std::string validation_excerpt(const Json& stream) {
    if(stream.value("encoding",std::string{})!="utf-8")return "[binary output]";
    const auto& data=stream.at("data").get_ref<const std::string&>();
    constexpr std::size_t limit=720;
    const auto cost=[](const std::string& bytes,std::size_t index){return quoted_byte_cost(static_cast<unsigned char>(bytes[index]));};
    const auto continuation=[](char byte){return (static_cast<unsigned char>(byte)&0xc0)==0x80;};
    std::size_t length=0,total=0;
    while(length<data.size()&&total+cost(data,length)<=limit)total+=cost(data,length++);
    if(length==data.size())return data;
    constexpr std::string_view omitted=" [...] ";
    const auto half=(limit-omitted.size())/2;
    std::size_t head=0,tail=data.size();
    for(total=0;head<data.size()&&total+cost(data,head)<=half;)total+=cost(data,head++);
    for(total=0;tail>head&&total+cost(data,tail-1)<=half;)total+=cost(data,--tail);
    while(head>0&&continuation(data[head]))--head;
    while(tail<data.size()&&continuation(data[tail]))++tail;
    return data.substr(0,head)+std::string(omitted)+data.substr(tail);
}
void controller(const std::string& actor) {
    if(actor.empty() || actor.size()>128 || actor.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")!=std::string::npos)throw std::invalid_argument("Invalid graph controller identity");
}
}
struct GraphService::Impl {
    enum class Phase {queued,working,waiting,faulted};
    struct Job {std::string id,cancel_reason;Phase phase=Phase::queued;std::stop_source stop;bool cancelled=false;std::unique_ptr<RootAdmissionPool::Lease> admission;std::unique_ptr<RootAdmissionPool::DispatchTicket> dispatch;std::unique_ptr<RootWorkExecutor::Ticket> work;bool work_committed=false;};
    PersistenceService& store;
    std::shared_ptr<RootAdmissionPool> root_admission;
    std::shared_ptr<RootWorkExecutor> work_pool;
    std::vector<std::shared_future<void>> work_results;
    GraphRunner runner;
    GraphCatalog catalog;
    std::size_t capacity;
    mutable std::mutex mutex;
    std::mutex closing;
    std::condition_variable changed;
    std::map<std::string,std::shared_ptr<Job>> active;
    std::deque<std::shared_ptr<Job>> pending;
    Run start_direct(const std::string& id,const std::string& session,const char* graph,
        const GraphPlan& plan,const std::string& input,const std::optional<WorkspaceMembershipSnapshot>& membership) {
        auto job=std::make_shared<Job>();
        job->id=id;
        job->admission=root_admission->try_reserve();
        if(!job->admission)throw RunBusy("Combined agent and graph root capacity is full");
        const auto [owned,inserted]=active.emplace(id,job);
        if(!inserted)throw Conflict("Graph is already owned");
        try{enqueue(job);}catch(...){active.erase(owned);throw;}
        Run result;
        try{result=store.start_graph_run(id,session,graph,1,plan,input,{}, {},membership).get();}
        catch(...){drop_pending_back();active.erase(owned);throw;}
        publish_locked();
        changed.notify_one();
        return result;
    }
    std::vector<std::thread> workers;
    bool accepting=true,faulted=false;


    // Adoption is metadata-only: a paused tree contains no active leaf worker.
    bool validate_paused_tree(const GraphRootRecord& root,bool allow_ready=false){
        std::size_t count=0;bool waiting=false,ready=false;std::set<std::string> seen;
        const auto visit=[&](auto&& self,const GraphRootRecord& graph,std::size_t depth,bool closed)->void{
            if(depth>3||!seen.insert(graph.run.id).second||graph.run.session_id!=root.run.session_id)throw DatabaseError("Paused graph tree has invalid ownership");
            if(closed&&graph.run.state!=RunState::paused)throw DatabaseError("Paused graph tree has an executable invocation");
            const GraphPlan plan(graph.specification_json);const GraphCoordinator coordinator(plan,graph.checkpoint_json,GraphRestoreMode::live);const auto decision=coordinator.inspect();
            if(closed){const bool local_ready=decision.finished||!decision.ready.empty()||!decision.skippable.empty();if(decision.halted||(!allow_ready&&local_ready))throw DatabaseError("Paused graph tree has runnable or inconsistent work");ready=ready||local_ready;waiting=waiting||!decision.waiting_human.empty();}
            const auto children=store.children(graph.run.id).get();
            for(const auto& node:decision.running)if(closed){const auto definition=std::find_if(plan.nodes().begin(),plan.nodes().end(),[&](const auto& n){return n.id==node;});std::size_t matches=0;for(const auto& child:children)if(child.node_id==node&&child.graph_root&&child.state==RunState::paused)++matches;if(definition==plan.nodes().end()||definition->kind!=GraphNodeKind::graph||matches!=1)throw DatabaseError("Paused invocation claim has no closed child");}
            for(const auto& child:children){if(++count>256||child.parent_id!=graph.run.id||child.session_id!=root.run.session_id)throw DatabaseError("Paused graph child ownership exceeds its root");
                const auto definition=std::find_if(plan.nodes().begin(),plan.nodes().end(),[&](const auto& n){return n.id==child.node_id;});if(definition==plan.nodes().end()||(definition->kind==GraphNodeKind::graph)!=child.graph_root||store.child_admission(child.id).get().root_run_id!=root.run.id)throw DatabaseError("Paused graph child node or admitted role differs from its root");
                if(!terminal(child.state)&&(!closed||!child.graph_root||child.state!=RunState::paused||coordinator.state(child.node_id)!=GraphNodeState::running))throw DatabaseError("Paused graph has an active executable child");
                if(child.graph_root){const auto nested=store.graph_run(child.id).get();if(definition->kind!=GraphNodeKind::graph||nested.graph_id!=definition->graph->graph_id||nested.graph_revision!=definition->graph->revision||nested.specification_json!=definition->graph->specification_json||store.child_admission(child.id).get().root_run_id!=root.run.id)throw DatabaseError("Paused graph invocation differs from its immutable root binding");self(self,nested,depth+1,!terminal(child.state));}
            }
        };
        if(!root.run.parent_id.empty())throw DatabaseError("Paused adoption requires its ultimate graph root");visit(visit,root,0,true);if(!waiting&&!(allow_ready&&ready))throw DatabaseError("Paused graph tree has no human wait or ready continuation");return ready;
    }

    Impl(PersistenceService& persistence,AgentSettings settings,std::size_t count,
        std::size_t limit,std::size_t parallel,std::shared_ptr<RootAdmissionPool> budget)
        :store(persistence),root_admission(budget?std::move(budget):std::make_shared<RootAdmissionPool>(limit)),work_pool(root_admission->executor()),runner(store,std::move(settings),parallel),
         catalog(GraphCatalogStore(store).load()),capacity(limit) {
        if(count<1 || count>8 || limit<1 || limit>4096)
            throw std::invalid_argument("Invalid graph service capacity");
        // Repository recovery already quarantines interrupted executable roots.
        // Adopt only durable human pauses; never replay queued/running work.
        for(const auto& session:store.sessions().get())for(const auto& run:store.runs(session.id).get()) {
            if(!run.graph_root || run.state!=RunState::paused)continue;
            if(active.size()>=capacity)throw RunBusy("Paused graph ownership exceeds service capacity");
            const auto root=store.graph_run(run.id).get();
            if(root.goal_superseded){
                runner.retire(run.id,RunState::cancelled,R"({"reason":"goal_superseded"})");
                continue;
            }
            if(root.input_json.empty())throw RunUnavailable("Paused legacy graph input requires review");
            const auto input=Json::parse(root.input_json);
            if(!input.contains("content") || !input["content"].is_string())throw DatabaseError("Paused graph has invalid task input");
            const GraphPlan plan(root.specification_json);
            const auto context=runner.captured_context(run.id);
            try {runner.validate(plan,input.value("model_id",std::string{}));}
            catch(const GraphMcpUnavailable&) {
                // Retain inspection and cancellation of an already committed
                // human pause. A changed connector cannot resume or rebind it;
                // human_input checks the immutable plan before any mutation.
            }
            catch(const RunUnavailable&) {if(!context&&std::none_of(plan.nodes().begin(),plan.nodes().end(),[](const auto& node){return node.kind==GraphNodeKind::graph;}))throw;}
            catch(const std::invalid_argument&) {if(!context)throw;}
            if(context){
                if(!context->segment||context->segment->state!="closed"||context->segment->remaining_active_ms<1)throw DatabaseError("Paused graph has no clean closed context clock");
                try{runner.validate_context_owner(run.id);}catch(const GraphContextUnavailable&){}
            }
            const auto decision=GraphCoordinator(plan,root.checkpoint_json,GraphRestoreMode::live).inspect();
            if(context)validate_paused_tree(root,true);
            else validate_paused_tree(root);

            auto job=std::make_shared<Job>();job->id=run.id;job->phase=Phase::waiting;
            job->admission=root_admission->try_reserve();if(!job->admission)throw RunBusy("Combined agent and graph root capacity is full");
            active.emplace(run.id,std::move(job));
        }
        try {for(std::size_t i=0;i<(work_pool?0:count);++i)workers.emplace_back([this]{work();});}
        catch(...) {close();throw;}
    }
    void require_available() const {
        if(!accepting || faulted)throw RunUnavailable("Graph execution service is unavailable");
    }
    std::unique_ptr<RootWorkExecutor::Ticket> stage_work(const std::shared_ptr<Job>& job){
        work_results.erase(std::remove_if(work_results.begin(),work_results.end(),[](const auto& value){return value.wait_for(std::chrono::seconds(0))==std::future_status::ready;}),work_results.end());
        auto work=work_pool->stage([this,job](std::stop_token stop){
            std::stop_callback stopped(stop,[job]{job->stop.request_stop();});
            {
                std::lock_guard lock(mutex);
                if(!accepting||!active.contains(job->id)||active.at(job->id)!=job||job->phase!=Phase::queued)return;
                pending.erase(std::find(pending.begin(),pending.end(),job));job->phase=Phase::working;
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
    void enqueue(const std::shared_ptr<Job>& job){
        if(work_pool){auto work=stage_work(job);pending.push_back(job);job->work=std::move(work);}
        else{auto dispatch=root_admission->queue_execution();pending.push_back(job);job->dispatch=std::move(dispatch);}
    }
    void drop_pending_back(){pending.back()->dispatch.reset();pending.back()->work.reset();pending.pop_back();}
    void fail_locked() {
        faulted=true;accepting=false;
        for(const auto& [id,job]:active){(void)id;job->dispatch.reset();job->work.reset();job->stop.request_stop();}
        changed.notify_all();
    }
    void execute_job(const std::shared_ptr<Job>& job,std::unique_ptr<RootAdmissionPool::DispatchTicket> dispatch){
            try {
                if(!work_pool&&!dispatch)throw DatabaseError("Graph root lost its shared dispatch ticket");
                auto execution=work_pool?std::unique_ptr<RootAdmissionPool::Execution>{}:root_admission->acquire_execution(*dispatch,job->stop.get_token());
                const auto observed=runner.execute(job->id,job->stop.get_token(),true);
                std::lock_guard lock(mutex);
                if(terminal(observed.state)){active.erase(job->id);return;}
                if(observed.state!=RunState::paused)throw DatabaseError("Graph worker returned without a terminal outcome or human pause");
                // Human input may commit between the runner's pause observation
                // and worker retirement. Check the durable state under the same
                // lock used by input scheduling so that wakeup cannot be lost.
                const auto current=store.run(job->id).get();
                if(terminal(current.state)){active.erase(job->id);return;}
                if(current.state==RunState::paused){
                    if(job->cancelled){runner.retire(job->id,RunState::cancelled,job->cancel_reason);active.erase(job->id);}
                    else if(accepting&&!job->stop.stop_requested()&&runner.captured_context(job->id)&&validate_paused_tree(store.graph_run(job->id).get(),true)){
                        enqueue(job);job->phase=Phase::queued;publish_locked();changed.notify_one();
                    }else job->phase=Phase::waiting;
                    return;
                }
                if(current.state!=RunState::running)throw DatabaseError("Graph pause ownership changed unexpectedly");
                if(!accepting || job->stop.stop_requested()) {
                    runner.retire(job->id,RunState::cancelled,R"({"reason":"graph_service_shutdown"})");
                    active.erase(job->id);
                } else {enqueue(job);job->phase=Phase::queued;publish_locked();changed.notify_one();}
            } catch(const GraphContextUnavailable&) {
                std::lock_guard lock(mutex);
                try{
                    const auto current=store.run(job->id).get();const auto context=runner.captured_context(job->id);
                    if(current.state!=RunState::paused||!context||!context->segment||context->segment->state!="closed")throw DatabaseError("Unavailable graph lost its closed pause");
                    if(job->cancelled){runner.retire(job->id,RunState::cancelled,job->cancel_reason);active.erase(job->id);}else job->phase=Phase::waiting;
                }catch(...){job->phase=Phase::faulted;fail_locked();}
            } catch(...) {
                std::lock_guard lock(mutex);job->phase=Phase::faulted;fail_locked();
                // The runner drained its dispatched children. Preserve its
                // unfinished/uncertain ledger rather than inventing retirement.
            }
    }
    void work() {
        for(;;) {
            std::shared_ptr<Job> job;std::unique_ptr<RootAdmissionPool::DispatchTicket> dispatch;
            {
                std::unique_lock lock(mutex);
                changed.wait(lock,[&]{return !accepting || !pending.empty();});
                if(!accepting)return;
                job=std::move(pending.front());pending.pop_front();dispatch=std::move(job->dispatch);job->phase=Phase::working;
            }
            execute_job(job,std::move(dispatch));
        }
    }
    void close() {
        std::lock_guard close_lock(closing);
        {
            std::lock_guard lock(mutex);accepting=false;
            for(const auto& [id,job]:active){(void)id;if(job->phase==Phase::working)job->stop.request_stop();}
            // Accepted but not dispatched roots can be retired without effects.
            // Already-paused roots are retained for the next backend owner.
            for(const auto& job:pending) {
                job->dispatch.reset();job->work.reset();
                try {
                    if(store.run(job->id).get().state==RunState::paused&&runner.captured_context(job->id)){job->phase=Phase::waiting;continue;}
                    runner.retire(job->id,RunState::cancelled,R"({"reason":"graph_service_shutdown_before_dispatch"})");active.erase(job->id);
                }
                catch(...) {job->phase=Phase::faulted;faulted=true;}
            }
            pending.clear();changed.notify_all();
        }
        for(auto& worker:workers)if(worker.joinable())worker.join();
        for(const auto& result:work_results)result.wait();
    }
};
GraphService::GraphService(PersistenceService& store,AgentSettings settings,std::size_t workers,
    std::size_t capacity,std::size_t parallel,std::shared_ptr<RootAdmissionPool> root_admission)
    :impl_(std::make_unique<Impl>(store,std::move(settings),workers,capacity,parallel,std::move(root_admission))) {}
GraphService::~GraphService(){impl_->close();}
std::vector<GraphExecutionMetadata> GraphService::graphs() const {
    std::lock_guard lock(impl_->mutex);std::vector<GraphExecutionMetadata> result;
    for(const auto& graph:impl_->catalog.entries) {
        bool executable=impl_->accepting && !impl_->faulted;
        try {impl_->runner.validate(graph.plan);}catch(const RunUnavailable&){executable=false;}catch(const std::invalid_argument&){executable=false;}
        result.push_back({graph.id,graph.revision,graph.plan.nodes().size(),executable});
    }
    return result;
}
Run GraphService::submit_graph(std::string id,std::string session,std::string graph,
    std::int64_t revision,std::string prompt,std::string model) {
    return submit_graph_with_attachments(std::move(id),std::move(session),std::move(graph),revision,std::move(prompt),std::move(model),{},0);
}
Run GraphService::submit_graph_with_attachments(std::string id,std::string session,std::string graph,
    std::int64_t revision,std::string prompt,std::string model,std::vector<PromptFileAttachment> files,
    std::int64_t expected_workspace_revision,std::int64_t goal_revision) {
    if(goal_revision){
        if(!prompt.empty()||!files.empty())throw std::invalid_argument("Goal graphs use the saved objective");
        const auto goal=impl_->store.session_goal(session).get();
        if(goal.revision!=goal_revision||!goal.evidence.empty())throw Conflict("Goal revision changed or already accepted");
        prompt=Json{{"objective",goal.objective},{"criteria",goal.criteria}}.dump();
    }
    if(prompt.empty() || prompt.size()>1024*1024 || prompt.find('\0')!=std::string::npos)throw std::invalid_argument("Graph task must contain valid bounded content");
    if(files.size()>32)throw std::invalid_argument("A graph task can include up to 32 workspace files");
    if(!files.empty()&&expected_workspace_revision<1)throw ToolAccessDenied("Graph file attachments require current workspace membership admission");
    std::unique_lock lock(impl_->mutex);impl_->require_available();
    const auto entry=std::find_if(impl_->catalog.entries.begin(),impl_->catalog.entries.end(),[&](const auto& item){return item.id==graph;});
    if(entry==impl_->catalog.entries.end())throw NotFound("Graph is not registered");
    if(revision!=entry->revision)throw Conflict("Graph catalog revision changed");
    if(!files.empty()&&std::none_of(entry->plan.nodes().begin(),entry->plan.nodes().end(),[](const auto& node){return node.kind==GraphNodeKind::agent;}))
        throw std::invalid_argument("Graph file attachments require at least one agent node");
    if(impl_->active.size()>=impl_->capacity)throw RunBusy("Graph ownership capacity is full");
    if(model.empty()) {
        const bool agent=std::any_of(entry->plan.nodes().begin(),entry->plan.nodes().end(),[](const auto& node){return node.kind==GraphNodeKind::agent;});
        const auto models=impl_->runner.models();if(agent && !models.empty())model=models.front();
    }
    impl_->runner.validate(entry->plan,model);
    const auto membership=impl_->runner.workspace_membership_admission();
    if((!files.empty()||goal_revision)&&(!membership||membership->revision!=expected_workspace_revision))throw Conflict("Graph workspace membership changed");
    const auto budget=impl_->runner.execution_budget(entry->plan,model);
    const auto context_authority=impl_->runner.execution_context(entry->plan,model);
    auto input_record=Json{{"content",std::move(prompt)},{"model_id",model}};
    if(goal_revision)input_record["goal_revision"]=goal_revision;
    if(!files.empty()){input_record["files"]=Json::parse(impl_->runner.capture_prompt_attachments_json(files,expected_workspace_revision));std::string summary="Attached workspace files:";for(const auto& file:input_record["files"])summary+="\n- "+file.at("path").get<std::string>();input_record["content"]=input_record["content"].get<std::string>()+"\n\n"+summary;}
    const auto context=impl_->runner.provider_context(model);if(!context.empty())input_record["provider_context"]=Json::parse(context);const auto input=input_record.dump();if(input.size()>2*1024*1024)throw std::invalid_argument("Graph prompt and file attachments exceed the 2 MiB persisted input limit");
    auto job=std::make_shared<Impl::Job>();job->id=id;job->admission=impl_->root_admission->try_reserve();if(!job->admission)throw RunBusy("Combined agent and graph root capacity is full");
    const auto [owned,inserted]=impl_->active.emplace(id,job);if(!inserted)throw Conflict("Graph is already owned");
    try {impl_->enqueue(job);}catch(...){impl_->active.erase(owned);throw;}
    Run result;
    try {result=impl_->store.start_graph_run(id,session,graph,revision,entry->plan,input,budget,context_authority,membership).get();}
    catch(...){impl_->drop_pending_back();impl_->active.erase(owned);throw;}
    impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return result;
}
Run GraphService::start_validation(std::string id,std::string session,ValidationRequest request) {
    if(request.profile_id.empty()||request.profile_revision<1||request.workspace.revision<1||
       request.workdir.empty()||request.workdir.size()>1024||request.workdir.find('\0')!=std::string::npos||
       request.arguments.size()>32)
        throw std::invalid_argument("Invalid validation command");
    for(const auto& argument:request.arguments)
        if(argument.size()>4096||argument.find('\0')!=std::string::npos)
            throw std::invalid_argument("Invalid literal validation argument");
    std::unique_lock lock(impl_->mutex);
    impl_->require_available();
    if(impl_->active.size()>=impl_->capacity)throw RunBusy("Graph ownership capacity is full");
    impl_->runner.require_process_profile(request.profile_id,request.profile_revision);
    const auto membership=impl_->runner.workspace_membership_admission();
    if(!membership||membership->workspace_id!=request.workspace.workspace_id||membership->revision!=request.workspace.revision)
        throw Conflict("Workspace membership changed before validation admission");
    if(request.folder_id.empty())request.folder_id=membership->folders.front().folder_id;
    if(std::none_of(membership->folders.begin(),membership->folders.end(),[&](const auto& folder){
        return folder.folder_id==request.folder_id;
    }))throw ToolAccessDenied("Validation folder is outside the workspace");

    const Json arguments={{"profile",request.profile_id},{"arguments",std::move(request.arguments)},
        {"workdir",request.workdir},{"folder_id",request.folder_id}};
    if(arguments.dump().size()>60*1024)throw std::invalid_argument("Validation arguments exceed limits");
    const Json specification={{"nodes",Json::array({Json{{"id","validate"},{"type","tool"},
        {"tool","run_process"},{"arguments",arguments}}})}};
    const GraphPlan plan(specification.dump());
    impl_->runner.validate(plan);
    const Json capture={{"workspace_id",request.workspace.workspace_id},{"authority_id",request.workspace.authority_id},
        {"workspace_revision",request.workspace.revision},{"folder_id",request.folder_id},
        {"profile_id",request.profile_id},{"profile_revision",request.profile_revision},{"workdir",request.workdir}};
    const auto input=Json{{"content","Run workspace validation with profile "+request.profile_id+"."},
        {"model_id",""},{"origin",native_validation_origin},{"validation",capture}}.dump();
    return impl_->start_direct(id,session,native_validation_graph_id,plan,input,membership);
}

std::string validation_repair_evidence(PersistenceService& store,const std::string& session,
    const std::string& run,const WorkspaceAdmission& workspace) {
    const auto root=store.graph_run(run).get();
    if(root.run.session_id!=session)throw ToolAccessDenied("Validation belongs to another conversation");
    if(!root.run.parent_id.empty()||root.graph_id!=native_validation_graph_id||root.graph_revision!=1||
       (root.run.state!=RunState::completed&&root.run.state!=RunState::failed))
        throw Conflict("Repair requires a settled native validation");
    const auto input=Json::parse(root.input_json);
    if(input.value("origin",std::string{})!=native_validation_origin)
        throw Conflict("Run is not a controller validation");
    const auto& capture=input.at("validation");
    if(capture.at("workspace_id")!=workspace.workspace_id||capture.at("authority_id")!=workspace.authority_id||
       capture.at("workspace_revision")!=workspace.revision)
        throw Conflict("Validation belongs to a different workspace snapshot");

    const auto children=store.children(run).get();
    if(children.size()!=1||children.front().node_id!="validate"||children.front().graph_root||
       children.front().parent_id!=run||children.front().session_id!=session||
       children.front().state!=root.run.state)
        throw Conflict("Validation has no settled process child");
    const auto operations=store.operations(children.front().id).get();
    if(operations.size()!=1||operations.front().state!=OperationState::succeeded||
       operations.front().spec.tool!="run_process"||operations.front().spec.run_id!=children.front().id)
        throw Conflict("Validation has no confirmed process exit");
    const auto& operation=operations.front();
    const auto scope=Json::parse(operation.spec.arguments_json);
    for(const auto* field:{"workspace_id","workspace_revision","folder_id","profile_id","profile_revision"}){
        if(scope.at(field)!=capture.at(field))throw Conflict("Validation operation binding changed");
    }
    if(scope.at("background")!=false||scope.at("persistent")!=false)
        throw Conflict("Validation operation was not a foreground command");
    const auto result=Json::parse(operation.result_json);
    const auto& artifact=result.at("output_artifact");
    if(result.at("operation_id")!=operation.id||result.at("job_id")!=operation.id||
       artifact.at("operation_id")!=operation.id||artifact.at("state")!="complete"||
       result.at("profile_id")!=capture.at("profile_id")||
       result.at("termination")!="exited"||result.at("process_tree_retired")!=true||
       !result.at("exit_code").is_number_integer()||
       (result.at("exit_code")==0)!=(root.run.state==RunState::completed))
        throw Conflict("Validation did not record a normal process exit");
    return Json{{"validation_run_id",run},{"operation_id",operation.id},
        {"profile_id",capture.at("profile_id")},{"profile_revision",capture.at("profile_revision")},
        {"workdir",capture.at("workdir")},{"folder_id",capture.at("folder_id")},
        {"exit_code",result.at("exit_code")},{"termination","exited"},
        {"stdout_excerpt",validation_excerpt(result.at("stdout"))},{"stderr_excerpt",validation_excerpt(result.at("stderr"))},
        {"capture_truncated",result.at("truncated")},{"receipt_sha256",context_digest(operation.result_json)}}.dump();
}

Run GraphService::restore_operation(std::string id,std::string session,std::string operation_id) {
    if(id.empty()||id.size()>128||id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:-")!=std::string::npos||
       operation_id.empty()||operation_id.size()>128||operation_id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:-")!=std::string::npos)
        throw std::invalid_argument("Invalid direct restore identity");
    std::unique_lock lock(impl_->mutex);impl_->require_available();
    if(impl_->active.size()>=impl_->capacity)throw RunBusy("Graph ownership capacity is full");
    const auto original=impl_->store.operation(operation_id).get();
    if(original.state!=OperationState::succeeded||(original.spec.tool!="replace_file"&&original.spec.tool!="create_file"&&original.spec.tool!="patch_file"))
        throw Conflict("Only a successful saved file change can be restored");
    if(impl_->store.run(original.spec.run_id).get().session_id!=session)throw ToolAccessDenied("Restore operation belongs to another conversation");
    const auto saved=Json::parse(original.spec.arguments_json);
    if(!saved.is_object()||!saved.contains("folder_id")||!saved["folder_id"].is_string())
        throw ToolAccessDenied("Saved file change has no admitted workspace folder binding");
    const Json arguments={{"operation_id",operation_id},{"folder_id",saved["folder_id"]}};
    const Json specification={{"nodes",Json::array({Json{{"id","restore"},{"type","tool"},{"tool","restore_operation"},{"arguments",arguments}}})}};
    const GraphPlan plan(specification.dump());impl_->runner.validate(plan);
    const auto membership=impl_->runner.workspace_membership_admission();
    const auto input=Json{{"content","Restore saved file operation "+operation_id},{"model_id",""}}.dump();
    return impl_->start_direct(id,session,"native-restore-operation",plan,input,membership);
}
GraphRootRecord GraphService::human_input(const std::string& id,const std::string& node,
    const std::string& input,const std::string& actor,std::int64_t revision) {
    std::unique_lock lock(impl_->mutex);impl_->require_available();
    const auto owned=impl_->active.find(id);if(owned==impl_->active.end())throw NotFound("Graph is not owned by this service");
    const auto job=owned->second;const bool waiting=job->phase==Impl::Phase::waiting;
    if(job->cancelled)throw Conflict("Graph cancellation is pending");
    const auto root=impl_->store.graph_run(id).get();
    const auto task=Json::parse(root.input_json);
    impl_->runner.validate(GraphPlan(root.specification_json),task.value("model_id",std::string{}));
    impl_->runner.validate_context_owner(id);
    const bool context=impl_->runner.captured_context(id).has_value();
    // Reserve a possible wakeup before the transaction. Allocation failure
    // cannot leave committed runnable work without its scheduler entry.
    if(waiting)impl_->enqueue(job);
    GraphRootRecord result;
    try {result=impl_->store.input_graph_human(id,node,input,actor,revision).get();}
    catch(...){if(waiting)impl_->drop_pending_back();throw;}
    try{if(waiting) {
        if(result.run.state==RunState::running||(result.run.state==RunState::paused&&context&&impl_->validate_paused_tree(result,true)))job->phase=Impl::Phase::queued;
        else impl_->drop_pending_back();
    }}catch(...){job->phase=Impl::Phase::faulted;impl_->fail_locked();throw;}
    impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return result;
}
GraphRootRecord GraphService::tree_human_input(const std::string& id,const std::string& owner,const std::string& node,const std::string& input,const std::string& actor,std::int64_t revision,std::int64_t owner_revision){
    controller(actor);std::unique_lock lock(impl_->mutex);impl_->require_available();const auto owned=impl_->active.find(id);if(owned==impl_->active.end())throw NotFound("Graph is not owned by this service");const auto job=owned->second;const bool waiting=job->phase==Impl::Phase::waiting;if(job->cancelled)throw Conflict("Graph cancellation is pending");const auto root=impl_->store.graph_run(id).get();const auto task=Json::parse(root.input_json);impl_->runner.validate(GraphPlan(root.specification_json),task.value("model_id",std::string{}));impl_->runner.validate_context_owner(id);
    if(waiting)impl_->enqueue(job);GraphRootRecord result;
    try{result=impl_->store.input_graph_tree_human(id,owner,node,input,actor,revision,owner_revision).get();}catch(...){if(waiting)impl_->drop_pending_back();throw;}
    if(waiting){if(result.run.state==RunState::running||(result.run.state==RunState::paused&&impl_->runner.captured_context(id)&&impl_->validate_paused_tree(result,true)))job->phase=Impl::Phase::queued;else impl_->drop_pending_back();}
    impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return result;
}
Run GraphService::resume_graph(const std::string& id,const std::string& actor,std::int64_t revision){
    controller(actor);if(revision<1)throw std::invalid_argument("Graph resume requires its observed checkpoint revision");
    std::unique_lock lock(impl_->mutex);impl_->require_available();const auto owned=impl_->active.find(id);
    if(owned==impl_->active.end())throw NotFound("Graph is not owned by this service");const auto job=owned->second;
    if(job->cancelled)throw Conflict("Graph cancellation is pending");const auto root=impl_->store.graph_run(id).get();
    if(root.run.state!=RunState::paused||root.checkpoint_revision!=revision)throw Conflict("Graph resume observation changed");
    const auto context=impl_->runner.captured_context(id);
    if(!context||!context->segment||context->segment->state!="closed"||!impl_->validate_paused_tree(root,true))throw Conflict("Graph has no ready closed context owner");
    impl_->runner.validate_context_owner(id);
    if(job->phase==Impl::Phase::waiting){
        impl_->enqueue(job);
        try{impl_->store.append_event(id,"graph.context.resume_requested",Json{{"actor",actor},{"checkpoint_revision",revision}}.dump()).get();}
        catch(...){impl_->drop_pending_back();throw;}
        job->phase=Impl::Phase::queued;
    }else if(job->phase!=Impl::Phase::queued&&job->phase!=Impl::Phase::working)throw RunUnavailable("Graph owner cannot resume");
    impl_->publish_locked();lock.unlock();impl_->changed.notify_one();return root.run;
}
GraphContextMetadata GraphService::graph_context(const std::string& id)const{
    std::lock_guard lock(impl_->mutex);GraphContextMetadata result;
    const auto context=impl_->runner.captured_context(id);if(!context)return result;
    result.enabled=true;if(context->segment&&context->segment->state=="closed")result.remaining_active_ms=context->segment->remaining_active_ms;
    const auto owned=impl_->active.find(id);if(!impl_->accepting||impl_->faulted||owned==impl_->active.end()||owned->second->cancelled)return result;
    const auto root=impl_->store.graph_run(id).get();
    if(root.run.state!=RunState::paused||!context->segment||context->segment->state!="closed"||!impl_->validate_paused_tree(root,true))return result;
    try{impl_->runner.validate_context_owner(id);result.resumable=true;}catch(const GraphContextUnavailable&){}
    return result;
}
void GraphService::cancel(const std::string& id,const std::string& actor) {
    controller(actor);
    std::lock_guard lock(impl_->mutex);impl_->require_available();
    const auto owned=impl_->active.find(id);if(owned==impl_->active.end())throw NotFound("Graph is not owned by this service");
    const auto job=owned->second;
    const auto reason=Json{{"reason","graph_cancelled_by_controller"},{"actor",actor}}.dump();
    if(job->phase==Impl::Phase::working) {
        job->cancel_reason=reason;
        impl_->store.append_event(id,"graph.cancel.requested",reason).get();job->cancelled=true;job->stop.request_stop();
    } else {
        impl_->runner.retire(id,RunState::cancelled,reason);
        job->dispatch.reset();job->work.reset();
        const auto queued=std::find(impl_->pending.begin(),impl_->pending.end(),job);if(queued!=impl_->pending.end())impl_->pending.erase(queued);
        impl_->active.erase(owned);
    }
}
bool GraphService::healthy() const {std::lock_guard lock(impl_->mutex);return impl_->accepting && !impl_->faulted;}
bool GraphService::idle() const {std::lock_guard lock(impl_->mutex);return impl_->accepting && !impl_->faulted && impl_->active.empty();}
void GraphService::close(){impl_->close();}
}

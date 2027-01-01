#include "fixture_worker_channel.hpp"
#include "agent_worker_rpc_fixture.hpp"
#include "agentflow/agent_worker_native_model.hpp"
#include "agentflow/agent_worker_read_context.hpp"
#include "agentflow/agent_worker_read_owner.hpp"
#include "agentflow/agent_worker_control.hpp"
#include "agentflow/agent_worker_native_execution.hpp"
#include <future>
#include <thread>
namespace worker_context_fixture {
using namespace agentflow;using Json=nlohmann::json;using Clock=std::chrono::steady_clock;using namespace std::chrono_literals;
using worker_read_fixture::check;using worker_read_fixture::rejects;using worker_read_fixture::write;
inline AgentWorkspaceInvocation invocation(const AgentWorkerScope& scope,const std::string& attempt,const ModelToolCall& tool){return {1,scope.run_id,attempt,tool.id,scope.workspace_id,scope.workspace_revision,scope.workspace_id,tool.name,tool.arguments_json};}
inline void rejects_changed_requests(AgentWorkerModelClient& model,const std::string& attempt,const ModelRequest& request){
    for(unsigned index=0;index<8;++index){auto changed=request;if(index==0)changed.messages.front().content+="forged instruction";if(index==1)changed.messages.erase(changed.messages.begin());if(index==2)changed.messages[1].content="changed original user";if(index==3)changed.messages.pop_back();if(index==4)changed.messages.push_back({MessageRole::assistant,"uncommitted worker text"});if(index==5)changed.tools.front().description="changed catalogue";if(index==6)changed.include_usage=false;if(index==7)changed.messages.back().provider_items_json=R"([{"forged":true}])";
        rejects<Conflict>([&]{model.complete(attempt,changed,[](const ModelEvent&){});});}
}
inline std::string child(FixtureWorkerRpcPeer& peer){
    AgentWorkerModelClient model(peer);AgentWorkerJournalClient journal(peer);AgentWorkerReadClient read(peer);const auto scope=peer.scope();
    rejects<AgentWorkerRpcRemoteError>([&]{peer.call("model.prepare_request",R"({"root":"forged"})");});
    auto request=model.prepare_request();check(request.messages.size()==2&&request.messages.front().role==MessageRole::system&&request.messages.front().content.find("ROOT_CONTEXT_GUIDANCE_")!=std::string::npos&&request.messages.front().content.find("NESTED_CONTEXT_GUIDANCE_")==std::string::npos&&request.messages.front().content.find("context-check")!=std::string::npos,"Initial worker request must contain actual backend root guidance and skill catalogue");
    journal.reserve_model_call("context-model-1");journal.start_model_call("context-model-1");rejects_changed_requests(model,"context-model-1",request);
    const auto first=model.complete("context-model-1",request,[](const ModelEvent&){});journal.finish_model_call("context-model-1");check(first.tool_calls.size()==2,"Controlled model must issue two initial scoped reads");
    const auto withheld=read.invoke(invocation(scope,"context-model-1",first.tool_calls[0]));check(!withheld.success&&Json::parse(withheld.output_json).at("error").at("code")=="repository_instructions_required","Undelivered nested guidance must withhold the first read");
    const auto preview=model.prepare_request();check(preview.messages.front().content.find("NESTED_CONTEXT_GUIDANCE_")!=std::string::npos,"Native preview must discover actual requested nested guidance");
    const auto still_withheld=read.invoke(invocation(scope,"context-model-1",first.tool_calls[1]));check(!still_withheld.success&&Json::parse(still_withheld.output_json).at("error").at("code")=="repository_instructions_required","Preview must not mark nested guidance delivered or reveal file bytes");journal.commit_read_turn("context-model-1");
    request=model.prepare_request();check(request.messages.size()==5,"Canonical first tool batch must be present in the backend window");journal.reserve_model_call("context-model-2");journal.start_model_call("context-model-2");rejects_changed_requests(model,"context-model-2",request);
    const auto second=model.complete("context-model-2",request,[](const ModelEvent&){});journal.finish_model_call("context-model-2");check(second.tool_calls.size()==1,"Controlled second model must issue one fresh scoped read");const auto actual=read.invoke(invocation(scope,"context-model-2",second.tool_calls.front()));check(actual.success,"Actually admitted nested guidance must permit the fresh native read");journal.commit_read_turn("context-model-2");
    request=model.prepare_request();check(request.messages.size()==7,"Backend window must retain both exact tool turns");journal.reserve_model_call("context-model-3");journal.start_model_call("context-model-3");rejects_changed_requests(model,"context-model-3",request);const auto final=model.complete("context-model-3",request,[](const ModelEvent&){});check(final.finish_reason=="stop"&&final.content=="Context verified.","Controlled final model must consume actual canonical tool history");journal.finish_model_call("context-model-3");check(journal.complete_run("context-model-3").state==RunState::completed,"Context-qualified child must complete through its backend canonical receipt");rejects<Conflict>([&]{model.prepare_request();});
    return Json{{"pid",GetCurrentProcessId()},{"actual_output_json",actual.output_json}}.dump();
}
inline void parent(PersistenceService& store,const std::shared_ptr<const BoundProcessExecutable>& image,const std::string& endpoint,const std::filesystem::path& folder,const std::string& mode="read_context"){
    const bool no_tools=mode=="product_no_tools";const bool profiled=mode=="product_profile_read"||mode=="product_profile_read_cancel";const bool product_entry=mode.starts_with("product_");const bool native_assembly=mode=="native_runner_read"||mode=="native_runner_read_cancel"||product_entry,approval_cancel=mode=="runner_read_cancel"||mode=="native_runner_read_cancel"||mode=="product_read_cancel"||mode=="product_profile_read_cancel",runner=mode=="runner_read"||approval_cancel||native_assembly;const auto directory=folder/mode;check(std::filesystem::create_directory(directory),"Context fixture needs a fresh native workspace");std::filesystem::create_directories(directory/"nested");std::filesystem::create_directories(directory/".agents"/"skills"/"context-check");
    const auto marker="native-context-bytes-"+std::to_string(std::random_device{}())+"\n";write(directory/"AGENTS.md","ROOT_CONTEXT_GUIDANCE_"+std::to_string(std::random_device{}())+"\n");write(directory/"nested"/"AGENTS.md","NESTED_CONTEXT_GUIDANCE_"+std::to_string(std::random_device{}())+"\n");write(directory/"nested"/"same.txt",marker);write(directory/".agents"/"skills"/"context-check"/"SKILL.md","---\nname: context-check\ndescription: Actual native context fixture skill\n---\nThis actual skill is guidance only.\n");
    WorkspaceTools workspace(directory.string());RepositoryInstructionContext guidance(workspace,workspace.repository_instructions("."));const std::string id="rpc-"+mode,generation="generation-"+mode,identity=profiled?Json{{"profile_id","worker-profile"},{"profile_revision",7},{"route_id","controlled-route"},{"provider","openai"},{"wire","chat-completions"},{"model_id","worker-rpc-fixture"}}.dump():std::string(R"({"wire":"chat-completions","model_id":"worker-rpc-fixture"})");const auto deadline=Clock::now()+20s;
    store.create_session(id,"Backend-owned worker guidance and history").get();auto prompt=Json{{"content","Native child model RPC "+mode+"."}};if(profiled)prompt["provider_context"]=Json::parse(identity);store.start_prompt_run(id,id,prompt.dump(),RootBudgetSpec{"native.direct-agent",1,workspace.identity(),identity,0,0,8,600000}).get();if(!runner)store.transition(id,RunState::queued,RunState::running).get();store.append_event(id,"agent.workspace_membership",Json{{"workspace_id",workspace.identity()},{"revision",1}}.dump()).get();
    auto worker=AgentWorkerProcess::launch(image,{id,id,workspace.identity(),generation,1},deadline);const auto lease=store.admit_agent_worker({generation,id,id,workspace.identity(),1,worker->pid(),std::to_string(worker->creation_time()),worker->executable_identity(),identity}).get().spec;
    std::cout<<(runner?"Native read AgentRunner RPC":"Native context RPC")<<" child_pid="<<worker->pid()<<" creation_time="<<worker->creation_time()<<std::endl;
    if(approval_cancel)std::cout<<"Native read approval cancellation child_pid="<<worker->pid()<<" creation_time="<<worker->creation_time()<<std::endl;
    AgentReadToolOwnerContext owner;owner.run_id=id;owner.primary_workspace=&workspace;owner.repository_context=[&](std::size_t index){return index?nullptr:&guidance;};owner.offered_tool=[](const std::string& name){return name=="read_file";};owner.deadline=deadline;
    if(approval_cancel)owner.permission_rules={{"read_file","**","ask"}};
    AgentWorkerReadRequestPolicy context_policy;context_policy.instructions="Native context owner policy.";context_policy.include_usage=true;for(const auto& tool:workspace.definitions())if(tool.name=="read_file")context_policy.tools.push_back(tool);
    if(no_tools)context_policy.tools.clear();
    AgentWorkerReadContext context(store,store,lease,owner,context_policy);
    if(!runner){
        auto no_tools_policy=context_policy;no_tools_policy.tools.clear();
        AgentWorkerReadContext no_tools(store,store,lease,owner,no_tools_policy);
        const auto restricted=no_tools.prepare();auto normal=context.prepare();normal.tools.clear();
        check(restricted.tools.empty()&&encode_agent_model_request(restricted)==encode_agent_model_request(normal),
            "Explicit empty worker catalogue must retain captured instructions/history without restoring default tools");
        auto forged=restricted;forged.tools=context_policy.tools;
        rejects<Conflict>([&]{no_tools.admit("unclaimed-empty-tools-model",forged);});
        const auto events_before=store.events(id).get().size();
        rejects<Conflict>([&]{no_tools.invoke({1,id,"unclaimed-empty-tools-model","forged-read",lease.workspace_id,lease.workspace_revision,lease.workspace_id,"read_file",R"({"path":"nested/same.txt"})"});});
        check(store.events(id).get().size()==events_before&&store.root_budget(id).get().model_calls_reserved==0,
            "Empty catalogue preview and rejected read must not fund a model or dispatch a native effect");
        std::cout<<"Worker explicit empty tool catalogue verified: backend guidance/history retained, no default tools, forged catalogue/read rejected without funding."<<std::endl;
    }
    if(!runner){const auto initial=context.prepare();rejects<NotFound>([&]{context.admit("unclaimed-model",initial);});std::stop_source stopped;stopped.request_stop();rejects<AgentWorkerAuthorityCancelled>([&]{context.prepare(stopped.get_token());});auto expired_owner=owner;expired_owner.deadline=Clock::now()-1ms;AgentWorkerReadContext expired(store,store,lease,expired_owner,context_policy);rejects<AgentWorkerAuthorityExpired>([&]{expired.prepare();});}
    ChatProviderConfig config{endpoint+"/"+mode,"worker-rpc-fixture",Capability::supported,Capability::supported};config.deadline=10s;config.idle_timeout=10s;
    const auto gateway=make_persistence_agent_model_gateway(store,CredentialReference{"worker","rpc-model","provider:chat"});
    if(!runner){
        auto wrong_owner=owner;wrong_owner.deadline-=1ms;
        rejects<std::invalid_argument>([&]{AgentWorkerReadOwner rejected(store,lease,worker->channel().scope(),wrong_owner,context_policy,config,{},gateway,deadline);});
        auto wrong_scope=worker->channel().scope();wrong_scope.run_id="foreign-run";
        rejects<Conflict>([&]{AgentWorkerReadOwner rejected(store,lease,wrong_scope,owner,context_policy,config,{},gateway,deadline);});
    }
    AgentWorkerReadOwner backend_owner(store,lease,worker->channel().scope(),owner,context_policy,config,profiled?identity:std::string{},gateway,deadline,{},[&](AgentWorkerJournalReadKind kind,std::stop_token){if((mode.starts_with("product_admission_")&&kind==AgentWorkerJournalReadKind::run)||(mode.starts_with("product_journal_")&&kind==AgentWorkerJournalReadKind::history)){if(mode.ends_with("_cancel"))throw AgentWorkerAuthorityCancelled("Injected journal cancellation");throw AgentWorkerAuthorityExpired("Injected journal deadline");}});
    FixtureWorkerRpcPeer peer(worker->channel(),[&](const std::string& method,const std::string& payload,AgentWorkerRpcSink sink,std::stop_token cancel)->std::string{
        throw AgentWorkerRpcRemoteError("unsupported");
    },deadline);
    const auto access=backend_owner.native_model_access();
    if(product_entry){
        if(no_tools){
        rejects<Conflict>([&]{NativeWorkerModelClient wrong(access,id,"foreign-owner",lease.workspace_id,generation,1);});
        auto wrong_ticket=access;wrong_ticket.ticket[0]=wrong_ticket.ticket[0]=='a'?'b':'a';
        rejects<AgentWorkerModelOutcomeUnrecorded>([&]{NativeWorkerModelClient wrong(wrong_ticket,id,id,lease.workspace_id,generation,1);});
        NativeWorkerModelClient scoped(access,id,id,lease.workspace_id,generation,1);
        rejects<AgentFileToolOutcomeUnrecorded>([&]{scoped.file_invoke(AgentFileToolInvocation{});});
        rejects<ProcessOutcomeUnrecorded>([&]{scoped.process_join("missing-attempt");});
        check(Json::parse(scoped.journal_run(id)).at("state")=="queued","Native journal must read its actual queued owner");
        rejects<Conflict>([&]{scoped.journal_run("rpc-foreign");});
        rejects<Conflict>([&]{scoped.journal_events(id,-1);});
        rejects<Conflict>([&]{scoped.journal_child_admission(id);});
        rejects<Conflict>([&]{scoped.journal_reserve_model("unfunded-queued-attempt");});
        rejects<Conflict>([&]{scoped.journal_model_event("missing-attempt",0,"model.delta","{}");});
        rejects<Conflict>([&]{scoped.journal_commit_workspace_turn("missing-attempt");});
        check(store.root_budget(id).get().model_calls_reserved==0,"Native journal refusals must not fund a model");
        }

    }
    if(product_entry){worker->channel().configure_model({false,{access.endpoint,access.ticket,access.pid}},deadline);peer.bind_native_execution(connect_agent_worker_execution(*worker,deadline));}else fixture_worker_channel(worker->channel()).send({"fixture.boot",Json{{"mode",mode},{"model",{{"endpoint",access.endpoint},{"ticket",access.ticket},{"pid",access.pid}}}}.dump()},deadline);peer.start();
    const auto execute_reply=[&]{return product_entry?Json{{"version",1},{"outcome",to_string(peer.native_execution()->execute(deadline))}}.dump():peer.call("fixture.run","{}");};
    if(product_entry){rejects<Conflict>([&]{drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()+5s);});check(worker->alive()&&peer.alive(),"Queued root is not proof of completed drain");rejects<AgentWorkerRpcRemoteError>([&]{peer.call("worker.execute",R"({"instructions":"forged"})");});rejects<AgentWorkerRpcRemoteError>([&]{peer.call("worker.unknown","{}");});rejects<AgentWorkerRpcRemoteError>([&]{peer.call("worker.cancel",R"({"run_id":"foreign"})");});check(store.root_budget(id).get().model_calls_reserved==0,"Rejected product controls must not reserve a model");}
    if(mode.starts_with("product_admission_")||mode.starts_with("product_journal_")){
        const bool cancelled=mode.ends_with("_cancel");const auto intent=Json::parse(execute_reply());check(intent.size()==2&&intent.at("version")==1&&intent.at("outcome")== (cancelled?"cancelled":"failed"),"Typed journal cancellation/timeout must retain its terminal intent");
        const auto before=store.run(id).get();check(worker->alive()&&before.state==(mode.starts_with("product_admission_")?RunState::queued:RunState::running)&&store.agent_worker_lease(generation).get().state=="active"&&store.run_history(id).get().size()==1&&store.root_budget(id).get().model_calls_reserved==0,"Journal denial must retain ownership, exact startup state and history without funding a model");rejects<AgentWorkerRpcRemoteError>([&]{peer.call("worker.execute","{}");});
        const auto terminal=drain_and_terminate_agent_worker(store,*worker,peer,lease,cancelled?RunState::cancelled:RunState::failed,cancelled?"cancelled":"deadline",Clock::now()+5s);check(terminal.exit_code==0&&!worker->alive()&&terminal.run.state==(cancelled?RunState::cancelled:RunState::failed)&&store.root_budget(id).get().model_calls_reserved==0&&store.run_history(id).get().size()==1,"Journal denial terminal intent must persist only after exact child exit, without replay or charge");
        std::cout<<"Product typed journal denial verified: "<<mode<<"; zero models, history retained, exact post-exit retirement."<<std::endl;return;
    }
    if(mode=="product_read_error"){
        const auto intent=Json::parse(execute_reply());check(intent.size()==2&&intent.at("version")==1&&intent.at("outcome")=="failed","Product failure reply must contain only fixed terminal intent");
        const auto before=store.events(id).get();
        const auto uncertain=std::find_if(before.begin(),before.end(),[](const Event& event){return event.kind=="worker.model.uncertain";});
        check(uncertain!=before.end()&&Json::parse(uncertain->json).at("failure_code")=="provider_failure"&&Json::parse(uncertain->json).size()==3,"Actual backend provider failure must retain only a fixed durable cause before child retirement");
        const auto attempt=Json::parse(uncertain->json).at("attempt_id").get<std::string>();const auto claim=store.agent_worker_model_claim(id,attempt).get();
        rejects<std::invalid_argument>([&]{store.interrupt_agent_worker_model(claim.spec,static_cast<AgentWorkerModelFailure>(99)).get();});
        store.interrupt_agent_worker_model(claim.spec,AgentWorkerModelFailure::cancelled).get();
        check(store.events(id).get().size()==before.size(),"Repeated interruption must not overwrite or duplicate the first observed failure");
        std::cout<<"Backend worker failure cause verified: durable fixed provider_failure, no provider text, no repeat rewrite, invalid enum rejected."<<std::endl;
        check(worker->alive()&&store.run(id).get().state==RunState::running&&store.agent_worker_lease(generation).get().state=="active"&&store.run_history(id).get().size()==1&&store.root_budget(id).get().model_calls_reserved==1&&std::none_of(before.begin(),before.end(),[](const Event& event){return event.kind=="run.failed";}),"Failed product reply cannot fabricate a terminal run or release live process ownership");
        const auto terminal=drain_and_terminate_agent_worker(store,*worker,peer,lease,RunState::failed,"provider_failure",Clock::now()+5s);const auto after=store.events(id).get();check(terminal.exit_code==0&&!worker->alive()&&terminal.run.state==RunState::failed&&store.run_history(id).get().size()==1&&store.root_budget(id).get().model_calls_reserved==1&&std::count_if(after.begin(),after.end(),[](const Event& event){return event.kind=="budget.model_call.interrupted";})==1,"Actual failed product exit must preserve history and charge while retiring unfinished model exactly once");
        std::cout<<"Product worker provider failure verified: fixed intent, live ownership until exact exit, one retained charge and interrupted reservation."<<std::endl;return;
    }
    if(approval_cancel){
        auto running=std::async(std::launch::async,[&]{return execute_reply();});bool pending=false;const auto until=Clock::now()+5s;
        while(Clock::now()<until&&!pending){for(const auto& op:store.operations(id).get())if(op.state==OperationState::awaiting_approval)pending=true;if(!pending)std::this_thread::sleep_for(5ms);}
        check(pending,"Actual read AgentRunner must reach its native approval before controller cancellation");if(product_entry)rejects<AgentWorkerRpcRemoteError>([&]{peer.call("worker.execute","{}");});if(product_entry)peer.native_execution()->cancel();else check(peer.call("fixture.cancel","{}")=="stop_requested","Captured read child must acknowledge controller stop");
        const auto intent=Json::parse(running.get());if(intent.contains("runner_failure"))throw std::runtime_error(intent.at("runner_failure").get<std::string>());check(product_entry?(intent.size()==2&&intent.at("version")==1&&intent.at("outcome")=="cancelled"):(intent.size()==2&&intent.at("pid")==worker->pid()&&intent.at("terminal_handoff")=="cancelled"),"Read AgentRunner must hand off cancellation without a fabricated Run");
        std::vector<std::string> attempts;for(const auto& event:store.events(id).get())if(event.kind=="budget.model_call.reserved")attempts.push_back(Json::parse(event.json).at("attempt_id").get<std::string>());check(attempts.size()==2,"Approval cancellation must fund only two actual model windows");
        // The client stops observing as soon as cancellation is requested.
        // The owner still has to persist the result after cancelling approval.
        // Wait only for that same undispatched read, within the original bound.
        auto read=store.agent_worker_read_claim(id,attempts.back(),"context-third").get();
        while(read.state=="awaiting_dispatch" && !read.dispatched && Clock::now()<until){
            std::this_thread::sleep_for(5ms);
            read=store.agent_worker_read_claim(id,attempts.back(),"context-third").get();
        }
        const auto events=store.events(id).get();
        const auto ops=store.operations(id).get();const auto history=store.run_history(id).get();
        if(!(worker->alive()&&store.run(id).get().state==RunState::running&&store.agent_worker_lease(generation).get().state=="active"&&history.size()==4&&ops.size()==1&&ops.front().state==OperationState::cancelled&&read.state=="returned"&&!read.dispatched&&!read.success&&!read.actual_output_json.empty()))throw std::runtime_error("Cancelled approval state mismatch: "+Json{{"alive",worker->alive()},{"run_running",store.run(id).get().state==RunState::running},{"lease",store.agent_worker_lease(generation).get().state},{"history_size",history.size()},{"operation_count",ops.size()},{"operation_cancelled",ops.size()==1&&ops.front().state==OperationState::cancelled},{"read_state",read.state},{"dispatched",read.dispatched},{"success",read.success},{"output_bytes",read.actual_output_json.size()}}.dump());
        check(std::none_of(events.begin(),events.end(),[](const Event& event){return event.kind=="worker.read.dispatching"||event.kind=="run.cancelled"||event.kind=="budget.model_call.interrupted";}),"Pre-drain cancellation cannot invent dispatch, terminal state or interruption of finished models");
        const auto terminal=drain_and_terminate_agent_worker(store,*worker,peer,lease,RunState::cancelled,"cancelled",Clock::now()+5s);const auto after=store.run_history(id).get();check(terminal.exit_code==0&&!worker->alive()&&terminal.run.state==RunState::cancelled&&store.root_budget(id).get().model_calls_reserved==2&&after.size()==history.size(),"Only observed child exit may release cancelled read ownership; retain both charges and prior history");for(std::size_t i=0;i<history.size();++i)check(after[i].sequence==history[i].sequence&&after[i].role==history[i].role&&after[i].json==history[i].json,"Cancellation must not rewrite the committed read turn");
        if(profiled)check(store.root_budget(id).get().spec.provider_identity_json==identity&&store.run(id).get().provider_context_json==identity&&Json::parse(history.front().json).at("provider_context")==Json::parse(identity)&&Json::parse(history[1].json).at("provider_context")==Json::parse(identity),"Profiled cancellation must retain exact public profile identity in budget, prompt and canonical assistant");
        if(profiled)std::cout<<"Product profiled cancellation verified: exact six-field identity retained with prior canonical history and two charges."<<std::endl;
        const auto retired=store.events(id).get();check(std::count_if(retired.begin(),retired.end(),[](const Event& event){return event.kind=="run.cancelled";})==1&&std::none_of(retired.begin(),retired.end(),[](const Event& event){return event.kind=="worker.read.dispatching"||event.kind=="budget.model_call.interrupted";}),"Post-drain read cancellation must record once with zero read dispatches or interrupted finished model reservations");
        if(product_entry)std::cout<<"Product worker approval cancellation verified in exact xmind child before post-exit retirement."<<std::endl;std::cout<<"Actual read AgentRunner approval cancellation verified: two actual model windows, one native approval cancelled before dispatch, prior canonical turn retained, post-exit retirement and two charges retained."<<std::endl;return;
    }
    const auto result=Json::parse(execute_reply());if(result.contains("runner_failure"))throw std::runtime_error(result.at("runner_failure").get<std::string>());check(product_entry?(result.size()==2&&result.at("version")==1&&result.at("outcome")=="completed"):result.at("pid")==worker->pid(),"Actual context-qualified execution must occur in its captured distinct child");if(!runner)check(Json::parse(result.at("actual_output_json").get<std::string>()).at("content")==marker,"Actual context-qualified child must receive exact unseen native bytes");if(product_entry){rejects<AgentWorkerRpcRemoteError>([&]{peer.call("worker.execute","{}");});check(worker->alive()&&store.run(id).get().state==RunState::completed&&store.agent_worker_lease(generation).get().retirement_reason=="completed","Product worker must retain transport after canonical completion until physical drain");}const auto completed=drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()+5s);check(completed.exit_code==0&&completed.run.state==RunState::completed,"Context-qualified child must drain its captured canonical completion");
    if(no_tools){
        const auto history=store.run_history(id).get();const auto events=store.events(id).get();
        check(history.size()==2&&history.front().role=="user"&&history.back().role=="assistant"&&Json::parse(history.back().json).at("content")=="No tools offered.","No-tools product child must persist only its actual prompt and canonical final assistant");
        check(store.root_budget(id).get().model_calls_reserved==1&&store.agent_worker_lease(generation).get().retirement_reason=="completed","No-tools child must retain one actual charge and canonical completed lease");
        check(std::none_of(events.begin(),events.end(),[](const Event& event){return event.kind.starts_with("tool.")||event.kind.starts_with("worker.read.");}),"No-tools child must not dispatch reads or invent tool activity");
        std::cout<<"Product no-tools worker verified: exact xmind child, one backend-owned model window, no offered tools or native read activity, canonical completion and physical drain."<<std::endl;return;
    }
    const auto history=store.run_history(id).get();check(history.size()==7&&store.run(id).get().state==RunState::completed&&store.agent_worker_lease(generation).get().retirement_reason=="completed"&&store.root_budget(id).get().model_calls_reserved==3,"Three actual models and two canonical batches must complete without extra funding or history");
    if(profiled){check(store.root_budget(id).get().spec.provider_identity_json==identity&&store.run(id).get().provider_context_json==identity&&Json::parse(history.front().json).at("provider_context")==Json::parse(identity),"Profiled worker must preserve exact admitted profile identity");for(const auto& message:history)if(message.role=="assistant")check(Json::parse(message.json).at("provider_context")==Json::parse(identity),"Every canonical model assistant must retain its captured provider profile");std::cout<<"Product profiled read worker verified: exact six-field budget and prompt identity, three canonical assistants, no child profile selection."<<std::endl;}
    const auto events=store.events(id).get();std::vector<std::string> attempts;for(const auto& event:events)if(event.kind=="budget.model_call.reserved")attempts.push_back(Json::parse(event.json).at("attempt_id").get<std::string>());check(attempts.size()==3,"Context-qualified execution must fund exactly three actual attempts");
    const auto first=store.agent_worker_read_claim(id,attempts[0],"context-first").get(),second=store.agent_worker_read_claim(id,attempts[0],"context-second").get(),third=store.agent_worker_read_claim(id,attempts[1],"context-third").get();check(!first.success&&!first.dispatched&&!second.success&&!second.dispatched&&third.success&&third.dispatched&&Json::parse(third.actual_output_json).at("content")==marker,"Previewed guidance must not dispatch old reads; actually sent guidance permits exactly one fresh read");
    check(std::count_if(events.begin(),events.end(),[](const Event& event){return event.kind=="agent.repository_scope";})==3&&std::count_if(events.begin(),events.end(),[](const Event& event){return event.kind=="worker.read.dispatching";})==1,"Changed requests and previews must not invent delivered-guidance events or native read dispatches");
    if(runner){check(product_entry||(result.at("actual_runner")==true&&(native_assembly?result.at("native_assembly")==true:result.at("models")==3)&&result.at("tool_turns")==2&&result.at("tool_events")==6&&result.at("final_assistant").get<std::string>()==history.back().json),"Actual AgentRunner must persist exactly its canonical final receipt");check(std::count_if(events.begin(),events.end(),[](const Event& event){return event.kind=="tool.started";})==3&&std::count_if(events.begin(),events.end(),[](const Event& event){return event.kind=="tool.failed";})==2&&std::count_if(events.begin(),events.end(),[](const Event& event){return event.kind=="tool.completed";})==1&&std::count_if(events.begin(),events.end(),[](const Event& event){return event.kind=="run.running";})==1&&(product_entry||std::count_if(events.begin(),events.end(),[](const Event& event){return event.kind.starts_with("model.");})==result.at("model_events").get<std::int64_t>()),"Actual AgentRunner startup, activity and model-event acknowledgements must not duplicate native facts");std::cout<<"Actual child AgentRunner read loop verified: queued startup, three backend model windows, two canonical tool turns, six native activity facts, one fresh filesystem read and canonical completion."<<std::endl;}
    if(product_entry)std::cout<<"Product worker entry verified in exact xmind child: single execution, private bootstrap, canonical completion and physical drain."<<std::endl;
    if(native_assembly&&!product_entry)std::cout<<"Native worker assembly verified in captured child: production journal, model gateway, read workspace, closed ports, backend controls and shared AgentRunner."<<std::endl;
    if(!runner)std::cout<<"Actual child backend context verified: previews withheld two reads, three native model windows matched guidance/history, one fresh read dispatched, twenty-four changed requests rejected."<<std::endl;
}
}

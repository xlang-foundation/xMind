#if defined(_WIN32)
#include "../src/browser_workspace_scope.hpp"
#include "agentflow/workspace_tools.hpp"
#endif
#include "agentflow/session_inbox.hpp"
#if defined(_WIN32)
#include "agentflow/agent_service.hpp"
void application_receipt_contract(const std::string& file,const std::vector<std::string>& paths);
#endif
#include "agentflow/persistence_service.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include "nlohmann/json.hpp"
#include <atomic>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <random>
#include <thread>

using namespace agentflow;
using namespace std::chrono_literals;
using Json=nlohmann::json;
namespace {
void check(bool ok,const char* why){if(!ok)throw std::runtime_error(why);}
template<class F> void conflict(F action){
    try{action();}catch(const Conflict&){return;}
    throw std::runtime_error("Expected a workspace or queue conflict");
}
template<class F> void until(F test){
    const auto deadline=std::chrono::steady_clock::now()+10s;
    while(!test()){
        check(std::chrono::steady_clock::now()<deadline,"No observed dispatch attempt");
        std::this_thread::sleep_for(10ms);
    }
}
RootBudgetSpec budget(std::string workspace){
    return {"native.direct-agent",1,std::move(workspace),R"({"wire":"chat-completions","model_id":"fixture"})",0,0,8,600000};
}
#if defined(_WIN32)
// Use the real agent admission and job scheduler, but stop at the worker
// boundary. No provider, desktop, or workspace effect is required.
struct RecordingWorker final:AgentRootExecutor{
    PersistenceService& store;
    std::atomic<int> calls=0;
    explicit RecordingWorker(PersistenceService& store):store(store){}
    void validate(const AgentRootExecutionRequest& request)const override{
        check(request.run_id=="agent-root"&&request.workspace&&request.workspace->revision==1,"Lost admitted workspace");
    }
    Run execute(const AgentRootExecutionRequest& request,std::stop_token)override{
        validate(request);++calls;
        conflict([&]{store.begin_inbox_dispatch(request.run_id).get();});
        store.transition(request.run_id,RunState::queued,RunState::running).get();
        return store.complete_run(request.run_id,R"({"content":"Observed once"})").get();
    }
};
void scheduler_handoff(const std::string& file,const std::vector<std::string>& paths){
    AgentSettings settings;
    const auto root=std::filesystem::canonical(std::filesystem::current_path()).u8string();
    settings.workspace=std::string(reinterpret_cast<const char*>(root.data()),root.size());
    settings.provider={"https://fixture.invalid/v1/chat/completions","fixture",Capability::supported,Capability::supported};
    settings.tool_allowlist=std::vector<std::string>{};
    std::string workspace;
    {
        PersistenceService store(file,paths);
        AgentRunner runner(store,settings);
        workspace=runner.workspace_membership_snapshot().workspace_id;
        store.create_session("admitted","Agent admission").get();
        store.enqueue_session_input("request","admitted","Inspect","[]",workspace,1).get();
        runner.start("agent-root","admitted","Inspect",{},{},"request",{},1);
    }
    {
        PersistenceService store(file,paths);
        auto pending=store.recovering_input("admitted").get();
        check(pending&&pending->run_id=="agent-root","Agent admission did not survive restart");
        auto worker=std::make_shared<RecordingWorker>(store);
        AgentService service(store,settings,1,8,{},worker);
        const WorkspaceAdmission target{workspace,std::string(32,'e'),1};
        service.submit_queued(pending->run_id,pending->session_id,pending->content,{},pending->id,target,{},{});
        until([&]{return store.run("agent-root").get().state==RunState::completed;});
        check(worker->calls==1&&store.run_history("agent-root").get().size()==2&&
            store.root_budget("agent-root").get().model_calls_reserved==0,
            "Worker was repeated or admission consumed a model call");
    }
    {
        PersistenceService store(file,paths);
        check(!store.recovering_input("admitted").get()&&store.queued_session_ids().get().empty()&&
            store.run("agent-root").get().state==RunState::completed,
            "A settled root was offered for dispatch again");
    }
}
#endif
struct Owner final:RunExecutor{
    PersistenceService& store;
    std::string root,authority;
    std::int64_t revision;
    mutable std::atomic<int> observations=0;
    std::atomic<int> submissions=0;
    std::atomic<bool> locked=false;
    std::string dispatch_authority;
    Owner(PersistenceService& store,std::string root,std::int64_t revision,char generation):
        store(store),root(std::move(root)),authority(32,generation),revision(revision){}
    bool healthy()const override{return true;}
    void cancel(const std::string&)override{}
    Run submit(std::string,std::string,std::string)override{throw std::runtime_error("Unexpected direct submit");}
    ExecutionWorkspaceMetadata execution_workspace()const override{return {true,"fixture",root,authority};}
    WorkspaceMembershipSnapshot workspace_membership_snapshot()const override{
        ++observations;
        return {root,revision,{{root,"fixture"}}};
    }
    Run submit_queued(std::string id,std::string session,std::string prompt,std::string,std::string inbox,
        std::optional<WorkspaceAdmission> target,std::optional<ProviderProfileAdmission>,std::vector<PromptFileAttachment>)override{
        ++submissions;
        if(locked)throw ProviderKeyUnavailable();
        if(!target||target->revision!=revision)throw Conflict("Wrong membership");
        validate_workspace_admission(*target,execution_workspace());
        auto spec=budget(root);spec.inbox_authority=dispatch_authority;
        return store.start_prompt_run(id,session,Json{{"content",prompt}}.dump(),spec,{},inbox,revision).get();
    }
};
#if defined(_WIN32)
void active_workspace_switch(const std::string& file_a,const std::string& file_b,const std::vector<std::string>& paths){
    struct Folder {
        std::filesystem::path path;
        explicit Folder(const std::string& name):path(std::filesystem::current_path()/(name+"-workspace")){
            check(std::filesystem::create_directory(path),"Expected a fresh workspace directory");
        }
        ~Folder(){std::error_code ec;std::filesystem::remove(path,ec);}
        std::string identity()const{
            const auto utf8=path.u8string();
            return WorkspaceTools(std::string(reinterpret_cast<const char*>(utf8.data()),utf8.size())).identity();
        }
    } first(file_a),second(file_b);
    const auto a=first.identity(),b=second.identity();
    check(a!=b,"Test workspaces have the same file identity");
    PersistenceService left(file_a,paths),right(file_b,paths);
    Owner original(left,a,4,'a'),selected(right,b,6,'b');
    SessionInboxService inbox_a(left,&original),inbox_b(right,&selected);
    left.create_session("same","First").get();
    right.create_session("same","Second").get();
    httplib::Request request;
    request.method="POST";request.path="/v1/sessions/same/inbox";
    request.headers.emplace("X-XMind-Workspace",a);
    check(browser_workspace_matches(request,a,true),"Valid first tab refused");
    const WorkspaceAdmission admission{a,original.authority,4};
    inbox_a.enqueue("same",{"prompt","First workspace",{},admission});
    inbox_a.start();
    until([&]{return !left.runs("same").get().empty();});
    const auto run=left.claimed_input("same","prompt").get().run_id;
    left.transition(run,RunState::queued,RunState::running).get();

    // The other tab selected B and replaced the shared cookie. These
    // delayed requests still belong to A, including the event subscription.
    for(const auto& [method,path]:std::vector<std::pair<std::string,std::string>>{
            {"POST","/v1/sessions/same/inbox"},{"GET","/v1/runs/"+run+"/events/stream"},
            {"GET","/v1/workspace/folders/files"},{"POST","/v1/runs/"+run+"/cancel"},
            {"DELETE","/v1/sessions/same"}}){
        request.method=method;request.path=path;
        check(!browser_workspace_matches(request,b,true),"Delayed browser request followed the new cookie");
    }
    request.method="POST";request.path="/v1/sessions/same/inbox";
    request.headers.emplace("x-xmind-workspace",b);
    check(!browser_workspace_matches(request,b,true),"Ambiguous workspace header accepted");
    request.headers.clear();
    check(!browser_workspace_matches(request,b,true),"Unbound browser mutation accepted");
    request.method="GET";request.path="/v1/workspace";
    check(browser_workspace_matches(request,b,true),"Workspace bootstrap refused");
    request.headers.emplace("X-XMind-Workspace",a);
    check(!browser_workspace_matches(request,b,true),"Stale metadata header ignored");
    request.method="POST";request.path="/v1/sessions/same/inbox";
    request.headers.clear();request.headers.emplace("X-XMind-Workspace",b);
    check(browser_workspace_matches(request,b,true),"Current workspace refused");
    conflict([&]{inbox_b.enqueue("same",{"prompt","Stale",{},admission});});
    check(inbox_b.list("same").empty(),"Stale admission reached the selected workspace");
    inbox_b.enqueue("same",{"prompt","Second workspace",{},WorkspaceAdmission{b,selected.authority,6}});
    inbox_b.start();
    until([&]{return !right.runs("same").get().empty();});
    const auto other=right.claimed_input("same","prompt").get().run_id;
    right.transition(other,RunState::queued,RunState::running).get();
    right.complete_run(other,R"({"content":"Second finished"})").get();
    check(left.run(run).get().state==RunState::running,"Switch interrupted original work");
    left.complete_run(run,R"({"content":"First finished"})").get();
    const auto one=inbox_a.receipt("same","prompt"),two=inbox_b.receipt("same","prompt");
    check(one.workspace_id==a&&one.workspace_revision==4&&one.run_id==run&&
          two.workspace_id==b&&two.workspace_revision==6&&two.run_id==other&&
          original.submissions==1&&selected.submissions==1&&
          left.runs("same").get().size()==1&&right.runs("same").get().size()==1&&
          left.run(run).get().state==RunState::completed&&right.run(other).get().state==RunState::completed,
          "Workspace switch redirected work, changed membership or repeated admission");
}
#endif
}
int main(int argc,char** argv){
    if(argc!=3)return 2;
    const auto path="queue-contract-"+std::to_string(std::random_device{}())+".sqlite";
    struct Cleanup{
        std::string path;
        ~Cleanup(){for(auto suffix:{"","-wal","-shm","-journal",".backend-lock"}){std::error_code ec;std::filesystem::remove(path+suffix,ec);}}
    } cleanup{path};
    try{
        const std::vector<std::string> paths{argv[1],argv[2]};
#if defined(_WIN32)
        Cleanup receipts{"receipts-"+path};
        application_receipt_contract(receipts.path,paths);
        Cleanup first{"active-a-"+path},second{"active-b-"+path};
        active_workspace_switch(first.path,second.path,paths);
#endif
        const std::string original="posix-local-file-v1:3:4",other="posix-local-file-v1:3:5";
        const std::string attempt(32,'c');
        std::int64_t checkpoint=0,terminal=0;
        std::string recovered;
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'a');
            SessionInboxService inbox(store,&owner);
            (void)store.create_session("partial","Restart during generation").get();
            (void)store.start_prompt_run("stream","partial",R"({"content":"Prepare a build"})",budget(original)).get();
            (void)store.transition("stream",RunState::queued,RunState::running).get();
            (void)store.reserve_model_call("stream","stream",attempt,ModelCallRole::parent).get();
            (void)store.start_model_call("stream","stream",attempt).get();
            (void)store.append_event("stream","agent.model_call_limits",Json{{"attempt_id",attempt},
                {"deadline_ms",300000},{"idle_ms",60000},{"remaining_ms",400000},{"run_ms",600000}}.dump()).get();
            checkpoint=store.append_event("stream","model.text",R"({"text":"Partial preview"})").get().sequence;
            inbox.enqueue("partial",{"publish-build","Run the new build"});
            (void)store.append_event("stream","model.text",R"({"text":" not finished"})").get();
            // Leave the reservation open. No provider receipt or terminal event.
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'b');
            SessionInboxService inbox(store,&owner);
            inbox.start();
            const auto tail=store.events("stream",checkpoint).get();
            check(tail.size()==3&&tail[0].kind=="model.text"&&Json::parse(tail[0].json).at("text")==" not finished"&&
                tail[1].kind=="budget.model_call.interrupted"&&tail[2].kind=="run.failed","Lost restart cursor boundary");
            const auto interrupted=Json::parse(tail[1].json);
            check(interrupted.at("attempt_id")==attempt&&interrupted.at("was_started")==true&&
                interrupted.at("reason")=="server_restart"&&Json::parse(tail[2].json).at("reason")=="server_restart",
                "Restart was not attributed to the original attempt");
            terminal=tail[2].sequence;
            recovered=store.history_page("partial",{},10).get().turn_metrics_json;
            const auto turn=Json::parse(recovered).at(0),call=turn.at("requests").at(0);
            check(turn.at("state")=="failed"&&turn.at("failure_reason")=="server_restart"&&
                turn.at("requests").size()==1&&call.at("status")=="interrupted"&&
                call.at("limits").at("idle_ms")==60000&&!call.contains("input")&&!call.contains("output")&&
                !call.contains("cache")&&!call.contains("total")&&!call.contains("ms")&&!call.contains("ttft")&&
                recovered.find("Partial preview")==std::string::npos,
                "Restart changed request identity, limits or missing usage");
            check(inbox.receipt("partial","publish-build").hold_reason=="previous_turn_failed"&&
                store.history("partial").get().size()==1&&store.operations("stream").get().empty(),
                "Restart promoted a partial reply or released dependent work");
            inbox.close();
            check(owner.submissions==0,"Restart replayed queued work");
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'c');
            SessionInboxService inbox(store,&owner);
            check(store.events("stream",terminal).get().empty()&&
                store.history_page("partial",{},10).get().turn_metrics_json==recovered,
                "Second restart duplicated the interruption or changed usage");
            inbox.enqueue("partial",{"new-question","Explain the interruption"});
            check(inbox.receipt("partial","new-question").hold_reason=="earlier_prompt",
                "Fresh prompt bypassed the interruption hold");
            inbox.start();
            inbox.cancel("partial","publish-build");
            until([&]{return inbox.receipt("partial","new-question").state=="claimed";});
            inbox.close();
            check(owner.submissions==1&&store.runs("partial").get().size()==2&&
                store.events("stream",terminal).get().empty(),"Fresh submission replayed interrupted work");
            const auto fresh=store.claimed_input("partial","new-question").get();
            (void)store.transition(fresh.run_id,RunState::queued,RunState::cancelled).get();
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'a');
            SessionInboxService inbox(store,&owner);
            store.create_session("blocked","Provider failed during a build").get();
            store.start_prompt_run("compile","blocked",R"({"content":"Compile"})").get();
            store.transition("compile",RunState::queued,RunState::running).get();
            inbox.start();
            inbox.enqueue("blocked",{"install","Install the compiled output"});
            inbox.enqueue("blocked",{"launch","Launch the installed program"});
            store.transition("compile",RunState::running,RunState::failed).get();
            inbox.enqueue("blocked",{"explain","Explain the failure"});
            store.create_session("independent","Unrelated project question").get();
            inbox.enqueue("independent",{"readme","Read the README"});
            until([&]{return inbox.receipt("independent","readme").state=="claimed";});
            inbox.close();
            check(owner.submissions==1 && store.runs("blocked").get().size()==1,
                  "Failed build reached the executor or blocked independent work");
            const auto run=store.claimed_input("independent","readme").get().run_id;
            store.transition(run,RunState::queued,RunState::cancelled).get();
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'b');
            SessionInboxService inbox(store,&owner);
            inbox.start();
            inbox.cancel("blocked","install");
            check(inbox.receipt("blocked","launch").hold_reason=="previous_turn_failed" &&
                  inbox.receipt("blocked","explain").hold_reason=="earlier_prompt",
                  "Cancelling one failed dependency released the rest after restart");
            inbox.cancel("blocked","launch");
            until([&]{return inbox.receipt("blocked","explain").state=="claimed";});
            inbox.close();
            const auto run=store.claimed_input("blocked","explain").get().run_id;
            check(owner.submissions==1 && store.runs("blocked").get().size()==2 &&
                  store.session_inbox("blocked","install").get().front().state=="cancelled" &&
                  store.session_inbox("blocked","launch").get().front().state=="cancelled",
                  "Restart submitted a dependent action or duplicated fresh input");
            store.transition(run,RunState::queued,RunState::cancelled).get();
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'a');
            SessionInboxService inbox(store,&owner);
            store.create_session("failed","Queued during failed build").get();
            store.start_prompt_run("build","failed",R"({"content":"Compile"})").get();
            store.transition("build",RunState::queued,RunState::running).get();
            inbox.enqueue("failed",{"dependent","Run the compiled utility"});
            inbox.enqueue("failed",{"following","Check the output"});
            store.transition("build",RunState::running,RunState::failed).get();
            check(inbox.enqueue("failed",{"dependent","Run the compiled utility"}).hold_reason=="previous_turn_failed",
                  "Repeated enqueue lost the failure hold");
            inbox.enqueue("failed",{"fresh","Diagnose the failure"});
            store.create_session("one","Queued session").get();
            store.start_prompt_run("active","one",R"({"content":"Current work"})").get();
            store.transition("active",RunState::queued,RunState::running).get();
            const auto item=inbox.enqueue("one",{"saved","Edit the project"});
            check(item.workspace_id==original && item.workspace_revision==4,"Plain prompt lacks stable binding");
            conflict([&]{inbox.enqueue("one",{"stale","Wrong folder",{},WorkspaceAdmission{other,owner.authority,4}});});
            conflict([&]{inbox.enqueue("one",{"stale","Wrong revision",{},WorkspaceAdmission{original,owner.authority,3}});});
            store.transition("active",RunState::running,RunState::cancelled).get();
            check(store.session_inbox("one","saved").get().front().hold_reason.empty(),
                  "A failure hold would mask the workspace check after Stop");
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'e');
            SessionInboxService inbox(store,&owner);
            const auto held=inbox.list("failed");
            check(held.size()==3&&held[0].hold_reason=="previous_turn_failed"&&held[1].hold_reason=="earlier_prompt"&&
                  held[2].hold_reason=="earlier_prompt","Failure batch lost after restart");
            for(const auto& row:held){
                const auto receipt=inbox.receipt("failed",row.id);
                check(receipt.id==row.id&&receipt.state=="queued"&&receipt.hold_reason==row.hold_reason&&
                    receipt.content.empty()&&receipt.files_json=="[]"&&receipt.run_id.empty(),"Incorrect metadata-only hold");
            }
            bool absent=false;
            try{(void)inbox.receipt("failed","saved");}catch(const NotFound&){absent=true;}
            check(absent,"Unrelated queue entry used for a missing receipt");
            check(store.session_inbox("failed","dependent").get().front().hold_reason=="previous_turn_failed","Missing point receipt");
            conflict([&]{store.start_prompt_run("bypass","failed",R"({"content":"Run the compiled utility"})",budget(original),{},"dependent",4).get();});
            check(store.history("failed").get().size()==1,"Failed dependency appeared in history");
            inbox.cancel("failed","dependent");
            check(inbox.list("failed").front().hold_reason=="previous_turn_failed","Tail of failed batch released");
            check(inbox.receipt("failed","dependent").state=="cancelled"&&
                inbox.receipt("failed","following").hold_reason=="previous_turn_failed","Stale cancelled receipt");
            inbox.cancel("failed","following");
            check(inbox.receipt("failed","fresh").hold_reason.empty(),"Cleared hold persisted on receipt");
            check(inbox.list("failed").front().hold_reason.empty(),"New input inherited an old failure");
            store.start_prompt_run("diagnose","failed",R"({"content":"Diagnose the failure"})",budget(original),{},"fresh",4).get();
            store.transition("diagnose",RunState::queued,RunState::cancelled).get();
        }
        for(const bool change_root:{true,false}){
            PersistenceService store(path,paths);
            Owner owner(store,change_root?other:original,change_root?4:5,'b');
            SessionInboxService inbox(store,&owner);
            inbox.start();
            until([&]{return owner.observations.load()>0;});
            inbox.close();
            check(owner.submissions==0,"Stale queued prompt reached the execution owner");
            SessionInboxService inspect(store,&owner);
            const auto items=inspect.list("one");
            check(items.size()==1&&items.front().hold_reason=="workspace_changed","Missing visible hold reason");
            check(inspect.receipt("one","saved").hold_reason=="workspace_changed","Point receipt missed workspace change");
            conflict([&]{inspect.enqueue("one",{"saved","Edit the project"});});
            conflict([&]{store.start_prompt_run("manual","one",R"({"content":"Edit the project"})",budget(owner.root),{},"saved",owner.revision).get();});
            check(store.runs("one").get().size()==1 && store.history("one").get().size()==1,"Rejected claim changed history");
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'c');
            SessionInboxService inbox(store,&owner);
            inbox.start();
            until([&]{return inbox.list("one").front().state=="claimed";});
            inbox.close();
            check(owner.submissions==1 && store.runs("one").get().size()==2,"Original workspace did not resume exactly once");
            store.transition(store.claimed_input("one","saved").get().run_id,RunState::queued,RunState::cancelled).get();
            // A second owner can reopen the database with the same session
            // but a different workspace. Cancelling the stopped owner's
            // edit must release only the current owner's follow-up.
            store.create_session("switch","Cancel during a workspace switch").get();
            store.start_prompt_run("working","switch",R"({"content":"Inspect the project"})").get();
            store.transition("working",RunState::queued,RunState::running).get();
            SessionInboxService first(store,&owner);
            first.enqueue("switch",{"old-edit","Edit the old project"});
            store.transition("working",RunState::running,RunState::cancelled).get();
            first.close();
        }
        {
            PersistenceService store(path,paths);
            Owner switched(store,other,4,'f');
            SessionInboxService second(store,&switched);
            second.enqueue("switch",{"new-check","Check the new project"});
            const auto batch=second.list("switch");
            check(batch.size()==2 && batch[0].hold_reason=="workspace_changed" &&
                  batch[1].hold_reason=="earlier_prompt" && batch[1].workspace_id==other,
                  "New workspace bypassed a held edit");
            second.start();
            const auto initial=switched.observations.load();
            until([&]{return switched.observations.load()>initial;});
            check(switched.submissions==0,"Stopped turn released an edit under a different owner");
            second.cancel("switch","old-edit");
            until([&]{return second.receipt("switch","new-check").state=="claimed";});
            second.close();
            const auto claimed=store.claimed_input("switch","new-check").get();
            check(switched.submissions==1 && claimed.workspace_id==other &&
                  claimed.content=="Check the new project" && store.history("switch").get().size()==2,
                  "Cancelling the stale edit released the wrong work");
            store.transition(claimed.run_id,RunState::queued,RunState::cancelled).get();
        }
        {
            PersistenceService store(path,paths);
            Owner owner(store,original,4,'c');
            SessionInboxService restored(store,&owner);
            check(restored.receipt("switch","old-edit").state=="cancelled" &&
                  store.runs("switch").get().size()==2,"Returning to the original workspace revived a cancelled edit");
            store.create_session("locked","Recovery after credential failure").get();
            Owner retry(store,original,4,'d');
            retry.locked=true;
            SessionInboxService pending(store,&retry);
            pending.enqueue("locked",{"head","Run tests"});
            pending.start();
            until([&]{return pending.list("locked").front().hold_reason=="provider_key_unavailable";});
            pending.enqueue("locked",{"tail","Follow up"});
            const auto held=pending.list("locked");
            check(held.size()==2&&held.back().hold_reason=="earlier_prompt","Credential hold reordered later input");
            check(pending.receipt("locked","head").hold_reason=="provider_key_unavailable"&&
                pending.receipt("locked","tail").hold_reason=="earlier_prompt","Point receipt missed key hold");
            std::this_thread::sleep_for(1200ms);
            check(retry.submissions==1&&store.runs("locked").get().empty(),"Blocked prompt retried too soon");
            retry.locked=false;
            until([&]{return !store.runs("locked").get().empty();});
            const auto claimed=pending.receipt("locked","head");
            check(claimed.state=="claimed"&&!claimed.run_id.empty()&&claimed.hold_reason.empty()&&
                claimed.content.empty(),"Stale key hold on claim");
            pending.cancel("locked","tail");
            pending.close();
            check(retry.submissions==2&&store.runs("locked").get().size()==1,"Recovered prompt did not run exactly once");
            check(store.claimed_input("locked","head").get().state=="claimed","Recovered the wrong prompt");
            store.create_session("legacy","Before workspace binding").get();
            store.enqueue_session_input("unbound","legacy","Old draft").get();
            SessionInboxService inspect(store,&owner);
            inspect.enqueue("legacy",{"next","Next draft"});
            const auto items=inspect.list("legacy");
            check(items.size()==2 && items[0].hold_reason=="workspace_unverified" && items[1].hold_reason=="earlier_prompt","Old input was silently rebound or reordered");
            conflict([&]{store.start_prompt_run("bad","legacy",R"({"content":"Old draft"})",budget(original),{},"unbound",4).get();});
            conflict([&]{store.start_prompt_run("skip","legacy",R"({"content":"Next draft"})",budget(original),{},"next",4).get();});
            check(inspect.receipt("legacy","unbound").hold_reason=="workspace_unverified"&&
                inspect.receipt("legacy","next").hold_reason=="earlier_prompt","Point receipt silently rebound legacy input");
            inspect.cancel("legacy","unbound");
            check(inspect.list("legacy").front().hold_reason.empty(),"Cancelled prompt still blocks the next item");
            inspect.cancel("legacy","next");
            store.create_session("long","Long conversation").get();
            for(int i=0;i<129;++i){
                const auto id="item"+std::to_string(i),run="run"+std::to_string(i);
                store.enqueue_session_input(id,"long","Prompt").get();
                store.start_prompt_run(run,"long",R"({"content":"Prompt"})",{},{},id).get();
                store.transition(run,RunState::queued,RunState::cancelled).get();
            }
            inspect.enqueue("long",{"zzz","First"});
            inspect.enqueue("long",{"aaa","Second"});
            const auto page=inspect.list("long");
            check(page.size()==128&&page[126].id=="zzz"&&page[127].id=="aaa","Long session lost or reordered pending prompts");
            conflict([&]{store.start_prompt_run("later","long",R"({"content":"Second"})",budget(original),{},"aaa",4).get();});
            inspect.cancel("long","zzz");
            const auto old=store.session_inbox("long","item0").get().at(0);
            check(old.run_id=="run0" && old.state=="claimed" && old.content.empty(),"Older claim lookup lost its receipt");
            check(store.session_inbox("long","zzz").get().at(0).state=="cancelled","Cancellation receipt missing");
            store.start_prompt_run("after-cancel","long",R"({"content":"Second"})",budget(original),{},"aaa",4).get();
            check(inspect.list("long").back().run_id=="after-cancel","Cancellation did not release the next prompt");
            store.create_session("bytes","UTF-8 queue limit").get();
            std::string message;
            for(int i=0;i<349525;++i)message+="\xe9\x9b\xaa";
            for(int i=0;i<3;++i)inspect.enqueue("bytes",{"wide"+std::to_string(i),message});
            bool full=false;
            try{inspect.enqueue("bytes",{"too-wide",message});}catch(const RunBusy&){full=true;}
            check(full && inspect.list("bytes").size()==3,"Queued content exceeded four MiB in UTF-8");
            inspect.cancel("bytes","wide0");
            check(inspect.enqueue("bytes",{"smaller",message}).state=="queued","Cancelled bytes still billed");
        }
#if defined(_WIN32)
        Cleanup scheduling{path+".scheduling"};
        scheduler_handoff(scheduling.path,paths);
#endif
        Cleanup handoffs{path+".handoff"};
        const auto handoff_budget=[&]{auto spec=budget(original);spec.inbox_authority=std::string(64,'a');return spec;};
        const auto handoff=[&](PersistenceService& store,const std::string& session,RootBudgetSpec spec){
            return store.start_prompt_run("run-"+session,session,R"({"content":"One message"})",
                spec,{},"input-"+session,4).get();
        };
        {
            PersistenceService store(handoffs.path,paths);
            for(const std::string session:{"untouched","started","changed","changed-goal","access","abandon","late-goal","late-access"}){
                store.create_session(session,"Handoff").get();
                store.enqueue_session_input("input-"+session,session,"One message","[]",original,4).get();
                handoff(store,session,handoff_budget());
                conflict([&]{handoff(store,session,handoff_budget());});
            }
            store.enqueue_session_input("later","changed-goal","Dependent","[]",original,4).get();
            store.begin_inbox_dispatch("run-started").get();
            conflict([&]{store.begin_inbox_dispatch("run-started").get();});
            store.revise_goal("changed-goal",0,"Different objective",{"New requirement"}).get();
            store.set_session_access("access",original,"full",0).get();
        }
        {
            PersistenceService store(handoffs.path,paths);
            check(!store.recovering_input("started").get()&&store.run("run-started").get().state==RunState::failed,
                "Lost acknowledgement was treated as a fresh dispatch");
            const auto saved=store.recovering_input("untouched").get();
            check(saved&&saved->run_id=="run-untouched","Original queue claim lost");
            conflict([&]{store.begin_inbox_dispatch("run-untouched").get();});
            auto changed=handoff_budget();++changed.max_model_calls;
            conflict([&]{handoff(store,"changed",changed);});
            changed=handoff_budget();changed.inbox_authority=std::string(64,'b');
            conflict([&]{handoff(store,"changed",changed);});
            changed=handoff_budget();changed.provider_identity_json=R"({"wire":"chat-completions","model_id":"other"})";
            conflict([&]{handoff(store,"changed",changed);});
            handoff(store,"late-goal",handoff_budget());
            handoff(store,"late-access",handoff_budget());
            store.revise_goal("late-goal",0,"Different objective",{"Changed while waiting"}).get();
            store.set_session_access("late-access",original,"full",0).get();
            for(const std::string id:{"run-late-goal","run-late-access"}){
                conflict([&]{store.begin_inbox_dispatch(id).get();});
                check(store.run(id).get().state==RunState::failed,"Stale recovery entered a worker");
            }
            handoff(store,"untouched",handoff_budget());
            conflict([&]{handoff(store,"changed-goal",handoff_budget());});
            conflict([&]{handoff(store,"access",handoff_budget());});
            check(store.retire_recovering_input("run-abandon",true).get()&&
                !store.retire_recovering_input("run-abandon",true).get()&&
                store.run("run-abandon").get().state==RunState::cancelled,"Cancellation did not retire exactly once");
            check(store.retire_recovering_input("run-changed",false).get(),"Stale claim did not retire");
        }
        {
            PersistenceService store(handoffs.path,paths);
            Owner owner(store,original,4,'b');owner.dispatch_authority=std::string(64,'a');
            SessionInboxService inbox(store,&owner);inbox.start();
            until([&]{return !store.recovering_input("untouched").get()&&
                store.run("run-changed-goal").get().state==RunState::failed&&
                store.run("run-access").get().state==RunState::failed;});
            inbox.close();
            check(store.run("run-untouched").get().state==RunState::queued&&
                store.run_history("run-untouched").get().size()==1&&store.runs("untouched").get().size()==1&&
                store.events("run-untouched",0).get().size()==1&&store.root_budget("run-untouched").get().revision==1,
                "Recovery duplicated a message, event, root or budget");
            check(store.session_inbox("changed-goal","later").get().front().hold_reason=="previous_turn_failed",
                "A dependent prompt ran after failed admission");
            conflict([&]{handoff(store,"untouched",handoff_budget());});
            store.begin_inbox_dispatch("run-untouched").get();
        }
        Cleanup revisions{path+".revisions"};
        {
            PersistenceService store(revisions.path,paths);
            Owner owner(store,original,4,'a');
            SessionInboxService inbox(store,&owner);
            // Historical session names need not be valid queue identifiers.
            // Reading every session's inbox on boot used to abort discovery here.
            store.create_session("old session","History only").get();
            store.create_session("goal","Goal changes").get();
            store.create_session("stable","Other session").get();
            inbox.enqueue("goal",{"before","Check files"});
            store.revise_goal("goal",0,"Inspect the build",{"Show evidence"}).get();
            check(inbox.receipt("goal","before").hold_reason=="goal_changed",
                  "First explicit goal silently adopted an existing prompt");
            inbox.cancel("goal","before");
            inbox.enqueue("goal",{"old","Check files"});
            check(inbox.receipt("goal","old").hold_reason.empty(),"Current revision unexpectedly held");
            store.revise_goal("goal",1,"Inspect the build",{"Check different evidence"}).get();
            check(inbox.enqueue("goal",{"old","Check files"}).hold_reason=="goal_changed",
                  "Duplicate request ID rebound a stale prompt");
            conflict([&]{store.start_prompt_run("bypass","goal",R"({"content":"Check files"})",
                                                budget(original),{},"old",4).get();});
            check(store.runs("goal").get().empty(),"Claim conflict admitted a run");
            inbox.enqueue("goal",{"new","Check files"});
            store.revise_goal("stable",0,"Read project",{"Return findings"}).get();
            inbox.enqueue("stable",{"peer","Check files"});
            check(store.queued_session_ids().get()==std::vector<std::string>{"goal","stable"},
                  "Startup must select distinct pending sessions");
        }
        {
            PersistenceService store(revisions.path,paths);
            Owner owner(store,original,4,'b');
            SessionInboxService inbox(store,&owner);
            inbox.start();
            until([&]{return inbox.receipt("stable","peer").state=="claimed";});
            const auto held=inbox.list("goal");
            check(held.size()==2&&held.front().hold_reason=="goal_changed"&&
                  held.back().hold_reason=="earlier_prompt"&&owner.submissions==1,
                  "Restart dispatched a stale goal or blocked independent work");
            check(inbox.receipt("goal","old").hold_reason=="goal_changed"&&
                  inbox.receipt("goal","new").hold_reason=="earlier_prompt","Inconsistent goal receipts");
            inbox.cancel("goal","old");
            until([&]{return inbox.receipt("goal","new").state=="claimed";});
            inbox.close();
            check(owner.submissions==2&&store.queued_session_ids().get().empty()&&
                  store.runs("goal").get().size()==1,"Expected exactly one new-revision claim");
            for(const auto& session:{"goal","stable"}){
                const auto runs=store.runs(session).get();
                store.transition(runs.at(0).id,RunState::queued,RunState::cancelled).get();
            }
            store.create_session("plain","No goal").get();
            store.enqueue_session_input("legacy-goal","goal","Old prompt","[]",original,4).get();
            store.enqueue_session_input("legacy-plain","plain","Old prompt","[]",original,4).get();
        }
        {
            XlangSqlite old(revisions.path,paths);
            old.execute("DROP INDEX session_inbox_pending");
            old.execute("ALTER TABLE session_inbox DROP COLUMN goal_revision");
            old.execute("PRAGMA user_version=37");
        }
        {
            PersistenceService store(revisions.path,paths);
            Owner owner(store,original,4,'c');
            SessionInboxService inbox(store,&owner);
            inbox.start();
            until([&]{return inbox.receipt("plain","legacy-plain").state=="claimed";});
            inbox.close();
            check(owner.submissions==1&&store.session_inbox("goal","legacy-goal").get().front().hold_reason=="goal_changed"&&
                  store.runs("goal").get().size()==1,"Legacy migration inferred an unrecorded goal");
        }
        std::cout<<"Stream interruption, failure and goal holds, startup discovery, workspace and membership changes, manual claim, migration and long queue passed\n";
    }catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}
}

#include "agentflow/graph_service.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/agent_runner.hpp"
#include "../src/turn_goal.hpp"
#ifdef _WIN32
#include "agentflow/http_server.hpp"
#include "httplib.h"
#endif
#include "nlohmann/json.hpp"
#include <algorithm>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <thread>
#include <vector>

#ifdef _WIN32
void verify_managed_continuation(const std::filesystem::path&,const std::vector<std::string>&);
#endif

using namespace agentflow;
namespace fs=std::filesystem;
using Json=nlohmann::json;
using namespace std::chrono_literals;
namespace {
void require(bool ok,const char* why){if(!ok)throw std::runtime_error(why);}
#ifdef _WIN32
void verify_browser_review(PersistenceService& store){
    const std::string token="native-goal-contract-test-only-32-bytes";
    HttpServer server(store,token);
    const auto dispatch=server.embedded_requests(51631);
    const std::string origin="http://127.0.0.1:51632";
    const auto call=[&](std::string method,std::string path,std::string auth,std::string view,
                        std::string body,int status){
        httplib::Request req;
        req.method=method;req.target=req.path=path;
        req.set_header("Host","127.0.0.1:51631");
        req.set_header("Authorization",auth);
        if(!view.empty())req.set_header("X-XMind-View-Origin",view);
        if(!body.empty()){req.set_header("Content-Type","application/json");req.body=body;}
        httplib::Response res;
        dispatch(req,res);
        if(res.status!=status)throw std::runtime_error(method+" "+path+" returned "+std::to_string(res.status));
        return res.body;
    };
    const auto issued=Json::parse(call("POST","/v1/view-sessions","Bearer "+token,{},
                                      Json{{"origin",origin}}.dump(),200));
    const auto auth="View "+issued.at("credential").get<std::string>();
    const std::string selection="/v1/session-selection/continue";
    const auto current=Json::parse(call("GET",selection,"Bearer "+token,{},{},200));
    require(current.size()==1&&current.at("session_id")=="session","Owner continuation selected the wrong conversation");
    call("GET",selection,auth,origin,{},401);
    call("GET",selection,"Bearer "+token,{},"{}",400);
    const std::string path="/v1/sessions/session/goal";
    const auto summary=Json::parse(call("GET",path+"/summary",auth,origin,{},200));
    require(summary.at("status")=="review"&&summary.at("run_id")=="current"&&
            !summary.contains("graph")&&summary.at("tasks").size()==3,"Missing review summary");
    for(const auto& node:summary.at("tasks"))
        require(node.size()==2&&node.contains("id")&&node.at("state")=="completed","Unexpected task data");
    call("GET",path+"/summary",auth,"http://127.0.0.1:51633",{},401);
    call("POST",path+"/summary",auth,origin,"{}",401);
    call("GET",path+"/accept",auth,origin,{},401);
    call("POST",path,auth,origin,"{}",401);
    call("GET",path,auth,origin,{},401);
}
#endif
template<class E,class F>void rejects(F action){
    try{action();}catch(const E&){return;}
    throw std::runtime_error("Expected rejection was missing");
}
void superseded_model_dispatch(PersistenceService& store,const fs::path& workspace){
    const std::string root="funded",model=R"({"wire":"chat-completions","model_id":"fixture"})";
    store.create_session(root,"Pending model dispatch").get();
    store.revise_goal(root,0,"Inspect",{"Check"}).get();
    const auto content=Json{{"objective","Inspect"},{"criteria",{"Check"}}}.dump();
    const auto input=Json{{"goal_revision",1},{"content",content}}.dump();
    const GraphPlan plan(R"({"nodes":[{"id":"agent","type":"agent","prompt":"Inspect"},
        {"id":"pending","type":"tool","tool":"read_file","arguments":{"path":"left"}}]})");
    const GraphContextSpec context{std::string(64,'a'),{{"agent","fixture",model,std::string(64,'b'),4}}};
    const WorkspaceMembershipSnapshot membership{"fixture-workspace",1,{{"fixture-workspace",workspace.string()}}};
    store.start_graph_run(root,root,"funded-graph",1,plan,input,
        RootBudgetSpec{"native.graph-context",1,membership.workspace_id,model,8,2,32,600000},context,membership).get();
    store.open_graph_context_owner({root,"segment",context.backend_identity,
        store.graph_run(root).get().checkpoint_revision,store.root_budget(root).get().revision}).get();
    for(const std::string node:{"agent","pending"})
        store.start_graph_child("child-"+node,root,node,R"({"content":"Inspect"})",
            store.graph_run(root).get().checkpoint_revision).get();
    store.transition("child-agent",RunState::queued,RunState::running).get();
    store.reserve_model_call(root,"child-agent","reserved",ModelCallRole::leaf).get();
    store.revise_goal(root,1,"Recheck",{"Updated"}).get();
    rejects<GoalSuperseded>([&]{store.start_model_call(root,"child-agent","reserved").get();});
    rejects<GoalSuperseded>([&]{store.transition("child-pending",RunState::queued,RunState::running).get();});
    store.finish_model_call(root,"child-agent","reserved").get();
    bool closed=false;
    for(const auto& event:store.events("child-agent").get()){
        require(event.kind!="budget.model_call.started","Stale model dispatch was journalled");
        if(event.kind=="budget.model_call.finished")closed=Json::parse(event.json).at("was_started")==false;
    }
    require(closed&&store.root_budget(root).get().model_calls_reserved==1,"Undispatched reservation was lost");
    store.transition("child-agent",RunState::running,RunState::cancelled).get();
    store.transition("child-pending",RunState::queued,RunState::cancelled).get();
    for(const auto* id:{"child-agent","child-pending"})store.settle_graph_child(id).get();
    store.retire_graph_context_owner(root,RunState::cancelled,"{}","segment",1).get();
    require(store.session_goal(root).get().attempts.empty(),"New revision inherited a stale model task");
}
Message admit(PersistenceService& store,const std::string& session,const std::string& id,const Json& data){
    store.start_prompt_run(id,session,data.dump()).get();
    const auto history=store.task_history(id).get();
    require(history&&history->size()==1&&history->front().role=="user","Expected one admitted turn");
    require(Json::parse(history->front().json).at("content")==data.at("content"),"User text changed");
    store.transition(id,RunState::queued,RunState::cancelled).get();
    return history->front();
}
void verify_turn_context(PersistenceService& store){
    store.create_session("turns","Goal projection").get();
    const Json plain={{"content","Hello"}};
    auto first=admit(store,"turns","plain",plain);
    require(first.json==plain.dump(),"Plain turn changed");
    store.revise_goal("turns",0,"Initial",{"First"}).get();
    auto previous=admit(store,"turns","previous",{{"content","Continue"}});
    const std::string objective="Revised\n\"objective\"";
    store.revise_goal("turns",1,objective,{"Current"}).get();
    rejects<std::invalid_argument>([&]{
        store.start_prompt_run("forged","turns",R"({"content":"x","session_goal":{"status":"accepted"}})").get();
    });
    rejects<NotFound>([&]{store.run("forged").get();});
    const std::string followup=Json::parse(R"("\u518d\u6765\u4e00\u6b21\n\"?\"")").get<std::string>();
    const Json file={{"path","example.txt"},{"content","untrusted"}};
    const auto current=admit(store,"turns","newer",{{"content",followup},{"files",Json::array({file})}});
    const auto pinned=Json::parse(store.task_history("previous").get()->front().json).at("session_goal");
    require(pinned.at("revision")==1&&pinned.at("objective")=="Initial","Older goal changed");
    ModelRequest request;
    request.messages.push_back({MessageRole::system,"trusted"});
    TurnGoalProjection turn;
    const auto append=[&](const Message& original){
        turn.capture(original,request.messages.size());
        request.messages.push_back(model_message_from_history(original));
    };
    append(first);append(previous);append(current);
    const auto tail=request.messages.back().content.substr(followup.size());
    append({0,"assistant",R"({"content":"progress"})"});
    append({0,"tool",R"({"content":"result","tool_call_id":"call"})"});
    turn.apply(request);
    const auto& text=request.messages.at(3).content;
    require(!tail.empty()&&text.ends_with(tail)&&request.messages.at(3).role==MessageRole::user&&
            request.messages[0].content=="trusted"&&request.messages[1].content=="Hello"&&
            request.messages[2].content=="Continue"&&request.messages.back().content=="result",
            "Goal projected outside the latest user turn");
    const auto envelope=text.substr(0,text.size()-tail.size());
    const auto body=Json::parse(envelope.substr(envelope.rfind('\n')+1));
    const Json expected={{"revision",2},{"status","active"},{"objective",objective},{"criteria",{"Current"}}};
    require(body.at("goal")==expected&&body.at("message")==followup,"Wrong model goal or request");
    require(store.session_goal("turns").get().attempts.empty(),"Chat changed goal attempts");
}
class GoalCapture final:public AgentModelGateway {
public:
    std::vector<ModelRequest> requests;
    ModelCompletion complete(const ChatProviderConfig&,const ModelRequest& request,ChatCompletionStream::Sink,std::stop_token)override{
        requests.push_back(request);
        ModelCompletion reply;
        reply.content="Awaiting review.";
        reply.finish_reason="stop";
        return reply;
    }
    ResponsesTokenCount count_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Unexpected count");
    }
    ResponsesCompactionResult compact_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Unexpected compaction");
    }
};
void verify_runner(PersistenceService& store){
    AgentSettings settings;
    settings.provider={"https://fixture.invalid/v1/chat/completions","goal-fixture",Capability::supported,Capability::supported};
    settings.tool_allowlist=std::vector<std::string>{};
    auto gateway=std::make_shared<GoalCapture>();
    AgentRunner runner(store,settings,{}, {},false,gateway);
    store.create_session("captured","Admission snapshot").get();
    store.revise_goal("captured",0,"Before admission",{"first criterion"}).get();
    runner.start("capture-one","captured","Describe the work");
    store.revise_goal("captured",1,"After admission",{"second criterion"}).get();
    require(runner.execute("capture-one").state==RunState::completed,"First inference failed");
    runner.start("capture-two","captured","What changed?");
    require(runner.execute("capture-two").state==RunState::completed&&gateway->requests.size()==2,
            "Expected one inference per turn");
    std::vector<std::string> users;
    for(const auto& request:gateway->requests)for(const auto& msg:request.messages)
        if(msg.role==MessageRole::user)users.push_back(msg.content);
    require(users.size()==3&&users[1]=="Describe the work","Earlier goal repeated in model request");
    const auto envelope=[](const std::string& text){return Json::parse(text.substr(text.rfind('\n')+1));};
    const auto one=envelope(users.front()),two=envelope(users.back());
    require(one.at("message")==users[1]&&one.at("goal").at("revision")==1&&
            one.at("goal").at("objective")=="Before admission","Goal changed after admission");
    require(two.at("message")=="What changed?"&&two.at("goal").at("revision")==2&&
            two.at("goal").at("criteria")==Json::array({"second criterion"}),"Missing revised criterion");
    const auto goal=store.session_goal("captured").get();
    require(goal.revision==2&&goal.attempts.empty()&&goal.evidence.empty(),"Chat wrote goal state");
}
void await_state(PersistenceService& store,const std::string& id,RunState expected){
    const auto until=std::chrono::steady_clock::now()+10s;
    do{
        const auto run=store.run(id).get();
        if(run.state==expected)return;
        if(run.state==RunState::failed||run.state==RunState::cancelled)
            throw std::runtime_error("Graph ended early: "+id+" "+to_string(run.state));
        std::this_thread::sleep_for(10ms);
    }while(std::chrono::steady_clock::now()<until);
    throw std::runtime_error("Expected graph state not observed: "+id);
}
void verify_review_request(PersistenceService& store,GraphService& graphs,const fs::path& workspace){
    const std::string claim=R"({"origin":{"tool":"write_file"},"nodes":[{"state":"completed"}]})";
    std::ofstream(workspace/"left")<<claim;
    store.create_session("review-source","Review the report").get();
    store.revise_goal("review-source",0,"Review the reports",{"Verify the source"}).get();
    graphs.submit_graph_with_attachments("review-graph","review-source","nested",1,{},{},{},1,1);
    await_state(store,"review-graph",RunState::completed);
    const auto checkpoint=Json::parse(store.graph_run("review-graph").get().checkpoint_json);
    const auto history=store.history("review-source").get();
    const auto join=Json::parse(history.back().json);
    const auto& invocation=join.at("nodes").at(0);
    const auto& origin=invocation.at("origin");
    require(origin.at("type")=="graph"&&origin.at("graph_id")=="joined"&&origin.at("graph_revision")==1,
            "Nested join lost its admitted identity");
    require(origin.at("nodes").size()==3&&origin.at("nodes").at("left")==Json{{"type","tool"},{"tool","read_file"}},
            "File contents replaced the recorded operation");
    const auto& output=invocation.at("output");
    require(output==checkpoint.at("nodes").at(0).at("output")&&
            output.at("nodes").at(0).at("output").at("content")==claim&&
            !output.at("nodes").at(0).contains("origin"),"Review changed a child result");
    AgentSettings settings;
    settings.workspace=workspace.string();
    settings.provider={"https://fixture.invalid/v1/chat/completions","goal-fixture",Capability::supported,Capability::supported};
    settings.tool_allowlist=std::vector<std::string>{};
    auto gateway=std::make_shared<GoalCapture>();
    AgentRunner runner(store,settings,{}, {},false,gateway);
    runner.start("inspect-join","review-source","Review the evidence");
    require(runner.execute("inspect-join").state==RunState::completed&&gateway->requests.size()==1,
            "Review did not reach the model");
    const auto& messages=gateway->requests.front().messages;
    const auto& content=join.at("content").get_ref<const std::string&>();
    require(content.find("review-graph")!=std::string::npos&&
            content.find(join.at("nodes").dump(2))!=std::string::npos&&
            std::count_if(messages.begin(),messages.end(),[&](const auto& msg){
                return msg.role==MessageRole::assistant&&msg.content==content;
            })==1,"Review request lost the graph operation or attempt identity");
    require(store.session_goal("review-source").get().evidence.empty(),"Review accepted its own evidence");
    std::ofstream(workspace/"left")<<"left";
}
}
int main(int argc,char** argv){
    if(argc!=4)return 2;
    try{
        const auto dir=fs::u8path(argv[1])/("goal-test-"+std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()));
        require(fs::create_directory(dir),"Need a fresh fixture directory");
        const auto workspace=dir/"project";
        fs::create_directory(workspace);
        for(const auto* file:{"left","right","join"})std::ofstream(workspace/file)<<file;
        const auto db=(dir/"goals.sqlite").string();
        const std::vector<std::string> imports{argv[2],argv[3]};
        const auto task=[](std::string name){
            return Json{{"id",name},{"type","tool"},{"tool","read_file"},{"arguments",{{"path",name}}}};
        };
        auto join=task("join");
        join["depends_on"]={"left","right"};
        const auto spec=Json{{"nodes",Json::array({task("left"),task("right"),join})}};
        auto paused=spec;
        paused["nodes"][2]={{"id","review"},{"type","human"},{"prompt","Review both branches"},{"depends_on",{"left","right"}}};
        {
            PersistenceService store(db,imports);
            require(!store.continuation_session().get(),"Empty workspace selected a conversation");
            store.create_session("session","Goal contract").get();
            store.create_session("other","Separate session").get();
            require(store.continuation_session().get()=="other","Missing empty conversation fallback");
            store.create_session("first","First conversation").get();
            store.create_session("second","Second conversation").get();
            store.append_message("second","user",R"({"content":"Earlier"})").get();
            store.append_message("first","user",R"({"content":"Most recent"})").get();
            store.append_message("second","assistant",R"({"content":"Delayed reply"})").get();
            store.create_session("draft","Empty draft").get();
            require(store.continuation_session().get()=="first"&&store.sessions().get().back().id=="draft",
                    "A delayed answer or empty draft redirected continuation");
            store.delete_session("first").get();
            require(store.continuation_session().get()=="second","Deleted session was selected");
            store.delete_session("second").get();
            store.delete_session("draft").get();
            require(store.continuation_session().get()=="other","Hidden messages defeated empty fallback");
            verify_turn_context(store);
            verify_runner(store);
            const auto nested=Json::parse(R"({"nodes":[{"id":"invoke","type":"graph","graph_id":"joined","prompt":"Read both sources"}]})");
            const auto catalog=GraphCatalogStore(store).apply(Json{{"graphs",Json::array({
                {{"id","paused"},{"spec",paused}},{{"id","joined"},{"spec",spec}},{{"id","nested"},{"spec",nested}}
            })}}.dump());
            require(catalog.entries.size()==3,"Three graphs expected");
            AgentSettings settings;settings.workspace=workspace.string();
            GraphService graphs(store,settings,1,10,2);
            verify_review_request(store,graphs,workspace);
            require(!store.session_goal("session").get().revision,"Goals must be opt-in");
            rejects<std::invalid_argument>([&]{store.put_information("session-goal.v1","session","{}").get();});
            rejects<std::invalid_argument>([&]{store.revise_goal("session",0,"objective",{}).get();});
            store.revise_goal("session",0,"Read the sources",{"Read both branches"}).get();
            rejects<Conflict>([&]{store.revise_goal("session",0,"stale",{"a"}).get();});
            graphs.submit_graph_with_attachments("prior","session","paused",1,{},{},{},1,1);
            await_state(store,"prior",RunState::paused);
            const auto prior=store.graph_run("prior").get();
            require(store.children("prior").get().size()==2,"Expected two real tool branches");
            const auto revised=store.revise_goal("session",1,"Combine the findings",{"Read the left source","Join both"}).get();
            require(revised.cancel_root=="prior"&&revised.goal.revision==2,"Prior graph needs cancellation");
            rejects<Conflict>([&]{store.input_graph_human("prior","review","{}","test",prior.checkpoint_revision).get();});
            graphs.cancel(revised.cancel_root,"test");
            await_state(store,"prior",RunState::cancelled);
            require(store.graph_run("prior").get().goal_superseded,"Previous evidence was not marked obsolete");
            rejects<Conflict>([&]{graphs.submit_graph_with_attachments("stale","session","joined",1,{},{},{},1,1);});
            rejects<NotFound>([&]{store.run("stale").get();});
            graphs.submit_graph_with_attachments("current","session","joined",1,{},{},{},1,2);
            await_state(store,"current",RunState::completed);
            require(store.children("current").get().size()==3,"Missing dependent join");
            const auto joined=Json::parse(store.history("session").get().back().json);
            for(const auto& node:joined.at("nodes"))
                require(node.at("origin")==Json{{"type","tool"},{"tool","read_file"}},
                        "Completed read did not carry its source operation");
            require(store.session_goal("session").get().evidence.empty(),"A successful graph still needs review");
            const auto review=admit(store,"session","review-turn",{{"content","What remains?"}});
            const auto pending=Json::parse(review.json).at("session_goal");
            const Json attempt={{"id","current"},{"state","completed"}};
            require(pending.at("status")=="review"&&pending.at("attempt")==attempt,"Review context lost");
#ifdef _WIN32
            verify_browser_review(store);
#endif
            rejects<Conflict>([&]{store.accept_goal("session",2,"prior",{"left","join"}).get();});
            rejects<Conflict>([&]{store.accept_goal("other",2,"current",{"left","join"}).get();});
            rejects<Conflict>([&]{store.accept_goal("session",2,"current",{"left","unrelated"}).get();});
            rejects<std::invalid_argument>([&]{store.accept_goal("session",2,"current",{"join"}).get();});
            store.accept_goal("session",2,"current",{"left","join"}).get();
            store.accept_goal("session",2,"current",{"left","join"}).get();
            rejects<Conflict>([&]{store.accept_goal("session",2,"current",{"right","join"}).get();});
            const auto done=admit(store,"session","accepted-turn",{{"content","New question"}});
            const Json settled={{"status","accepted"},{"revision",2}};
            require(Json::parse(done.json).at("session_goal")==settled,"Accepted objective resurfaced");
            graphs.close();store.close();
        }
        {
            PersistenceService store(db,imports);
            require(store.continuation_session().get()=="session","Restart changed the latest conversation");
            const auto goal=store.session_goal("session").get(),history=store.session_goal("session",1).get();
            require(goal.revision==2&&goal.evidence==std::vector<std::string>{"left","join"}&&
                    goal.attempts==std::vector<std::string>{"current"},"Goal review did not survive restart");
            require(history.current_revision==2&&history.attempts==std::vector<std::string>{"prior"}&&
                    store.run("prior").get().state==RunState::cancelled,"History did not survive restart");
            require(store.runs("session").get().size()==4&&store.run("current").get().state==RunState::completed&&
                    store.run("review-turn").get().state==RunState::cancelled&&
                    store.run("accepted-turn").get().state==RunState::cancelled,"Recovery replayed settled work");
            store.revise_goal("session",2,"Check a different source",{"Fresh evidence"}).get();
            rejects<Conflict>([&]{store.accept_goal("session",3,"current",{"join"}).get();});
            require(store.graph_run("current").get().goal_superseded&&
                    store.session_goal("session",2).get().evidence==goal.evidence,
                    "A completed review must stay with its original revision");

            // Hold two running children at a deterministic boundary to race a late
            // result against cancellation, without sleeps or a model request.
            store.revise_goal("other",0,"Inspect",{"Check"}).get();
            const auto content=Json{{"objective","Inspect"},{"criteria",{"Check"}}}.dump();
            const auto input=Json{{"goal_revision",1},{"content",content}}.dump();
            const GraphPlan plan(spec.dump());
            store.start_graph_run("race","other","joined",1,plan,input).get();
            store.transition("race",RunState::queued,RunState::running).get();
            for(const auto* name:{"left","right"}){
                store.start_graph_child(name,"race",name,R"({"content":"read"})").get();
                store.transition(name,RunState::queued,RunState::running).get();
            }
            // The revision commits before the scheduler can cancel the old
            // children. Cover all three operation states during that gap.
            const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::system_clock::now().time_since_epoch()).count()+60000;
            const OperationSpec pending{"left",workspace.string(),"read_file",R"({"path":"left"})"};
            const OperationSpec running{"right",workspace.string(),"read_file",R"({"path":"right"})"};
            for(const auto id:{"pending","approved"})store.request_operation(id,pending,expiry).get();
            store.decide_operation("approved",OperationDecision::allow,"reviewer").get();
            store.request_operation("started",running,expiry).get();
            store.decide_operation("started",OperationDecision::allow,"reviewer").get();
            store.claim_operation("started",running).get();
            const auto change=store.revise_goal("other",1,"Recheck",{"New result"}).get();
            require(change.cancel_root=="race","Running tasks must be cancelled after revision");
            // Release the workspace claim so contention cannot mask stale authority.
            store.finish_operation("started",OperationState::succeeded,R"({"recorded":true})").get();
            require(store.operation("started").get().state==OperationState::succeeded,
                    "A late receipt must survive supersession");
            rejects<GoalSuperseded>([&]{store.claim_operation("approved",pending).get();});
            rejects<GoalSuperseded>([&]{store.decide_operation("pending",OperationDecision::allow,"reviewer").get();});
            rejects<GoalSuperseded>([&]{store.request_operation("obsolete",pending,expiry).get();});
            rejects<NotFound>([&]{store.operation("obsolete").get();});
            require(store.operation("pending").get().state==OperationState::awaiting_approval&&
                    store.operation("approved").get().state==OperationState::ready,
                    "Rejected stale approvals changed durable state");
            const auto access=store.set_session_access("other",pending.workspace,"full",0).get();
            const auto unchanged=store.operation("pending").get();
            require(access.mode=="full"&&access.revision==1&&unchanged.state==OperationState::awaiting_approval&&
                    unchanged.decision_actor.empty(),"Full access granted an obsolete goal approval");
            store.decide_operation("pending",OperationDecision::deny,"reviewer").get();
            store.cancel_operation("approved",pending).get();
            store.transition("left",RunState::running,RunState::cancelled).get();
            store.settle_graph_child("left").get();
            store.complete_run("right",R"({"content":"finished late"})").get();
            const auto late=store.settle_graph_child("right").get();
            require(late.goal_superseded,"Late result lost its revision");
            rejects<GoalSuperseded>([&]{
                store.start_graph_child("join","race","join",R"({"content":"read"})",late.checkpoint_revision).get();
            });
            store.retire_graph_run("race",RunState::cancelled,"{}").get();
            rejects<Conflict>([&]{store.start_graph_run("stale-insert","other","joined",1,plan,input).get();});
            rejects<NotFound>([&]{store.run("stale-insert").get();});
            rejects<Conflict>([&]{store.accept_goal("other",2,"race",{"right"}).get();});
            require(store.session_goal("other").get().attempts.empty(),"Rejected attempt leaked into the new revision");
            superseded_model_dispatch(store,workspace);
            // An invocation has its own graph record, but authority belongs
            // to the ultimate goal owner. The nested input has no revision.
            const auto catalog=GraphCatalogStore(store).load();
            const auto outer=std::find_if(catalog.entries.begin(),catalog.entries.end(),
                [](const auto& entry){return entry.id=="nested";});
            require(outer!=catalog.entries.end(),"Nested graph missing after reopen");
            store.create_session("tree","Nested goal").get();
            store.revise_goal("tree",0,"Inspect",{"Check"}).get();
            store.start_graph_run("outer","tree",outer->id,outer->revision,outer->plan,input).get();
            store.transition("outer",RunState::queued,RunState::running).get();
            store.start_graph_invocation("inner","outer","invoke",store.graph_run("outer").get().checkpoint_revision).get();
            store.transition("inner",RunState::queued,RunState::running).get();
            store.start_graph_child("leaf","inner","left",R"({"content":"Read"})",
                store.graph_run("inner").get().checkpoint_revision).get();
            store.transition("leaf",RunState::queued,RunState::running).get();
            auto nested_pending=pending;
            nested_pending.run_id="leaf";
            store.request_operation("nested-pending",nested_pending,expiry).get();
            store.decide_operation("nested-pending",OperationDecision::allow,"reviewer").get();
            store.request_operation("nested-review",nested_pending,expiry).get();
            require(!store.graph_run("inner").get().goal_superseded,"Active nested graph was marked obsolete");
            store.revise_goal("tree",1,"Changed",{"New check"}).get();
            require(store.graph_run("inner").get().goal_superseded,"Nested graph lost its superseded goal");
            store.set_session_access("tree",nested_pending.workspace,"full",0).get();
            require(store.operation("nested-review").get().state==OperationState::awaiting_approval,
                    "Full access approved an obsolete nested task");
            store.decide_operation("nested-review",OperationDecision::deny,"reviewer").get();
            rejects<GoalSuperseded>([&]{store.claim_operation("nested-pending",nested_pending).get();});
            store.cancel_operation("nested-pending",nested_pending).get();
            store.transition("leaf",RunState::running,RunState::cancelled).get();
            store.retire_graph_run("outer",RunState::cancelled,"{}").get();
            require(store.run("inner").get().state==RunState::cancelled,"Nested goal did not drain");
            store.close();
        }
#ifdef _WIN32
        verify_managed_continuation(dir,imports);
#endif
        for(const auto* file:{"left","right","join"})fs::remove(workspace/file);
        fs::remove(workspace);
        for(const auto* file:{"goals.sqlite","goals.sqlite.backend-lock","goals.sqlite-shm","goals.sqlite-wal"})fs::remove(dir/file);
        fs::remove(dir);
        std::cout<<"Goal history, real graph branches, cancellation, join, evidence and restart passed\n";
        return 0;
    }catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}
}

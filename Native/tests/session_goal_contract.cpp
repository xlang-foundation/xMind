#include "agentflow/graph_service.hpp"
#ifdef _WIN32
#include "agentflow/http_server.hpp"
#include "httplib.h"
#endif
#include "nlohmann/json.hpp"
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <thread>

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
            store.create_session("session","Goal contract").get();
            store.create_session("other","Separate session").get();
            const auto catalog=GraphCatalogStore(store).apply(Json{{"graphs",Json::array({
                {{"id","paused"},{"spec",paused}},{{"id","joined"},{"spec",spec}}
            })}}.dump());
            require(catalog.entries.size()==2,"Two graphs expected");
            AgentSettings settings;settings.workspace=workspace.string();
            GraphService graphs(store,settings,1,10,2);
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
            require(store.session_goal("session").get().evidence.empty(),"A successful graph still needs review");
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
            graphs.close();store.close();
        }
        {
            PersistenceService store(db,imports);
            const auto goal=store.session_goal("session").get(),history=store.session_goal("session",1).get();
            require(goal.revision==2&&goal.evidence==std::vector<std::string>{"left","join"}&&
                    goal.attempts==std::vector<std::string>{"current"},"Goal review did not survive restart");
            require(history.current_revision==2&&history.attempts==std::vector<std::string>{"prior"}&&
                    store.run("prior").get().state==RunState::cancelled,"History did not survive restart");
            require(store.runs("session").get().size()==2,"Recovery must not replay settled work");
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
            const auto change=store.revise_goal("other",1,"Recheck",{"New result"}).get();
            require(change.cancel_root=="race","Running tasks must be cancelled after revision");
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
            store.close();
        }
        for(const auto* file:{"left","right","join"})fs::remove(workspace/file);
        fs::remove(workspace);
        for(const auto* file:{"goals.sqlite","goals.sqlite.backend-lock","goals.sqlite-shm","goals.sqlite-wal"})fs::remove(dir/file);
        fs::remove(dir);
        std::cout<<"Goal history, real graph branches, cancellation, join, evidence and restart passed\n";
        return 0;
    }catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}
}

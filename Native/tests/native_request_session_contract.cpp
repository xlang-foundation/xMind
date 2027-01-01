#include "native_request_channel.hpp"
#include "watch_headers.hpp"
#include "agentflow/console_transport.hpp"
#include <windows.h>
#include <atomic>
#include <future>
#include <iostream>
#include <filesystem>
#include <fstream>
#include <sstream>

using agentflow::LocalProfileConnection;
using agentflow::NativeRequestChannel;
using Json=nlohmann::json;
namespace {
using agentflow::watch_protocol::permitted_projection;
constexpr auto page="/v1/runs/sample/event-page";
constexpr auto diagnostics="X-XMind-Watch-Diagnostics";
static_assert(permitted_projection("GET",page,diagnostics,"1"));
static_assert(permitted_projection("GET","/v1/console-workspaces/w/v1/runs/sample/event-page","X-XMind-Watch-Tool-Receipts","1"));
static_assert(!permitted_projection("GET","/v1/console-workspaces//v1/runs/sample/event-page",diagnostics,"1"));
static_assert(!permitted_projection("POST",page,diagnostics,"1"));
static_assert(!permitted_projection("GET","/v1/workspace",diagnostics,"1"));
static_assert(!permitted_projection("GET","/v1/runs/sample/extra/event-page",diagnostics,"1"));
static_assert(!permitted_projection("GET",page,"X-XMind-Watch-Unknown","1"));
static_assert(!permitted_projection("GET",page,diagnostics,"true"));
}
static void require(bool value,const char* message){if(!value)throw std::runtime_error(message);}
static Json watch_page(int after,int sequence,bool done=false){
    auto events=Json::array();
    if(sequence)events.push_back({{"seq",sequence},{"run_id","snapshot"},{"kind",done?"run.completed":"run.running"},
                                  {"payload",Json::object()}});
    return {{"schema_version",1},{"run_id","snapshot"},{"session_id","session"},{"request_id","receipt"},
        {"after",after},{"after_terminal",false},{"state",done?"completed":"running"},{"events",events}};
}

// Real SDK IPC with a synthetic native service. No database, model or user
// backend is involved. Protocol 2 also preserves the legacy snapshot contract.
struct Fixture {
    X::Value module;
    std::atomic<int> factories=0,requests=0,capabilities=0;
    std::atomic<int> observations=0,snapshot_reads=0;
    std::string workspace;
    X::Value WebRequests(std::string){++factories;return module;}
    std::int64_t ReplyProtocol(){++capabilities;return 2;}
    X::Value RequestSnapshot(X::Value input){
        const auto request=agentflow::sdk_values::from_value(input);const int count=++requests;
        if(request.at("target")=="/v1/fail")throw std::runtime_error("Synthetic admitted request failure");
        if(request.at("target")=="/v1/workspace")
            return agentflow::sdk_values::to_value(Host(),Json{{"status",200},{"headers",Json::object()},
                {"body",workspace},{"streaming",false}});
        if(request.at("target")=="/v1/runs/observed/event-page?after=19"&&++observations==1)
            throw std::runtime_error("Interrupted read");
        if(request.at("target").get<std::string>().starts_with("/v1/runs/snapshot/")){
            const int step=++snapshot_reads;
            const std::string cursor=step==1?"19":step==2?"20":"0";
            require(step<=3&&request.at("method")=="GET"&&request.at("target")=="/v1/runs/snapshot/event-page?after="+cursor,
                    "Unexpected snapshot request");
            const Json body=step==1?watch_page(19,20):step==2?Json{{"code","cursor_unavailable"}}:watch_page(0,29,true);
            return agentflow::sdk_values::to_value(Host(),Json{{"status",step==2?409:200},{"headers",Json::object()},
                {"body",body.dump()},{"streaming",false}});
        }
        return agentflow::sdk_values::to_value(Host(),Json{{"status",200},{"headers",Json::object()},
            {"body",Json{{"requests",count},{"factories",factories.load()},{"method",request.at("method")},
                {"target",request.at("target")},{"body",request.at("body")}}.dump()},{"streaming",false}});
    }
    BEGIN_PACKAGE(Fixture)
        APISET().AddFunc<1>("WebRequests",&Fixture::WebRequests);
        APISET().AddFunc<0>("ReplyProtocol",&Fixture::ReplyProtocol);
        APISET().AddFunc<1>("RequestSnapshot",&Fixture::RequestSnapshot);
    END_PACKAGE
};
static LocalProfileConnection connection(const std::string& endpoint,const std::string& secret="fixture-owner"){
    return LocalProfileConnection{"fixture","",1,GetCurrentProcessId(),false,
        agentflow::SecretBytes({reinterpret_cast<const std::uint8_t*>(secret.data()),secret.size()}),true,"thread",endpoint,{}};
}
static Json read(LocalProfileConnection& target){const auto value=NativeRequestChannel(target).Get("/v1/health",{});require(value->status==200,"SDK reply failed");return Json::parse(value->body);}
static void managed_console(const std::string& endpoint,Fixture& fixture){
    auto owner=std::make_shared<LocalProfileConnection>(connection(endpoint));
    owner->workspace.clear();
    // There is no HTTP server. All three verbs must reach the SDK peer.
    agentflow::ConsoleTransport client(owner->port,{},owner);
    auto sibling=client.sibling();
    const auto before=fixture.factories.load();
    const auto get=client.Get("/v1/health",{});
    const auto post=sibling.Post("/v1/sessions",{},"{}","application/json");
    const auto del=client.Delete("/v1/sessions/example",{});
    require(get&&post&&del&&Json::parse(get->body)["method"]=="GET"&&
        Json::parse(post->body)["method"]=="POST"&&Json::parse(post->body)["body"]=="{}"&&
        Json::parse(del->body)["method"]=="DELETE"&&fixture.factories==before+1,"Managed console transport changed");
    const auto admitted=fixture.requests.load();
    bool failed=false;
    try{client.Post("/v1/fail",{},"{}","application/json");}catch(...){failed=true;}
    require(failed&&fixture.requests==admitted+1,"Failed managed submission was replayed or lost");
    owner->ipc_endpoint.clear();
    bool refused=false;
    try{client.Get("/v1/health",{});}catch(...){refused=true;}
    require(refused&&fixture.requests==admitted+1,"Missing IPC endpoint did not fail closed");
}
static void watch_snapshots(const std::string& endpoint,Fixture& fixture){
    auto owner=std::make_shared<LocalProfileConnection>(connection(endpoint));
    owner->workspace.clear();
    agentflow::ConsoleTransport client(owner->port,{},owner);
    std::ostringstream out,errors;
    const auto before=fixture.requests.load();
    require(agentflow::watch_jsonl(client,{},out,errors,"snapshot",19)==0&&fixture.snapshot_reads==3&&
            fixture.requests==before+3&&errors.str().find("cursor_unavailable")!=std::string::npos,
            "Confirmed cursor did not recover over IPC");
    std::istringstream lines(out.str());
    std::string line;
    for(const int seq:{20,29}){
        require(bool(std::getline(lines,line)),"Missing resumed event");
        const auto event=Json::parse(line);
        require(event.at("seq")==seq&&event.at("run_id")=="snapshot"&&event.at("session_id")=="session"&&
                event.at("request_id")=="receipt","Snapshot crossed identities or repeated output");
    }
    require(!std::getline(lines,line),"Extra output after terminal event");

    // Exercise refusal and empty retained pages through the same watch loop.
    // A bound request handler avoids changing the live SDK fixture per case.
    struct Step {std::string route;int status;Json body;};
    const auto verify=[&](const std::vector<Step>& steps,int expected,bool approval=false){
        std::size_t used=0;
        bool invalid=false;
        auto bound=std::make_shared<LocalProfileConnection>(connection(endpoint));
        bound->workspace.clear();
        bound->bound_requests=[&](auto& request,auto& response){
            if(used>=steps.size()||request.method!="GET"||request.target!="/v1/runs/snapshot/"+steps[used].route){
                invalid=true;response.status=500;return;
            }
            const auto& step=steps[used++];
            response.status=step.status;response.body=step.body.dump();
        };
        agentflow::ConsoleTransport reader(bound->port,{},bound);
        std::ostringstream output,diagnostic;
        const int result=agentflow::watch_jsonl(reader,{},output,diagnostic,"snapshot",19,{}, {},approval);
        require(result==expected&&!invalid&&used==steps.size()&&output.str().empty(),"Unsafe watch recovery");
    };
    const Step first{"event-page?after=19",200,watch_page(19,0)};
    const Step missing{"event-page?after=19",409,{{"code","cursor_unavailable"}}};
    const std::string reset="event-page?after=0";
    verify({missing},2);
    verify({first,{"event-page?after=19",409,{{"code","scope_changed"}}}},2);
    verify({first,missing,{reset,409,missing.body}},2);
    verify({first,missing,{reset,403,{}}},3);
    for(const auto key:{"run_id","session_id","request_id"}){
        auto wrong=watch_page(0,29,true);
        wrong[key]="foreign";
        verify({first,missing,{reset,200,wrong}},5);
    }
    verify({first,missing,{reset,200,watch_page(0,19,true)}},5);
    verify({first,missing,{reset,200,watch_page(0,0,true)}},5);
    verify({first,{"operations",200,Json::array()},missing,{reset,200,watch_page(0,0)},
            {"operations",200,Json::array({{{"id","op"},{"state","awaiting_approval"},{"run_id","snapshot"}}})}},4,true);
}
static void complete_ready_records(){
    namespace fs=std::filesystem;
    const auto parent=fs::canonical(fs::current_path());
    const auto name="request-session-ready-"+std::to_string(GetCurrentProcessId())+"-"+std::to_string(GetTickCount64());
    const auto root=parent/name,workspace=root/"workspace",records=root/"records";
    fs::create_directories(workspace); // The native publisher creates its private records directory.
    const auto text=[](const fs::path& path){const auto value=path.u8string();return std::string(reinterpret_cast<const char*>(value.data()),value.size());};
    const auto payload=Json{{"payload",std::string(15000,'x')}}.dump();std::atomic<bool> done=false,valid=true;std::atomic<int> observed=0;std::string observation_failure;
    std::thread observer([&]{try{for(int i=0;i<32;i++){
        const auto file=records/(std::to_string(i)+".json");
        while(!fs::exists(file)){if(done.load()){if(!fs::exists(file)){observation_failure="Missing completed readiness record "+std::to_string(i);valid=false;return;}break;}std::this_thread::yield();}
        std::ifstream input;const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(2);
        do{input.open(file,std::ios::binary);if(input.is_open())break;input.clear();std::this_thread::yield();}while(std::chrono::steady_clock::now()<deadline);
        const std::string value((std::istreambuf_iterator<char>(input)),{});
        if(value!=payload){observation_failure="Unreadable readiness record "+std::to_string(i)+" bytes="+std::to_string(value.size())+" open="+std::to_string(input.is_open());valid=false;return;}++observed;
    }}catch(const std::exception& error){observation_failure=error.what();valid=false;}});
    try{for(int i=0;i<32;i++)agentflow::publish_local_view_ready(text(records/(std::to_string(i)+".json")),payload,text(workspace));}
    catch(...){done=true;observer.join();throw;}
    done=true;observer.join();require(valid&&observed==32,observation_failure.empty()?"Readiness observations incomplete":observation_failure.c_str());
    bool refused=false;try{agentflow::publish_local_view_ready(text(records/"0.json"),"{}",text(workspace));}catch(...){refused=true;}
    require(refused,"Publishing readiness replaced an existing file");
    const auto actual=fs::canonical(root);require(actual.parent_path()==parent&&actual.filename()==name,"Fixture cleanup escaped its own directory");fs::remove_all(actual);
}
static void observer_reconnect(const std::string& endpoint,Fixture& fixture){
    const auto path=std::filesystem::current_path().u8string();
    agentflow::WorkspaceTools workspace(std::string(reinterpret_cast<const char*>(path.data()),path.size()));
    const auto metadata=[&](char authority){
        fixture.workspace=Json{{"configured",true},{"workspace_id",workspace.identity()},
            {"root",workspace.root_path()},{"authority_id",std::string(32,authority)}}.dump();
    };
    const auto make_owner=[&](std::string birth,const std::string& token="fixture-owner"){
        auto state=std::make_shared<LocalProfileConnection>(connection(endpoint,token));
        state->workspace=workspace.root_path();state->directory="fixture-store";state->process_birth=birth;
        return state;
    };
    auto owner=make_owner("1");
    metadata('a');
    agentflow::ConsoleTransport client(owner->port,owner->workspace,owner);
    int recoveries=0;
    client.set_observer_reconnect([&](const auto&){
        ++recoveries;metadata('b');return make_owner("2");
    });
    for(const std::string method:{"GET","POST","DELETE"}){
        bool failed=false;
        try{
            if(method=="GET")client.Get("/v1/fail",{});
            else if(method=="POST")client.Post("/v1/fail",{},"{}","application/json");
            else client.Delete("/v1/fail",{});
        }catch(...){failed=true;}
        require(failed&&recoveries==0,"Ordinary requests used observation recovery");
    }
    const std::string route="/v1/runs/observed/event-page?after=19";
    const auto read=client.Observe(route,{});
    require(read&&Json::parse(read->body).at("target")==route&&recoveries==1&&fixture.observations==2&&
        client.matches_authority(std::string(32,'b')),"Observer did not resume the exact cursor with fresh authority");
    const auto before=fixture.requests.load();
    bool failed=false;
    client.set_observer_reconnect([&](const auto&){++recoveries;return make_owner("3","wrong");});
    try{client.Observe("/v1/fail",{});}catch(const agentflow::ConsoleScopeDenied&){failed=true;}
    require(failed&&recoveries==2&&fixture.requests==before+2,"A changed credential reached the replacement");
    client.set_observer_reconnect([&](const auto&){++recoveries;return make_owner("3");});
    failed=false;
    try{client.Observe("/v1/fail",{});}catch(const std::runtime_error&){failed=true;}
    require(failed&&recoveries==3,"A failed recovery attempted more than one replacement");
}
int main(){
    try{
        complete_ready_records();
        Fixture fixture;
        {
            X::Runtime server;fixture.module=server.RegisterPackage("request_session_fixture",fixture);
            const auto port=20000LL+GetCurrentProcessId()%30000;const auto endpoint="lrpc:"+std::to_string(port);
            server.RegisterRemoteObject("xmind",fixture.module);server.LrpcListen(port);
            {
                auto target=connection(endpoint);read(target);auto initial=target.request_session->session;
                read(target);require(fixture.factories==1&&fixture.capabilities==1,"Each request reimported the service");
                std::vector<std::future<Json>> concurrent;
                for(int i=0;i<8;i++)concurrent.push_back(std::async(std::launch::async,[&]{return read(target);}));
                for(auto& result:concurrent)result.get();
                require(fixture.requests==10&&fixture.factories==1,"Concurrent replies lost connection ownership");
                // Exercise generation mismatch without replacing any live user
                // owner. The subsequent probe must invalidate this cached root.
                {std::lock_guard lock(initial->mutex);initial->generation^=1;}
                read(target);require(fixture.factories==2&&target.request_session->session!=initial,"Peer generation did not invalidate the import");
                const std::string replacement="fixture-replacement-owner";
                target.auth=agentflow::SecretBytes({reinterpret_cast<const std::uint8_t*>(replacement.data()),replacement.size()});
                read(target);require(fixture.factories==3,"Credential rotation reused the previous owner service");
                const auto admitted=fixture.requests.load();target.process_id++;
                bool refused=false;try{read(target);}catch(...){refused=true;}
                require(refused&&fixture.requests==admitted&&!target.request_session->session,"A different PID admitted a request or retained the cache");
                target.process_id=GetCurrentProcessId();read(target);require(fixture.factories==4,"Valid connection was not freshly imported after identity failure");
                bool failed=false;try{NativeRequestChannel(target).Get("/v1/fail",{});}catch(...){failed=true;}
                require(failed&&fixture.requests==admitted+2,"An admitted failure was replayed");
                read(target);require(fixture.factories==4,"Request failure unnecessarily reimported the backend");
                auto separate=connection(endpoint);read(separate);require(fixture.factories==5,"Separate connections shared an owner cache");
                const auto before_stale=fixture.requests.load();
                const auto observed=separate.request_session->session->generation;
                separate.ipc_generation=observed==1?2:1;
                bool stale_denied=false;
                try{read(separate);}catch(...){stale_denied=true;}
                require(stale_denied&&!separate.request_session->session&&fixture.factories==5&&
                        fixture.requests==before_stale,"A stale discovery generation reused or rebound a native client");
                auto retained=target.request_session->session;auto moved=std::move(target);read(moved);
                require(moved.request_session->session==retained&&fixture.factories==5,"Moving the connection lost its imported service");
                auto direct=connection("");direct.bound_requests=[](auto&,auto& response){response.status=200;response.body="{}";};read(direct);
                require(!direct.request_session->session&&fixture.factories==5,"In-process request created an IPC client");
            }
            managed_console(endpoint,fixture);
            observer_reconnect(endpoint,fixture);
            watch_snapshots(endpoint,fixture);
            fixture.module=X::Value{};
        }
        std::cout<<"persistent SDK session: reuse, concurrent calls, generation/credential/PID invalidation, no replay, move and direct dispatch passed\n";
        return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}

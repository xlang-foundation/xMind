#include "agentflow/mcp_client.hpp"
#include "agentflow/mcp_tool_registry.hpp"
#include "../src/posix_workspace_files.hpp"
#include "../src/browser_check.hpp"
#include "agentflow/json_schema.hpp"
#include "../apps/posix_mcp_servers.hpp"
#include "../src/cantorserve_actions.hpp"
#include "agentflow/http_server.hpp"
#include "httplib.h"
#include <cerrno>
#include <random>
#include <fstream>
#include <iostream>
#include <future>
#include <thread>
#include <unistd.h>
using namespace agentflow;
using namespace std::chrono_literals;
using Json=nlohmann::json;
using Clock=std::chrono::steady_clock;
namespace {
void require(bool ok,const char* what){if(!ok)throw std::runtime_error(what);}
// Exercise the same loopback form API used by the browser. Only the peer
// and the disposable journal in this test can observe a successful answer.
std::string answer_form(PersistenceService& store,const std::string& id,const std::string& response){
    std::random_device random;
    std::string token;
    for(int i=0;i<64;++i)token+="0123456789abcdef"[random()&15];
    HttpServer server(store,token);
    const int port=server.bind(0);
    require(port>0,"form server bind failed");
    std::jthread listener([&](std::stop_token stop){
        std::stop_callback shutdown(stop,[&]{server.stop();});
        if(!stop.stop_requested())server.listen();
    });
    httplib::Client client("127.0.0.1",port);
    const httplib::Headers headers={{"Authorization","Bearer "+token}};
    const std::string base="/v1/runs/run/mcp-inputs",path=base+"/"+id;
    const auto listed=client.Get(base,headers);
    require(listed&&listed->status==200,"form listing failed");
    const auto pending=Json::parse(listed->body).at("requests");
    require(pending.size()==1&&pending.front().at("id")==id,"wrong form listed");
    const auto post=[&](const std::string& route,const std::string& answer,int status){
        auto reply=client.Post(route,headers,Json{{"response_json",answer}}.dump(),"application/json");
        require(reply&&reply->status==status,"unexpected MCP form HTTP status");
        return reply->body;
    };
    const auto unauthenticated=client.Post(path,Json{{"response_json",response}}.dump(),"application/json");
    require(unauthenticated&&unauthenticated->status==401,"unauthenticated form answer");
    post("/v1/runs/other/mcp-inputs/"+id,response,404);
    post(path,R"({"action":"accept","content":{"approved":"true"}})",400);
    require(store.mcp_input_request(id).get().state=="waiting","invalid answer settled the form");
    const auto saved=Json::parse(post(path,response,200));
    require(saved.at("state")=="answered"&&saved.at("run_id")=="run"&&saved.at("id")==id,
            "wrong form answer receipt");
    post(path,response,409);
    return id;
}
struct Temporary {
    std::string path;
    explicit Temporary(const std::string& root):path(root+"/mcp-dispatch-XXXXXX"){
        const int fd=mkstemp(path.data());
        require(fd>=0,"private fixture creation failed");
        close(fd);
    }
    ~Temporary(){unlink(path.c_str());}
    std::vector<std::string> lines()const{
        std::ifstream in(path);
        std::vector<std::string> result;
        for(std::string line;std::getline(in,line);)result.push_back(line);
        return result;
    }
};
void exercise(PersistenceService& store,PosixWorkspaceFiles& workspace,char** argv,const std::string& mode,
              const Temporary& marker,bool defer_recovery=false,bool restarted=false){
    if(!restarted)std::ofstream(marker.path)<<"fixture\n";
    if(mode=="configured"){
        Json setting={{"transport","stdio"},{"id","fixture"},{"enabled",true},{"revision",7},
            {"executable",argv[4]},{"working_directory",argv[1]},{"arguments",{argv[5],"stable",marker.path,"{}"}}};
        const auto config=[](const Json& server){return Json{{"servers",Json::array({server})}}.dump();};
        Json remote={{"transport","http"},{"id","remote"},{"enabled",true},{"revision",2},
                     {"url","https://example.invalid/mcp"},{"bearer_file",marker.path}};
        PosixMcpServers http(config(remote).c_str());
        require(http.select("@mcp:remote list tools",true)=="remote","HTTP selection failed");
        const auto reject_http=[&](const Json& changes){
            auto invalid=remote;
            invalid.update(changes);
            try{PosixMcpServers bad(config(invalid).c_str());throw std::runtime_error("unsafe HTTP config accepted");}
            catch(const std::invalid_argument&){}
        };
        reject_http({{"url","http://example.invalid/mcp"}});
        reject_http({{"url","https://name@example.invalid/mcp"}});
        reject_http({{"url","https://example.invalid/?secret=x"}});
        reject_http({{"bearer","inline-secret"}});
        reject_http({{"executable","/bin/sh"}});
        reject_http({{"bearer_file","relative"}});
        Temporary credential(argv[1]);
        std::ofstream(credential.path)<<"first\nsecond";
        reject_http({{"bearer_file",credential.path}});
        std::ofstream(credential.path)<<"fixture";
        require(chmod(credential.path.c_str(),0644)==0,"credential test permissions");
        reject_http({{"bearer_file",credential.path}});
        require(unlink(credential.path.c_str())==0&&symlink(marker.path.c_str(),credential.path.c_str())==0,
                "credential test symlink");
        reject_http({{"bearer_file",credential.path}});
        for(const auto& key:{"executable","working_directory","environment","credentials","revision"}){
            auto invalid=setting;
            invalid[key]="relative";
            try{PosixMcpServers rejected(config(invalid).c_str());throw std::runtime_error("invalid config accepted");}
            catch(const std::invalid_argument&){}
        }
        auto disabled=setting;disabled["enabled"]=false;
        PosixMcpServers off(config(disabled).c_str()),servers(config(setting).c_str());
        require(servers.select("quote @mcp:fixture example",true).empty(),"implicit peer activation");
        for(auto* source:{&off,&servers})try{
            source->select("@mcp:fixture append record",source==&off);
            throw std::runtime_error("disabled or restricted peer selected");
        }catch(const std::invalid_argument&){}
        const auto id=servers.select("@mcp:fixture append record",true);
        for(auto* source:{&off,&servers})try{
            source->inspect(id,source==&off?7:6,store,workspace,Clock::now()+5s);
            throw std::runtime_error("disabled or stale inspection accepted");
        }catch(const Conflict&){}
        const auto report=Json::parse(servers.inspect(id,7,store,workspace,Clock::now()+5s));
        require(report==Json{{"server_id","fixture"},{"revision",7},{"state","available"},
            {"protocol","2026-07-28"},{"capabilities",Json::array({"tools"})},
            {"entries",Json::array({Json{{"kind","tool"},{"name","fixture.write"}}})}}&&
            marker.lines().size()==1,"inspection leaked metadata or caused an effect");
        auto broken=setting;
        broken["executable"]=marker.path;
        PosixMcpServers unavailable(config(broken).c_str());
        require(Json::parse(unavailable.inspect(id,7,store,workspace,Clock::now()+5s))==
            Json{{"server_id","fixture"},{"revision",7},{"state","unavailable"}},"unsafe MCP failure report");
        auto connection=servers.open(id,store,workspace,Clock::now()+5s,{});
        require(connection->tools.size()==1,"configured discovery");
        ModelRequest request;
        request.tools=connection->tools;
        request.messages={{MessageRole::system,"Only use the selected server."},{MessageRole::user,"@mcp:fixture append record"}};
        for(bool retry:{false,true}){
            const auto wire=cantorserve::text_actions(request,false,retry);
            std::string text;
            for(const auto& message:wire.messages)text+=message.content;
            require(text.find("fixture.write")!=text.npos&&text.find(request.tools.front().name)!=text.npos&&
                text.find("tags")!=text.npos&&text.find(marker.path)==text.npos,"missing MCP projection or leaked launcher arguments");
        }
        ModelCompletion completion;
        completion.finish_reason="stop";
        completion.content="ACTION "+Json{{"tool",request.tools.front().name},{"arguments",{{"body","record"},{"tags",Json::array({"test"})}}}}.dump();
        cantorserve::decode_action(completion,request,"fixture-call");
        require(completion.tool_calls.size()==1,"MCP proposal decoding");
        const auto& call=completion.tool_calls.front();
        // Disable while the permission waiter is live. Re-enabling cannot
        // revive a request admitted against the previous access revision.
        auto old=servers.capture(id);
        auto pending=std::async(std::launch::async,[&]{
            const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
                (std::chrono::system_clock::now()+5s).time_since_epoch()).count();
            return connection->invoke("revoke","run",call,expiry,Clock::now()+5s,{});
        });
        while(pending.wait_for(10ms)!=std::future_status::ready)try{
            if(store.operation("revoke").get().state!=OperationState::awaiting_approval)continue;
            servers.set_enabled(store,id,7,1,false);
            break;
        }catch(const NotFound&){}
        try{pending.get();throw std::runtime_error("revoked approval remained valid");}
        catch(const PermissionRevoked&){}
        require(store.operation("revoke").get().state==OperationState::cancelled&&marker.lines().size()==1,"revoked effect dispatched");
        PosixMcpServers restored(config(setting).c_str());restored.restore(store);
        require(restored.access_state(id)==std::pair<bool,std::int64_t>{false,2},"disabled setting lost");
        try{restored.select("@mcp:fixture append",true);throw std::runtime_error("disabled prompt accepted");}
        catch(const std::invalid_argument&){}
        try{restored.inspect(id,7,store,workspace,Clock::now()+5s);throw std::runtime_error("disabled check accepted");}
        catch(const Conflict&){}
        for(auto* target:{&restored,&off})try{
            target->set_enabled(store,id,7,1,true);throw std::runtime_error("stale or launcher-disabled enable");
        }catch(const Conflict&){}
        servers.set_enabled(store,id,7,2,true);
        try{restored.set_enabled(store,id,7,2,true);throw std::runtime_error("stale database mutation");}
        catch(const Conflict&){}
        try{servers.open(id,store,workspace,Clock::now()+5s,{},old);throw std::runtime_error("old authority revived");}
        catch(const Conflict&){}
        connection=servers.open(id,store,workspace,Clock::now()+5s,{});
        auto job=std::async(std::launch::async,[&]{
            const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
                (std::chrono::system_clock::now()+5s).time_since_epoch()).count();
            return connection->invoke(mode,"run",call,expiry,Clock::now()+5s,{});
        });
        while(job.wait_for(10ms)!=std::future_status::ready)try{
            const auto proposal=store.operation(mode).get();
            if(proposal.state!=OperationState::awaiting_approval)continue;
            const auto fields=Json::parse(proposal.spec.arguments_json);
            require(fields.at("server_config_id")=="external-fixture"&&fields.at("config_revision")==7&&
                fields.at("peer_tool")=="fixture.write"&&Json::parse(fields.at("arguments_json").get<std::string>()).at("body")=="record"&&
                marker.lines().size()==1,"wrong approval target");
            store.decide_operation(mode,OperationDecision::allow,"local-owner").get();
            break;
        }catch(const NotFound&){}
        const auto receipt=Json::parse(job.get());
        require(marker.lines()==std::vector<std::string>{"fixture","record "+receipt.at("request_id").get<std::string>()},"configured write");
        servers.set_enabled(store,id,7,3,false);
        return;
    }
    McpStdioClient client({argv[4],argv[1],{argv[5],mode,marker.path,browser_check_schema().dump()},{}});
    client.connect(Clock::now()+5s);
    auto changed=std::make_shared<std::atomic<bool>>(false);
    if(mode=="regex"||mode=="reference"||mode=="bad-type"){
        try{
            McpToolRegistry rejected(client,store,workspace,"dispatch-"+mode,1,Clock::now()+5s);
            throw std::runtime_error("unsafe schema admitted");
        }catch(const SchemaInvalid&){}
        require(marker.lines().size()==1,"rejected schema dispatched");
        std::cout<<mode<<" rejected at discovery\n";
        return;
    }
    McpToolRegistry registry(client,store,workspace,"dispatch-"+mode,1,Clock::now()+5s,{},nullptr,changed);
    const auto tools=registry.definitions();
    require(tools.size()==1,"fixture discovery");
    const bool form=mode.starts_with("form-");
    std::string answered;
    const auto invoke=[&](const std::string& id,OperationDecision decision,McpToolRegistry& target,std::string arguments=""){
        if(arguments.empty())arguments=mode=="complete"?R"({"url":"https://example.invalid/"})":R"({"body":"record","tags":["test"]})";
        std::stop_source cancel;
        const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
            (std::chrono::system_clock::now()+10s).time_since_epoch()).count();
        auto job=std::async(std::launch::async,[&]{
            return target.invoke(id,restarted?"new-run":"run",tools[0].name,arguments,
                expiry,Clock::now()+(mode=="timeout"?1s:5s),cancel.get_token());
        });
        bool decided=false;
        while(job.wait_for(10ms)!=std::future_status::ready){
            if(!decided)try{
                if(store.operation(id).get().state==OperationState::awaiting_approval){
                    if(mode=="changed")changed->store(true);
                    if(mode=="notify"){
                        std::ofstream(marker.path,std::ios::app)<<"review\n";
                        const auto until=Clock::now()+2s;
                        while(marker.lines().size()<3&&Clock::now()<until)std::this_thread::sleep_for(10ms);
                        require(marker.lines().back()=="notified","peer did not notify during review");
                    }
                    store.decide_operation(id,decision,"local-owner").get();
                    decided=true;
                }
            }catch(const NotFound&){}
            if(form&&!restarted&&decided&&answered.empty()){
                const auto pending=store.mcp_input_requests("run").get();
                if(pending.empty())continue;
                const auto& q=pending.front();
                require(id==mode&&pending.size()==1&&q.operation_id==id&&q.request_key=="confirm-10"&&
                    q.peer_tool=="fixture.write"&&q.config_revision==1&&q.server_config_id=="dispatch-"+mode&&
                    marker.lines().size()==1,"wrong form binding or premature write");
                const auto response=mode=="form-cancel"?R"({"action":"cancel"})":
                    mode=="form-decline"?R"({"action":"decline"})":
                    Json{{"action","accept"},{"content",{{"approved",mode=="form-accept"||mode=="form-lost"}}}}.dump();
                try{store.answer_mcp_input_request("other",q.id,response,"local-owner").get();
                    throw std::runtime_error("unrelated run answered form");}catch(const NotFound&){}
                answered=answer_form(store,q.id,response);
                try{store.answer_mcp_input_request("run",q.id,response,"local-owner").get();
                    throw std::runtime_error("form was answered twice");}catch(const Conflict&){}
            }
            if(id=="cancel"&&marker.lines().size()==3)cancel.request_stop();
        }
        return job.get();
    };
    if(mode=="inherited-write"||mode=="form-lost"){
        if(!restarted){
            try{invoke("denied",OperationDecision::deny,registry);throw std::runtime_error("denied write accepted");}
            catch(const PermissionDenied&){}
            require(marker.lines().size()==1,"denied effect reached peer");
            const auto start=Clock::now();
            try{invoke(mode,OperationDecision::allow,registry);throw std::runtime_error("missing acknowledgement accepted");}
            catch(const McpEffectUncertain&){}
            require(Clock::now()-start<3s&&client.status().exit_code==23,"lost reply waited for deadline or lost peer status");
        }
        const auto saved=store.operation(mode).get();
        const auto record=Json::parse(saved.result_json);
        require(saved.state==OperationState::uncertain&&record.at("reason")=="mcp_dispatch_outcome_unknown"&&
            !record.contains("response_json"),"missing reply lost quarantine");
        const auto lines=marker.lines();
        require(lines==std::vector<std::string>{"fixture","record "+record.at("request_id").get<std::string>()},
            "write count or dispatch identity changed");
        if(form){
            require(store.mcp_input_requests("run").get().empty()&&
                (restarted||(!answered.empty()&&store.mcp_input_request(answered).get().state=="answered")),
                "lost acknowledgement reopened the form");
            require(saved.result_json.find("PRIVATE")==std::string::npos&&
                saved.result_json.find("approved")==std::string::npos,"continuation leaked in uncertain receipt");
        }
        if(!restarted)return;
        try{
            store.reconcile_acknowledged_mcp_error(mode,"local-owner","The peer exited before replying.").get();
            throw std::runtime_error("lost acknowledgement treated as peer error");
        }catch(const Conflict&){}
        try{invoke("retry",OperationDecision::allow,registry);throw std::runtime_error("repeat write accepted");}
        catch(const WorkspaceEffectUncertain&){}
        client.shutdown();
        require(client.status().exit_code==0&&marker.lines()==lines&&
            store.operation("retry").get().decision_actor.empty()&&store.operation("retry").get().state==OperationState::cancelled&&
            store.operation(mode).get().result_json==saved.result_json,"restart changed an uncertain write");
        std::cout<<mode<<": Lost MCP write receipt survived owner restart without another approval or replay\n";
        return;
    }
    if(mode=="changed"||mode=="notify"||mode=="drift"||mode=="silent-schema"||mode=="duplicate"){
        try{invoke(mode,OperationDecision::allow,registry);throw std::runtime_error("changed catalogue accepted");}
        catch(const McpCatalogueChanged&){}
        require(marker.lines().size()==(mode=="notify"?3:1)&&store.operation(mode).get().state==OperationState::failed&&
            Json::parse(store.operation(mode).get().result_json).at("reason")=="mcp_catalogue_changed_before_dispatch",
            "stale approval reached peer");
        try{invoke("stale",OperationDecision::allow,registry);throw std::runtime_error("stale registry reused");}
        catch(const McpCatalogueChanged&){}
    }else if(mode=="refresh-loss"){
        try{invoke(mode,OperationDecision::allow,registry);throw std::runtime_error("unverified call accepted");}
        catch(const McpEffectNotDispatched&){}
        const auto saved=store.operation(mode).get();
        require(marker.lines().size()==1&&saved.state==OperationState::failed&&
            Json::parse(saved.result_json).at("reason")=="mcp_catalogue_unverified_before_dispatch",
            "refresh failure misclassified as dispatched");
    }else if(form){
        try{invoke("denied",OperationDecision::deny,registry);throw std::runtime_error("denial ignored");}
        catch(const PermissionDenied&){}
        require(store.operation("denied").get().state==OperationState::denied&&answered.empty()&&
            store.mcp_input_requests("run").get().empty()&&marker.lines().size()==1,"denial triggered a form or write");
        const auto receipt=Json::parse(invoke(mode,OperationDecision::allow,registry));
        const bool accepted=mode=="form-accept";
        const auto saved=store.operation(mode).get();
        require(!answered.empty()&&store.mcp_input_request(answered).get().state=="answered"&&
            store.mcp_input_requests("run").get().empty()&&saved.state==OperationState::succeeded&&
            saved.result_json.find("PRIVATE")==std::string::npos,"missing or unsafe continuation receipt");
        require(receipt.value("answered_forms",0)==1,"missing answered form count or counted roots as a form");
        require(!receipt.contains("content")&&!receipt.contains("inputResponses")&&
            !receipt.contains("response_content")&&receipt.dump().find("approved")==std::string::npos,
            "local form fields leaked into receipt");
        const auto reply=Json::parse(receipt.at("response_json").get<std::string>());
        require(reply.at("result").at("structuredContent").at("written")==accepted&&
            reply.at("id")==receipt.at("request_id"),"wrong continuation result");
        std::vector<std::string> expected{"fixture"};
        if(accepted)expected.push_back("record "+receipt.at("request_id").get<std::string>());
        require(marker.lines()==expected,"form response caused wrong number of writes");
    }else if(mode=="complete"||mode=="stable"){
        if(mode=="stable"){
            for(const auto* bad:{R"({"body":"","tags":[]})",R"({"body":"x","tags":["other"]})",
                R"({"body":"x"})",R"({"body":"x","tags":[],"extra":true})"}){
                try{invoke("invalid",OperationDecision::allow,registry,bad);throw std::runtime_error("invalid arguments accepted");}
                catch(const SchemaArgumentsInvalid&){}
                try{store.operation("invalid").get();throw std::runtime_error("invalid proposal journaled");}
                catch(const NotFound&){}
            }
        }
        try{invoke("denied",OperationDecision::deny,registry);throw std::runtime_error("denial ignored");}
        catch(const PermissionDenied&){}
        require(store.operation("denied").get().state==OperationState::denied&&marker.lines().size()==1,"denied write");
        auto receipt=Json::parse(invoke(mode,OperationDecision::allow,registry));
        require(!receipt.contains("answered_forms"),"ordinary peer call reported form input");
        auto lines=marker.lines();
        require(lines.size()==2&&(mode=="stable"?"record ":"")+receipt.at("request_id").get<std::string>()==lines.back(),"expected exactly one approved write");
        require(Json::parse(receipt.at("response_json").get<std::string>()).at("result").at("structuredContent").at("written")==true,"lost structured result");
    }else if(mode=="invalid-output"||mode=="peer-error"){
        try{invoke(mode,OperationDecision::allow,registry);throw std::runtime_error("invalid output accepted");}
        catch(const McpEffectUncertain&){}
        const auto saved=store.operation(mode).get();
        const auto record=Json::parse(saved.result_json);
        require(saved.state==OperationState::uncertain&&marker.lines().size()==2&&
            marker.lines().back()=="record "+record.at("request_id").get<std::string>()&&
            record.at("reason")== (mode=="peer-error"?"mcp_peer_reported_tool_error":"mcp_output_schema_rejected")&&
            saved.result_json.find("PRIVATE")==std::string::npos,"invalid structured output exposed");
        store.transition("run",RunState::running,RunState::failed).get();
        if(defer_recovery){client.shutdown();return;}
        try{
            auto resolved=store.reconcile_acknowledged_mcp_error(mode,"local-owner","Observed the marker and reviewed the failed tool").get();
            require(mode=="peer-error"&&resolved.state==OperationState::failed&&
                Json::parse(resolved.result_json).at("response_redacted")==true,"unexpected reconciliation");
        }catch(const Conflict&){require(mode=="invalid-output","redaction broke peer error reconciliation");}
    }else{
        try{invoke(mode,OperationDecision::allow,registry);throw std::runtime_error("fault accepted");}
        catch(const McpEffectUncertain&){}
        const auto saved=store.operation(mode).get();
        const auto record=Json::parse(saved.result_json);
        const auto lines=marker.lines();
        require(saved.state==OperationState::uncertain&&record.at("reason")=="mcp_dispatch_outcome_unknown","lost uncertainty");
        require(lines.size()==(mode=="malformed"?2:3)&&(mode=="malformed"?"record ":"")+record.at("request_id").get<std::string>()==lines.back(),"wrong dispatch ID or replay");
        require(!client.ready()&&client.status().exit_code==0,"peer did not retire cleanly");
        require(!record.contains("response_json")&&saved.result_json.find("PRIVATE")==std::string::npos,
            "unverified MCP payload persisted in failure receipt");
        // A newly negotiated peer and a fresh request cannot settle a lost reply.
        McpStdioClient replacement({argv[4],argv[1],{argv[5],"stable",marker.path,browser_check_schema().dump()},{}});
        replacement.connect(Clock::now()+5s);
        McpToolRegistry fresh(replacement,store,workspace,"dispatch-"+mode,1,Clock::now()+5s);
        try{invoke("retry",OperationDecision::allow,fresh);throw std::runtime_error("quarantined effect repeated");}
        catch(const WorkspaceEffectUncertain&){}
        replacement.shutdown();
        require(replacement.status().exit_code==0&&marker.lines()==lines&&
            store.operation("retry").get().decision_actor.empty()&&store.operation("retry").get().state==OperationState::cancelled,"restart bypassed quarantine");
    }
    client.shutdown();
    std::cout<<mode<<" passed\n";
}
}
int main(int argc,char** argv){
    const bool recovery=argc==7&&std::string_view(argv[6])=="--cli-recovery";
    if(argc!=6&&!recovery)return 2;
    try{
        std::vector<std::string> modes={"configured","complete","regex","reference","bad-type","peer-error","changed","invalid-output","notify","drift","silent-schema","duplicate","refresh-loss","stable","disconnect","malformed","timeout","cancel"};
        if(recovery)modes={"peer-error","disconnect","inherited-write","form-lost","process"};
        else modes.insert(modes.end(),{"form-accept","form-no","form-decline","form-cancel","form-lost","inherited-write"});
        for(const auto& mode:modes){
            Temporary journal(argv[1]);
            Temporary marker(argv[1]);
            const auto lock=journal.path+".backend-lock";
            {
                PersistenceService store(journal.path,{argv[2],argv[3]});
                PosixWorkspaceFiles workspace(argv[1]);
                store.create_session("session","MCP dispatch").get();
                store.start_prompt_run("run","session",R"({"content":"dispatch fixture"})").get();
                store.transition("run",RunState::queued,RunState::running).get();
                if(mode=="process"){
                    // Seed only a retired process receipt to test the inverse mismatch.
                    const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
                        (std::chrono::system_clock::now()+10s).time_since_epoch()).count();
                    OperationSpec spec{"run",argv[1],"run_process",R"({"command":"fixture"})"};
                    store.request_operation(mode,spec,expiry).get();
                    store.decide_operation(mode,OperationDecision::allow,"fixture-controller").get();
                    store.claim_operation(mode,spec).get();
                    store.begin_process_output(mode,"run").get();
                    store.finish_process_output(mode,"run",true).get();
                    store.finish_operation(mode,OperationState::uncertain,
                        R"({"termination":"timed_out","process_tree_retired":true,"output_artifact":{"operation_id":"process","state":"complete","stdout_bytes":0,"stderr_bytes":0}})").get();
                }else exercise(store,workspace,argv,mode,marker,recovery);
                if(recovery&&mode!="peer-error")
                    store.transition("run",RunState::running,RunState::failed).get();
            }
            if(mode=="inherited-write"||mode=="form-lost"){
                PersistenceService reopened(journal.path,{argv[2],argv[3]});
                require(reopened.run("run").get().state==RunState::failed,"interrupted run resumed");
                PosixWorkspaceFiles workspace(argv[1]);
                reopened.create_session("new-session","MCP recovery").get();
                reopened.start_prompt_run("new-run","new-session",R"({"content":"retry fixture"})").get();
                reopened.transition("new-run",RunState::queued,RunState::running).get();
                exercise(reopened,workspace,argv,mode,marker,false,true);
            }
            if(recovery){
                std::cout<<Json{{"mode",mode},{"db",journal.path}}.dump()<<std::endl;
                std::string done;
                require(std::getline(std::cin,done)&&done=="done","CLI recovery check aborted");
            }
            if(std::string_view(mode)=="configured"){
                PersistenceService reopened(journal.path,{argv[2],argv[3]});
                PosixMcpServers servers(R"({"servers":[{"id":"fixture","revision":8,"enabled":true,"transport":"stdio","executable":"/nonexistent","working_directory":"/"}]})");
                servers.restore(reopened);
                require(servers.access_state("fixture")==std::pair<bool,std::int64_t>{false,4},"reopening lost disabled server");
                try{servers.set_enabled(reopened,"fixture",7,4,true);throw std::runtime_error("old config enabled new server");}
                catch(const Conflict&){}
                servers.set_enabled(reopened,"fixture",8,4,true);
                require(servers.access_state("fixture")==std::pair<bool,std::int64_t>{true,5},"explicit re-enable failed");
            }
            // All owners have retired. Remove only this temporary journal's sidecars.
            for(const auto* suffix:{"-wal","-shm"})
                require(unlink((journal.path+suffix).c_str())==0||errno==ENOENT,"fixture sidecar cleanup failed");
            unlink(lock.c_str());
        }
        return 0;
    }catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}
}

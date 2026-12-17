#include "agentflow/mcp_client.hpp"
#include "agentflow/mcp_tool_registry.hpp"
#include "../src/posix_workspace_files.hpp"
#include "../src/browser_check.hpp"
#include "agentflow/json_schema.hpp"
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
void exercise(PersistenceService& store,PosixWorkspaceFiles& workspace,char** argv,const std::string& mode){
    Temporary marker(argv[1]);
    std::ofstream(marker.path)<<"fixture\n";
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
    const auto invoke=[&](const std::string& id,OperationDecision decision,McpToolRegistry& target,std::string arguments=""){
        if(arguments.empty())arguments=mode=="complete"?R"({"url":"https://example.invalid/"})":R"({"body":"record","tags":["test"]})";
        std::stop_source cancel;
        const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
            (std::chrono::system_clock::now()+10s).time_since_epoch()).count();
        auto job=std::async(std::launch::async,[&]{
            return target.invoke(id,"run",tools[0].name,arguments,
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
            if(id=="cancel"&&marker.lines().size()==3)cancel.request_stop();
        }
        return job.get();
    };
    if(mode=="changed"||mode=="notify"||mode=="drift"||mode=="duplicate"){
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
            !record.contains("response_json")&&
            saved.result_json.find("PRIVATE")==std::string::npos,"invalid structured output exposed");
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
        // A newly negotiated peer and a fresh approval cannot settle a lost reply.
        McpStdioClient replacement({argv[4],argv[1],{argv[5],"stable",marker.path,browser_check_schema().dump()},{}});
        replacement.connect(Clock::now()+5s);
        McpToolRegistry fresh(replacement,store,workspace,"dispatch-"+mode,1,Clock::now()+5s);
        try{invoke("retry",OperationDecision::allow,fresh);throw std::runtime_error("quarantined effect repeated");}
        catch(const WorkspaceEffectUncertain&){}
        replacement.shutdown();
        require(replacement.status().exit_code==0&&marker.lines()==lines&&
            store.operation("retry").get().state==OperationState::cancelled,"restart bypassed quarantine");
    }
    client.shutdown();
    std::cout<<mode<<" passed\n";
}
}
int main(int argc,char** argv){
    if(argc!=6)return 2;
    try{
        for(auto mode:{"complete","regex","reference","bad-type","peer-error","changed","invalid-output","notify","drift","duplicate","refresh-loss","stable","disconnect","malformed","timeout","cancel"}){
            Temporary journal(argv[1]);
            const auto lock=journal.path+".backend-lock";
            {
                PersistenceService store(journal.path,{argv[2],argv[3]});
                PosixWorkspaceFiles workspace(argv[1]);
                store.create_session("session","MCP dispatch").get();
                store.start_prompt_run("run","session",R"({"content":"dispatch fixture"})").get();
                store.transition("run",RunState::queued,RunState::running).get();
                exercise(store,workspace,argv,mode);
            }
            unlink(lock.c_str());
        }
        return 0;
    }catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}
}

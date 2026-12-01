#include "agentflow/agent_coding_workflow.hpp"
#include "agentflow/agent_definitions.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/agent_worker_read_executor.hpp"
#include "agentflow/execution_platform.hpp"
#include "agentflow/http_stream_transport.hpp"
#include "agentflow/owner_process.hpp"
#include "agentflow/persistence_service.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <atomic>
#include <filesystem>
#include <iostream>
#include <string_view>
#include <thread>
#define NOMINMAX
#include <windows.h>

using namespace agentflow;
using namespace std::chrono_literals;
using Json=nlohmann::json;
namespace {
void require(bool condition,const char* message){if(!condition)throw std::runtime_error(message);}
void coding_workflow_contract(){
    const auto check=[&](bool search,bool patch,bool edit){
        std::string instructions;
        append_native_coding_workflow(instructions,search,patch,edit);
        require((instructions.find("search_files")!=std::string::npos)==search,"Search guidance must match its offered tool");
        require((instructions.find("apply_patch")!=std::string::npos)==patch,"Patch guidance must match its offered tool");
        require((instructions.find("edit_file")!=std::string::npos)==edit,"Edit guidance must match its offered tool");
        require(instructions.find("start with the requested existing checks")!=std::string::npos,"Restricted catalogues retain general validation guidance");
        return instructions;
    };
    check(false,false,false);
    check(true,false,false);
    check(false,true,false);
    check(false,false,true);
    const auto full=check(true,true,true);
    require(context_digest(full)=="a983be9c460430f3dcd1d622a87937e541d176ae2579d9c0cf2948087146dde6","Full workflow must preserve its original UTF-8 bytes");
}
enum class Outcome { request_timeout, root_clipped_timeout, input_limit, other_bad_request };
class FailingProvider final:public AgentModelGateway {
public:
    FailingProvider(Outcome outcome,bool process_only):outcome_(outcome),process_only_(process_only){}
    std::atomic<unsigned> calls=0;
    std::atomic<bool> observed_restricted_workflow=false;
    ModelCompletion complete(const ChatProviderConfig&,const ModelRequest& request,
        ChatCompletionStream::Sink,std::stop_token)override{
        ++calls;
        const auto system=std::find_if(request.messages.begin(),request.messages.end(),[](const auto& message){return message.role==MessageRole::system;});
        if(system!=request.messages.end()){
            const auto& instructions=system->content;
            const bool compact_prompt=instructions.find(native_process_only_coding_workflow)!=std::string::npos;
            const bool expected_catalogue=process_only_?
                request.tools.size()==1&&request.tools.front().name=="run_process":request.tools.empty();
            const std::string_view validation=process_only_?
                "start with the requested checks":"start with the requested existing checks";
            observed_restricted_workflow=expected_catalogue&&compact_prompt==process_only_&&
                instructions.find(validation)!=std::string::npos&&
                instructions.find("search_files")==std::string::npos&&
                instructions.find("apply_patch")==std::string::npos&&
                instructions.find("edit_file")==std::string::npos;
        }
        if(outcome_==Outcome::request_timeout||outcome_==Outcome::root_clipped_timeout)
            throw TransportTimeout("Synthetic provider request deadline; private transport detail");
        ProviderHttpError error(400);
        error.code=outcome_==Outcome::input_limit?"context_length_exceeded":"private-unregistered-code";
        error.type="private-provider-type";
        error.param="private-provider-param";
        throw error;
    }
    ResponsesTokenCount count_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context counting is outside this fixture");
    }
    ResponsesCompactionResult compact_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context compaction is outside this fixture");
    }
private:
    Outcome outcome_;
    bool process_only_;
};
}
int main(int argc,char** argv){
    if(argc!=4)return 2;
    const auto parent=std::filesystem::canonical(std::filesystem::current_path());
    const auto directory=parent/("model-deadline-"+std::to_string(GetCurrentProcessId()));
    try{
        coding_workflow_contract();
        require(std::filesystem::create_directory(directory),"Deadline fixture must be fresh");
        const auto workspace=directory/"workspace";
        std::filesystem::create_directory(workspace);
        {
            PersistenceService store((directory/"state.sqlite").string(),{argv[1],argv[2]});
            AgentSettings settings;
            settings.provider={"https://fixture.invalid/v1/chat/completions","deadline-fixture",Capability::supported,Capability::supported};
            settings.workspace=workspace.string();settings.approved_edits=true;
            settings.a2a_enabled=false;settings.run_timeout=20s;
            settings.process_profiles.push_back({"fixture-process",argv[3],1,{}});
            AgentDefinitionStore(store).apply("agents:\n  - id: deadline.fixture\n    mode: primary\n    placement: process\n    model_id: deadline-fixture\n    instructions: Observe the provider outcome.\n    tools: []\n  - id: process.fixture\n    mode: primary\n    placement: process\n    model_id: deadline-fixture\n    instructions: Observe the process-only provider outcome.\n    tools: [run_process]\n");
            const auto image=ForegroundProcess::bind_executable(argv[3]);
            for(const auto outcome:{Outcome::request_timeout,Outcome::root_clipped_timeout,Outcome::input_limit,Outcome::other_bad_request}){
                std::string label;
                switch(outcome){
                case Outcome::request_timeout:label="request-timeout";break;
                case Outcome::root_clipped_timeout:label="root-clipped-timeout";break;
                case Outcome::input_limit:label="input-limit";break;
                case Outcome::other_bad_request:label="other-bad-request";break;
                }
                auto run_settings=settings;
                if(outcome==Outcome::request_timeout)run_settings.provider.deadline=5s;
                const auto root=label+"-root",session=label+"-session";
                const bool process_only=outcome==Outcome::other_bad_request;
                const auto gateway=std::make_shared<FailingProvider>(outcome,process_only);
                store.create_session(session,"Observe the provider outcome").get();
                {
                    ExecutionPlatform service(store,run_settings,1,2,[&](PersistenceService& actual,const AgentSettings& captured){
                        return make_agent_worker_coding_executor(actual,captured,image,gateway);
                    });
                    const auto agents=service.agent_definitions();
                    const std::string_view agent_id=process_only?"process.fixture":"deadline.fixture";
                    const auto agent=std::find_if(agents.begin(),agents.end(),[&](const auto& candidate){return candidate.id==agent_id;});
                    require(agent!=agents.end(),"Expected worker fixture agent was not registered");
                    service.select_session_agent(session,*agent,0);
                    service.submit(root,session,"Observe this actual model request outcome.");
                    const auto until=std::chrono::steady_clock::now()+10s;
                    while(!service.idle()&&std::chrono::steady_clock::now()<until)std::this_thread::sleep_for(5ms);
                    require(service.idle()&&service.healthy(),"Provider failure must physically drain its worker");
                    require(store.run(root).get().state==RunState::failed,"Provider failure must fail the run");
                }
                const auto events=store.events(root).get();
                const auto find=[&](std::string_view kind){return std::find_if(events.begin(),events.end(),[&](const auto& e){return e.kind==kind;});};
                const auto count=[&](std::string_view kind){return std::count_if(events.begin(),events.end(),[&](const auto& e){return e.kind==kind;});};
                const auto admitted=find("worker.lease.admitted");
                require(admitted!=events.end(),"Regression must use a real SDK-connected worker");
                const auto generation=Json::parse(admitted->json).at("generation").get<std::string>();
                const auto lease=store.agent_worker_lease(generation).get();
                require(lease.state=="retired"&&observe_owner_exit(lease.spec.pid,lease.spec.creation_time,0).exited,"Original worker must exit before terminal acceptance");
                require(gateway->observed_restricted_workflow,process_only?"Process-only worker needs the compact workflow and sole process tool":"Tool-free worker needs the restricted workflow without process guidance");
                require(gateway->calls==1&&store.root_budget(root).get().model_calls_reserved==1,"Provider failure must not replay or refund its dispatched model call");
                require(store.run_history(root).get().size()==1&&store.operations(root).get().empty(),"Provider failure must not fabricate an assistant answer or tool effect");
                const auto cause=find("worker.model.uncertain");
                const bool timed_out=outcome==Outcome::request_timeout||outcome==Outcome::root_clipped_timeout;
                const auto reason=timed_out?"deadline":"provider_failure";
                require(cause!=events.end()&&count("worker.model.uncertain")==1,"Backend must retain one worker interruption");
                const auto interruption=Json::parse(cause->json);
                require(interruption.at("generation")==generation&&interruption.at("failure_code")==reason,"The original worker interruption reason must be preserved");
                const auto attempt=interruption.at("attempt_id").get<std::string>();
                require(store.agent_worker_model_claim(root,attempt).get().state=="uncertain","The fixed diagnostic must not grant context rebuild authority");
                const auto failed=find("run.failed");
                require(failed!=events.end()&&Json::parse(failed->json).at("reason")==reason,"Provider failure reason must survive supervision");
                require(count("run.failed")==1,"Provider failure must terminalize once");
                const auto request_timeout=find("worker.model.request_timeout");
                if(outcome==Outcome::request_timeout){
                    const Json exact={{"attempt_id",attempt},{"generation",generation}};
                    require(request_timeout!=events.end()&&count("worker.model.request_timeout")==1&&
                            cause->sequence<request_timeout->sequence&&request_timeout->sequence<failed->sequence&&
                            Json::parse(request_timeout->json)==exact,
                            "Independent request timeout needs an exact typed receipt before terminalization");
                }else{
                    require(request_timeout==events.end(),"Root-clipped and HTTP outcomes must not claim an independent request timeout");
                }
                const auto input_limit=find("worker.model.provider_error");
                if(outcome==Outcome::input_limit){
                    const Json exact={{"status",400},{"code","context_length_exceeded"},{"attempt_id",attempt},{"generation",generation}};
                    require(input_limit!=events.end()&&count("worker.model.provider_error")==1&&input_limit->sequence<failed->sequence&&Json::parse(input_limit->json)==exact,"The fixed provider diagnostic must precede terminalization and bind the exact failed attempt");
                }else{
                    require(input_limit==events.end(),"An unrelated HTTP error or deadline must not record an input-limit diagnostic");
                }
                for(const auto& event:events)require(event.json.find("private-provider-")==std::string::npos&&event.json.find("private-unregistered-code")==std::string::npos&&event.json.find("private transport detail")==std::string::npos,"Private provider diagnostics must stay outside worker records");
            }
            store.close();
        }
        require(std::filesystem::canonical(directory).parent_path()==parent&&directory.filename().string().starts_with("model-deadline-"),"Fixture cleanup escaped its build directory");
        std::filesystem::remove_all(directory);
        std::cout<<"Provider deadlines and HTTP failures preserved through native worker retirement, including the fixed input-limit diagnostic.\n";
        return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<"; retained fixture: "<<directory<<'\n';return 1;}
}

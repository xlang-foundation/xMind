#include "agentflow/agent_coding_workflow.hpp"
#include "agentflow/agent_definitions.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/agent_worker_read_executor.hpp"
#include "agentflow/execution_platform.hpp"
#include "agentflow/http_stream_transport.hpp"
#include "agentflow/owner_process.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/workspace_tools.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <array>
#include <atomic>
#include <filesystem>
#include <fstream>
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
    require(full.find("Follow next_offset")!=std::string::npos,"Retain document paging guidance");
#ifdef _WIN32
    require(full.find("Respect no-popup requirements")!=std::string::npos,"Retain Windows process guidance");
    constexpr auto expected="d3fd263977c2990900b9c31b5887779d07da81301264e64e112b89161be8a707";
#else
    constexpr auto expected="798d282ea4129a9a7d52814d76c0d1205063d2c823d843d0b46715d6cf0e14cc";
#endif
    require(context_digest(full)==expected,"Full workflow must preserve its platform-specific UTF-8 bytes");
}
constexpr auto fixture_root_timeout=20s;
enum class Outcome { request_timeout, root_clipped_timeout, root_clipped_native_timeout, input_limit, other_bad_request, invalid_action };
class FailingProvider final:public AgentModelGateway {
public:
    FailingProvider(Outcome outcome,bool process_only):outcome_(outcome),process_only_(process_only){}
    std::atomic<unsigned> calls=0;
    std::atomic<bool> observed_restricted_workflow=false;
    ModelCompletion complete(const ChatProviderConfig& config,const ModelRequest& request,
        ChatCompletionStream::Sink sink,std::stop_token cancel)override{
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
        if(outcome_==Outcome::invalid_action){
            sink({"agent.invalid_proposal",R"({"shape":"syntax","transport":"document"})"});
            throw ModelProtocolError("Invalid action line");
        }
        if(outcome_==Outcome::root_clipped_native_timeout){
            require(config.deadline>0ms&&config.deadline<=fixture_root_timeout&&!cancel.stop_requested(),
                "A native header timeout must occur inside a live root-clipped request");
            throw TransportTimeout("Synthetic native header timeout; private transport detail",
                {TransportTimeoutSource::native_operation,TransportTimeoutPhase::response_headers});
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
Json missing_list_path_error(){
    return {{"error",{
        {"code","invalid_arguments"},
        {"message",R"(Pass a workspace-relative string in path. Use path "." to list the selected workspace folder root.)"},
        {"missing_required",Json::array({"path"})}
    }}};
}
struct ListRecoveryScenario {
    std::string name;
    std::string rejected_call_id;
    std::string rejected_arguments;
    std::string corrected_path;
    Json expected_error;
};
bool listed_fixture(const Json& output,const std::string& marker){
    if(!output.contains("entries")||output.at("truncated")!=false)return false;
    const auto& entries=output.at("entries");
    return std::any_of(entries.begin(),entries.end(),[&](const auto& entry){
        return entry.at("name")==marker;
    });
}
class ListRecoveryProvider final:public AgentModelGateway {
public:
    ListRecoveryProvider(const ListRecoveryScenario& scenario,std::string marker)
        :scenario_(scenario),marker_(std::move(marker)){}
    std::atomic<unsigned> calls=0;
    ModelCompletion complete(const ChatProviderConfig&,const ModelRequest& request,
        ChatCompletionStream::Sink,std::stop_token)override{
        require(request.tools.size()==1&&request.tools.front().name=="list_files",
                "List recovery must retain the exact offered native tool");
        const auto turn=++calls;
        if(turn==1)return {"","","tool_calls","{}",{{scenario_.rejected_call_id,"list_files",scenario_.rejected_arguments}},"[]"};
        require(!request.messages.empty()&&request.messages.back().role==MessageRole::tool,
                "List recovery must consume the committed read result");
        const auto& tool=request.messages.back();
        if(turn==2){
            require(tool.tool_call_id==scenario_.rejected_call_id&&tool.content==scenario_.expected_error.dump(),
                    "The next model request must receive the exact rejected list diagnostic");
            const auto corrected_arguments=Json{{"path",scenario_.corrected_path}}.dump();
            return {"","","tool_calls","{}",{{"corrected-list-path","list_files",corrected_arguments}},"[]"};
        }
        require(turn==3&&tool.tool_call_id=="corrected-list-path"&&listed_fixture(Json::parse(tool.content),marker_),
                "The corrected relative path must return the actual fixture listing");
        return {"Observed the selected workspace directory.","","stop","{}",{},"[]"};
    }
    ResponsesTokenCount count_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context counting is outside the list recovery fixture");
    }
    ResponsesCompactionResult compact_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context compaction is outside the list recovery fixture");
    }
private:
    const ListRecoveryScenario& scenario_;
    std::string marker_;
};
void list_recovery_contract(PersistenceService& store,const AgentSettings& settings,
                            const std::shared_ptr<const BoundProcessExecutable>& image,
                            const ListRecoveryScenario& scenario){
    const auto root=scenario.name+"-recovery-root",session=scenario.name+"-recovery-session";
    const auto marker_name=scenario.name+"-fixture.txt";
    const auto fixture_directory=std::filesystem::u8path(*settings.workspace)/scenario.corrected_path;
    if(scenario.corrected_path!="."){
        require(std::filesystem::create_directory(fixture_directory),"Cannot prepare the list recovery subdirectory");
    }
    {
        std::ofstream marker(fixture_directory/marker_name,std::ios::binary);
        marker<<"Ordinary fixture file.";
        marker.close();
        require(bool(marker),"Cannot prepare actual list recovery fixture");
    }
    const auto gateway=std::make_shared<ListRecoveryProvider>(scenario,marker_name);
    store.create_session(session,"Recover a rejected list request").get();
    {
        ExecutionPlatform service(store,settings,1,2,[&](PersistenceService& actual,const AgentSettings& captured){
            return make_agent_worker_coding_executor(actual,captured,image,gateway);
        });
        const auto agents=service.agent_definitions();
        const auto agent=std::find_if(agents.begin(),agents.end(),[](const auto& candidate){return candidate.id=="list.fixture";});
        require(agent!=agents.end(),"Expected list recovery fixture agent was not registered");
        service.select_session_agent(session,*agent,0);
        service.submit(root,session,"List a directory in the selected workspace.");
        const auto until=std::chrono::steady_clock::now()+10s;
        while(!service.idle()&&std::chrono::steady_clock::now()<until)std::this_thread::sleep_for(5ms);
        require(service.idle()&&service.healthy()&&store.run(root).get().state==RunState::completed,
                "A rejected list request must allow correction in the same native worker run");
    }
    const auto events=store.events(root).get();
    const auto with_call=[&](std::string_view kind,std::string_view id){
        return std::find_if(events.begin(),events.end(),[&](const auto& event){
            return event.kind==kind&&Json::parse(event.json).value("call_id",std::string{})==id;
        });
    };
    const auto failed=with_call("tool.failed",scenario.rejected_call_id);
    require(failed!=events.end()&&Json::parse(failed->json).at("data")==scenario.expected_error,
            "The rejected read must be a normal tool.failed with the exact diagnostic");
    const auto claimed=with_call("worker.read.claimed",scenario.rejected_call_id);
    require(claimed!=events.end(),"The malformed request must reach the backend-owned read host");
    const auto attempt=Json::parse(claimed->json).at("attempt_id").get<std::string>();
    const auto rejected=store.agent_worker_read_claim(root,attempt,scenario.rejected_call_id).get();
    require(rejected.state=="returned"&&!rejected.success&&!rejected.dispatched&&
            rejected.invocation.arguments_json==scenario.rejected_arguments&&rejected.actual_output_json==scenario.expected_error.dump(),
            "The malformed read must settle with its original arguments, exact output and zero dispatch");
    const auto history=store.run_history(root).get();
    require(std::any_of(history.begin(),history.end(),[&](const auto& message){
        if(message.role!="tool")return false;
        const auto payload=Json::parse(message.json);
        return payload.at("tool_call_id")==scenario.rejected_call_id&&payload.at("content")==rejected.actual_output_json;
    }),"The rejected read's exact output must survive in committed history");
    const auto dispatch=with_call("worker.read.dispatching","corrected-list-path");
    const auto completed=with_call("tool.completed","corrected-list-path");
    require(dispatch!=events.end()&&completed!=events.end()&&
            failed->sequence<dispatch->sequence&&dispatch->sequence<completed->sequence&&
            listed_fixture(Json::parse(completed->json).at("data"),marker_name)&&
            std::count_if(events.begin(),events.end(),[](const auto& event){return event.kind=="worker.read.dispatching";})==1,
            "Only the corrected list may dispatch and complete with real workspace data");
    const auto corrected_attempt=Json::parse(dispatch->json).at("attempt_id").get<std::string>();
    const auto corrected=store.agent_worker_read_claim(root,corrected_attempt,"corrected-list-path").get();
    require(corrected.success&&corrected.dispatched&&corrected.invocation.folder_id==corrected.invocation.workspace_id&&
            Json::parse(corrected.invocation.arguments_json)==Json{{"path",scenario.corrected_path}},
            "The corrected list must omit the folder ID and dispatch through the captured primary folder");
    require(gateway->calls==3&&store.root_budget(root).get().model_calls_reserved==3&&store.operations(root).get().empty(),
            "List recovery must use three observed model requests and create no effect or approval");
}

constexpr std::array read_feedback_calls{"feedback-read-one","feedback-read-two","feedback-read-three","feedback-read-next"};
const Json expected_read_feedback={
    {"identical_observations",3},
    {"guidance","Use this file observation to take the next coding or validation step. Inspect a different file or request a focused range if more evidence is needed. Read this file again if it may have changed. Report the blocker if you cannot proceed."}
};
class ReadFeedbackProvider final:public AgentModelGateway {
public:
    ReadFeedbackProvider(const Json& repeated,const Json& next):repeated_(repeated),next_(next){}
    std::atomic<unsigned> calls=0;
    ModelCompletion complete(const ChatProviderConfig&,const ModelRequest& request,
        ChatCompletionStream::Sink,std::stop_token)override{
        const auto turn=++calls;
        require(turn<=5&&request.tools.size()==1&&request.tools.front().name=="read_file",
                "Read feedback must retain the single native read tool");
        const auto& definition=request.tools.front();
        if(turn==1){
            original_definition_=definition;
        }else{
            require(definition.description==original_definition_.description&&definition.input_schema_json==original_definition_.input_schema_json,
                    "Read feedback must keep the native tool description and schema unchanged");
            require(!request.messages.empty()&&request.messages.back().role==MessageRole::tool&&
                    request.messages.back().tool_call_id==read_feedback_calls.at(turn-2),
                    "The current read must retain its original provider call ID");
            auto output=Json::parse(request.messages.back().content);
            const auto feedback_count=std::count_if(request.messages.begin(),request.messages.end(),[](const auto& message){
                return message.role==MessageRole::tool&&Json::parse(message.content).contains("native_read_feedback");
            });
            if(turn==4){
                const auto retained_reads=std::count_if(request.messages.begin(),request.messages.end(),[](const auto& message){
                    return message.role==MessageRole::tool;
                });
                require(retained_reads==1&&feedback_count==1&&output.at("native_read_feedback")==expected_read_feedback,
                        "The third identical read must carry the exact model-only advisory on the sole retained result");
                output.erase("native_read_feedback");
            }else{
                require(feedback_count==0,"The first two reads and a subsequent distinct read must carry no duplicate advisory");
            }
            require(output==(turn==5?next_:repeated_),"The model must still receive the complete scoped read observation");
        }
        if(turn==5)return {"Read the next file after the advisory.","","stop","{}",{},"[]"};
        const auto& next_read=turn==4?next_:repeated_;
        const auto arguments=Json{{"path",next_read.at("path")},{"folder_id",next_read.at("folder_id")}}.dump();
        return {"","","tool_calls","{}",{{read_feedback_calls.at(turn-1),"read_file",arguments}},"[]"};
    }
    ResponsesTokenCount count_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context counting is outside the read feedback fixture");
    }
    ResponsesCompactionResult compact_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context compaction is outside the read feedback fixture");
    }
private:
    const Json& repeated_;
    const Json& next_;
    ModelToolDefinition original_definition_;
};

void read_feedback_contract(PersistenceService& store,const AgentSettings& settings,
                            const std::shared_ptr<const BoundProcessExecutable>& image){
    const std::string root="read-feedback-root",session="read-feedback-session";
    const auto workspace=std::filesystem::u8path(*settings.workspace);
    const auto identity=WorkspaceTools(*settings.workspace).identity();
    const auto make_observation=[&](const char* path,const char* content){
        std::ofstream file(workspace/path,std::ios::binary);
        file<<content;
        file.close();
        require(bool(file),"Cannot prepare the native read feedback fixture files");
        return Json{{"path",path},{"content",content},{"workspace_id",identity},{"folder_id",identity},{"workspace_revision",1}};
    };
    const auto repeated=make_observation("feedback-first.cpp","int first() { return 1; }\n");
    const auto next=make_observation("feedback-next.cpp","int next() { return 2; }\n");
    const auto gateway=std::make_shared<ReadFeedbackProvider>(repeated,next);
    auto read_settings=settings;
    read_settings.tool_allowlist=std::vector<std::string>{"read_file"};
    store.create_session(session,"Continue after repeated file reads").get();
    {
        ExecutionPlatform service(store,read_settings,1,2,[&](PersistenceService& actual,const AgentSettings& captured){
            return make_agent_worker_coding_executor(actual,captured,image,gateway);
        });
        service.submit(root,session,"Inspect the source before continuing.");
        const auto until=std::chrono::steady_clock::now()+10s;
        while(service.healthy()&&!service.idle()&&std::chrono::steady_clock::now()<until)std::this_thread::sleep_for(5ms);
        require(service.healthy()&&service.idle()&&store.run(root).get().state==RunState::completed,
                "The real coding worker must continue to a different file and complete after read feedback");
    }

    const auto events=store.events(root).get();
    const auto history=store.run_history(root).get();
    std::vector<Json> stored_tools;
    for(const auto& message:history)if(message.role=="tool")stored_tools.push_back(Json::parse(message.json));
    require(stored_tools.size()==read_feedback_calls.size(),"Projection must preserve all four original canonical tool records");
    for(std::size_t index=0;index<read_feedback_calls.size();++index){
        const auto* call=read_feedback_calls[index];
        const auto& expected=index+1==read_feedback_calls.size()?next:repeated;
        const auto claimed=std::find_if(events.begin(),events.end(),[&](const auto& event){
            return event.kind=="worker.read.claimed"&&Json::parse(event.json).at("call_id")==call;
        });
        require(claimed!=events.end(),"Every distinct read call ID must acquire a durable native claim");
        const auto attempt=Json::parse(claimed->json).at("attempt_id").get<std::string>();
        const auto receipt=store.agent_worker_read_claim(root,attempt,call).get();
        require(receipt.state=="returned"&&receipt.success&&receipt.dispatched&&receipt.actual_output_json==expected.dump(),
                "The original read claim must retain exact native bytes and a real dispatch");
        require(stored_tools[index]==Json{{"tool_call_id",call},{"content",receipt.actual_output_json}},
                "The canonical history must preserve each exact raw read under its own call ID");
    }
    std::size_t scopes=0;
    for(const auto& event:events){
        if(event.kind!="agent.repository_scope")continue;
        const auto payload=Json::parse(event.json);
        if(++scopes==4){
            require(payload.at("file_read_feedback_observations").is_number_integer()&&payload.at("file_read_feedback_observations")==3,
                    "The threshold model request must have one durable observation count of three");
        }else{
            require(!payload.contains("file_read_feedback_observations"),"Early reads and later progress must not receive a feedback receipt");
        }
    }
    require(scopes==5&&gateway->calls==5&&store.root_budget(root).get().model_calls_reserved==5&&store.operations(root).get().empty(),
            "The fixture must use five actual synthetic model calls and no effects or approval records");
}

constexpr std::array placement_prompts{"Use the explicit process agent.","Continue with the default agent."};
constexpr std::array placement_answers{"The explicit process turn finished.","The default agent turn finished."};
class PlacementSwitchProvider final:public AgentModelGateway {
public:
    std::atomic<unsigned> calls=0;
    ModelCompletion complete(const ChatProviderConfig&,const ModelRequest& request,
        ChatCompletionStream::Sink,std::stop_token)override{
        const auto turn=++calls;
        require(turn<=placement_prompts.size()&&!request.messages.empty()&&
                request.messages.back().role==MessageRole::user&&request.messages.back().content==placement_prompts.at(turn-1),
                "Each worker must deliver its own admitted user prompt to the provider");
        if(turn==1){
            require(request.tools.empty(),"The explicit process preset must keep its empty tool selection");
        }else{
            const auto prior_answer=std::find_if(request.messages.begin(),request.messages.end(),[](const auto& message){
                return message.role==MessageRole::assistant&&message.content==placement_answers.front();
            });
            require(prior_answer!=request.messages.end(),"The default worker must retain the first turn as conversation context");
        }
        return {placement_answers.at(turn-1),"","stop","{}",{},"[]"};
    }
    ResponsesTokenCount count_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context counting is outside the placement fixture");
    }
    ResponsesCompactionResult compact_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Context compaction is outside the placement fixture");
    }
};

void placement_switch_contract(PersistenceService& store,const AgentSettings& settings,
                               const std::shared_ptr<const BoundProcessExecutable>& image){
    const std::string session="placement-switch-session";
    store.create_session(session,"Keep working after clearing the process preset").get();
    const auto gateway=std::make_shared<PlacementSwitchProvider>();
    ExecutionPlatform service(store,settings,1,2,[&](PersistenceService& actual,const AgentSettings& captured){
        return make_agent_worker_coding_executor(actual,captured,image,gateway);
    });
    const auto agents=service.agent_definitions();
    const auto explicit_process=std::find_if(agents.begin(),agents.end(),[](const auto& agent){
        return agent.id=="deadline.fixture";
    });
    require(explicit_process!=agents.end(),"Placement fixture needs the existing explicit process preset");
    const auto selected=service.select_session_agent(session,*explicit_process,0);
    require(selected.selected&&selected.selected->placement=="process","First turn must pin explicit process placement");
    const auto run_turn=[&](const std::string& root,std::size_t index){
        service.submit(root,session,placement_prompts.at(index));
        const auto until=std::chrono::steady_clock::now()+10s;
        while(service.healthy()&&!service.idle()&&std::chrono::steady_clock::now()<until)std::this_thread::sleep_for(5ms);
        require(service.healthy()&&service.idle()&&store.run(root).get().state==RunState::completed,
                "Changing agent selection must let both turns complete and keep the owner healthy");
        const auto history=store.task_history(root).get();
        require(history&&history->size()==2&&history->front().role=="user"&&history->back().role=="assistant",
                "Each root must link only its own prompt and assistant receipt");
        const auto prompt=Json::parse(history->front().json);
        require(prompt.at("content")==placement_prompts.at(index)&&
                Json::parse(history->back().json).at("content")==placement_answers.at(index),
                "The two roots must retain their own exact user and assistant text");
        if(index==0){
            require(prompt.at("agent_profile").at("placement")=="process","The first root must retain its explicit placement");
        }else{
            require(!prompt.contains("agent_profile"),"Clearing selection must save the next root without an explicit profile");
        }
        const auto events=store.events(root).get();
        const auto admitted=std::find_if(events.begin(),events.end(),[](const auto& event){return event.kind=="worker.lease.admitted";});
        require(admitted!=events.end(),"Each root must launch a real SDK-connected worker");
        const auto generation=Json::parse(admitted->json).at("generation").get<std::string>();
        const auto lease=store.agent_worker_lease(generation).get();
        require(lease.state=="retired"&&observe_owner_exit(lease.spec.pid,lease.spec.creation_time,0).exited&&
                store.root_budget(root).get().model_calls_reserved==1&&store.operations(root).get().empty(),
                "Each worker must exit after one model call and zero effects");
        return generation;
    };
    const auto first=run_turn("placement-switch-explicit",0);
    const auto cleared=service.select_session_agent(session,std::nullopt,selected.revision);
    require(!cleared.selected,"The second turn must use inherited execution placement");
    const auto second=run_turn("placement-switch-default",1);
    require(first!=second&&gateway->calls==2,"Two consecutive turns must use distinct supervised generations under one owner");
}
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
            settings.a2a_enabled=false;settings.run_timeout=fixture_root_timeout;
            settings.process_profiles.push_back({"fixture-process",argv[3],1,{}});
            AgentDefinitionStore(store).apply("agents:\n  - id: deadline.fixture\n    mode: primary\n    placement: process\n    model_id: deadline-fixture\n    instructions: Observe the provider outcome.\n    tools: []\n  - id: process.fixture\n    mode: primary\n    placement: process\n    model_id: deadline-fixture\n    instructions: Observe the process-only provider outcome.\n    tools: [run_process]\n  - id: list.fixture\n    mode: primary\n    placement: process\n    model_id: deadline-fixture\n    instructions: Inspect the selected workspace root.\n    tools: [list_files]\n");
            const auto image=ForegroundProcess::bind_executable(argv[3]);
            for(const auto outcome:{Outcome::request_timeout,Outcome::root_clipped_timeout,Outcome::root_clipped_native_timeout,
                                   Outcome::input_limit,Outcome::other_bad_request,Outcome::invalid_action}){
                std::string label;
                switch(outcome){
                case Outcome::request_timeout:label="request-timeout";break;
                case Outcome::root_clipped_timeout:label="root-clipped-timeout";break;
                case Outcome::root_clipped_native_timeout:label="root-clipped-native-timeout";break;
                case Outcome::input_limit:label="input-limit";break;
                case Outcome::other_bad_request:label="other-bad-request";break;
                case Outcome::invalid_action:label="invalid-action";break;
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
                if(outcome==Outcome::invalid_action){
                    require(count("agent.invalid_proposal")==1&&count("model.provider_error")==1&&
                        Json::parse(find("model.provider_error")->json).at("code")=="chat_action_fields_invalid",
                        "Adapter diagnostics must preserve the original protocol error");
                }
                const bool native_timeout=outcome==Outcome::root_clipped_native_timeout;
                const bool timed_out=outcome==Outcome::request_timeout||outcome==Outcome::root_clipped_timeout||native_timeout;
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
                if(outcome==Outcome::request_timeout||native_timeout){
                    Json exact={{"attempt_id",attempt},{"generation",generation}};
                    if(native_timeout){
                        exact["source"]="native_operation";
                        exact["phase"]="response_headers";
                    }
                    require(request_timeout!=events.end()&&count("worker.model.request_timeout")==1&&
                            cause->sequence<request_timeout->sequence&&request_timeout->sequence<failed->sequence&&
                            Json::parse(request_timeout->json)==exact,
                            "Request timeout needs its exact attempt receipt before terminalization");
                }else{
                    require(request_timeout==events.end(),"Untyped root-clipped and HTTP outcomes must not claim a request timeout");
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
            list_recovery_contract(store,settings,image,{
                "list-path","omitted-list-path","{}",".",missing_list_path_error()
            });
            list_recovery_contract(store,settings,image,{
                "list-folder","invalid-list-folder",R"({"folder_id":"all-your-base","path":"."})","all-your-base",
                {{"error",{
                    {"code","invalid_workspace_folder"},
                    {"message",R"(Use a registered workspace folder ID in folder_id, or omit folder_id to select the primary folder. Use path for a relative directory. Use path "." to list the selected folder root.)"}
                }}}
            });
            read_feedback_contract(store,settings,image);
            placement_switch_contract(store,settings,image);
            store.close();
        }
        require(std::filesystem::canonical(directory).parent_path()==parent&&directory.filename().string().starts_with("model-deadline-"),"Fixture cleanup escaped its build directory");
        std::filesystem::remove_all(directory);
        std::cout<<"Provider deadlines and HTTP failures preserved through native worker retirement, including the fixed input-limit diagnostic.\n";
        return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<"; retained fixture: "<<directory<<'\n';return 1;}
}

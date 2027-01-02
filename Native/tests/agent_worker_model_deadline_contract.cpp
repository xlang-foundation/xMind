#include "agentflow/agent_coding_workflow.hpp"
#include "../src/cantorserve_actions.hpp"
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
    {
        const auto log=cantorserve::review_log(Json{{"data",std::string(1200,'x')+"\nCase ***Failed\nreason\n"+std::string(800,'y')},{"tail_data","failed summary"}});
        require(log.find("reason")!=log.npos&&log.ends_with("failed summary")&&log.size()<1200,"failed diagnostic and tail");
    }
    {
        ModelCompletion query{R"(["search","project/src","example"])","","stop"};
        cantorserve::review_proposal(query,Json::array());
        require(Json::parse(query.content.substr(7)).at("tool")=="search_files","project search");
        ModelCompletion invalid{R"(["process","unknown","-V"])","","stop"};
        bool rejected=false;
        try{cantorserve::review_proposal(invalid,Json::array({"runner"}));}catch(const ModelProtocolError&){rejected=true;}
        require(rejected,"unregistered project command");
    }
    {
        ModelMessage call{MessageRole::assistant,""};
        call.tool_calls.emplace_back();
        call.tool_calls.back().id="a";
        call.tool_calls.back().name="list_files";
        ModelMessage result{MessageRole::tool,R"({"error":{"code":"repository_instructions_required"}})"};
        result.tool_call_id="a";
        std::vector<ModelMessage> history{{MessageRole::system,"updated guidance"},{MessageRole::user,"task"},call,result};
        const auto check=[&](std::size_t count){
            cantorserve::omit_guidance_blocked_reads(history,2);
            require(history.size()==count&&history.front().content=="updated guidance","guidance projection");
        };
        history.back().tool_call_id="other";check(4);
        history.back()=result;history[2].tool_calls.front().name="run_process";check(4);
        history[2]=call;history.back().content=R"({"error":{"code":"access_denied"}})";check(4);
        history.back()=result;check(2);
    }
    {
        const auto programs=Json::array({"runner"});
        ModelCompletion proposal{R"(PROCESS ["runner","a b","--check"])","","stop"};
        cantorserve::process_proposal(proposal,programs);
        require(proposal.content.starts_with("ACTION ")&&Json::parse(proposal.content.substr(7)).at("arguments")==
            Json{{"profile","runner"},{"arguments",Json::array({"a b","--check"})}},"Preserve exact program arguments");
        for(auto text:{R"(PROCESS ["other","test"])",R"(PROCESS ["runner",{}])",R"(PROCESS ["runner","x"] and run)"}){
            ModelCompletion invalid{text,"","stop"};
            bool rejected=false;
            try{cantorserve::process_proposal(invalid,programs);}catch(const ModelProtocolError&){rejected=true;}
            require(rejected,"Reject ambiguous verification commands");
        }
    }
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
    require(full.find("prefer create_file when available")!=std::string::npos&&
            full.find("start immediately with + lines and omit @@")!=std::string::npos,
            "New-file guidance must distinguish creation from update hunks");
    require(full.find("preserve failing inputs, assertions and test discovery")!=std::string::npos,"Repairs must retain regression coverage");
    require(full.find("Follow next_offset")!=std::string::npos,"Retain document paging guidance");
    require(full.find("It includes all ancestors.")!=std::string::npos,
            "A single target guidance read must cover its parents");
    require(full.find("in one response")==std::string::npos,
            "Shared workflow must allow protocols that support only one action at a time");
#ifdef _WIN32
    require(full.find("Respect no-popup requirements")!=std::string::npos,"Retain Windows process guidance");
    constexpr auto expected="c6ede593b790664d945c3c630121f933a12196c89f0be45672a2b05a9bd1089b";
#else
    constexpr auto expected="23e8b74a7e22f7624bfe3704551984fedf399b7ac6c35f61c584b36f4c02481c";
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
        require(Json::parse(tool.content).at("path")==scenario_.corrected_path,
                "Native listing must identify the directory used for subsequent source selection");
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

class EmptyReplyProvider final:public AgentModelGateway {
public:
    explicit EmptyReplyProvider(std::string scenario):mode(std::move(scenario)){}
    std::string mode;
    std::atomic<unsigned> calls=0;
    ModelCompletion complete(const ChatProviderConfig& config,const ModelRequest& request,
        ChatCompletionStream::Sink sink,std::stop_token)override{
        const auto turn=++calls;
        if(mode.starts_with("header-")||mode.starts_with("upstream-")){
            if(mode.ends_with("-after")&&turn==1)
                return {"","","tool_calls","{}",{{"timeout-write","create_file",
                    Json{{"path",mode+".txt"},{"content","once"}}.dump()}},"[]"};
            if(mode.ends_with("-after")){
                require(request.messages.back().role==MessageRole::tool&&request.messages.back().tool_call_id=="timeout-write",
                        "Timeout retry lost the completed command");
                if(turn==3){
                    require((request.messages.front().content.find("Use a short response")!=std::string::npos)==
                        mode.starts_with("upstream-"),"Missing timeout-specific guidance");
                    return {"Finished.","","stop","{}",{},"[]"};
                }
            }
            if(mode.starts_with("upstream-")&&!(mode=="upstream-header"&&turn>1)){
                sink({"model.http_response",mode=="upstream-uncorrelated"?R"({"status":200})":
                    R"({"status":200,"request_id":"req_123456789012345678901234567890ab"})"});
                sink({"model.http_first_body","{}"});
                if(mode=="upstream-partial")sink({"model.text",R"({"text":"partial"})"});
                if(mode=="upstream-usage")sink({"model.usage",R"({"prompt_tokens":17,"completion_tokens":4,"total_tokens":21})"});
                throw ModelProtocolError("Chat provider reported a request timeout");
            }
            if(mode=="header-partial")sink({"model.text",R"({"text":"partial"})"});
            throw TransportTimeout("Header timeout",{TransportTimeoutSource::deadline,TransportTimeoutPhase::response_headers});
        }
        if(mode=="cap"){
            require(config.document_after_empty_stream==(turn%2==0),"A new step must start in normal mode");
            if(turn%2==0)return {"","","tool_calls","{}",{{"inspect-"+std::to_string(turn),"list_files",
                Json{{"path","step-"+std::to_string(turn)}}.dump()}},"[]"};
            sink({"model.http_response",R"({"status":200,"request_id":"req_123456789012345678901234567890ab"})"});
            sink({"model.http_first_body","{}"});
            sink({"model.usage",R"({"prompt_tokens":17,"completion_tokens":4,"total_tokens":21})"});
            throw ModelProtocolError("Invalid review choice");
        }
        if(mode=="progress"){
            require(config.document_after_empty_stream==(turn==2||turn==4),"Retry format leaked between steps");
            const bool coding=std::any_of(request.tools.begin(),request.tools.end(),[](const auto& t){return t.name=="run_process";});
            require(config.retry_after_tool==(turn==4&&coding),"Only correct after a recorded tool result");
            if(turn==2)return {"","","tool_calls","{}",{{"progress-write","create_file",R"({"path":"progress.txt","content":"once"})"}},"[]"};
            if(turn>=3){
                require(request.messages.back().role==MessageRole::tool&&request.messages.back().tool_call_id=="progress-write",
                        "Second correction lost the approved operation");
                if(turn==4)return {"Finished.","","stop","{}",{},"[]"};
                sink({"model.http_response",R"({"status":200,"request_id":"req_123456789012345678901234567890ab"})"});
                sink({"model.http_first_body","{}"});
                sink({"model.usage",R"({"prompt_tokens":17,"completion_tokens":4,"total_tokens":21})"});
                throw ModelProtocolError("Invalid review choice");
            }
        }
        if(mode=="after"&&turn==1)
            return {"","","tool_calls","{}",{{"write-once","create_file",R"({"path":"once.txt","content":"once"})"}},"[]"};
        const auto first=mode=="after"?2u:1u;
        if(mode=="after")require(request.messages.back().role==MessageRole::tool&&
            request.messages.back().tool_call_id=="write-once","Recovery lost the approved result");
        require(config.document_after_empty_stream==(turn>first),"Document mode must require an empty stream");
        require(config.retry_named_action==(turn>first&&mode=="proposal-trailing"),"Incorrect retry protocol");
        if(turn>first){
            const auto hint=(mode=="invalid"||mode=="unavailable"||mode.starts_with("proposal"))?"last proposed action was invalid":"last response was empty";
            require(request.messages.front().role==MessageRole::system&&
                    request.messages.front().content.find(hint)!=std::string::npos,"Missing rejection-specific correction");
            require((request.messages.front().content.find("extra characters after a complete JSON object")!=std::string::npos)
                    ==(mode=="proposal-trailing"),"Trailing-content correction must match the rejected shape");
            require((request.messages.front().content.find("standalone patch")!=std::string::npos)
                    ==(mode=="proposal-patch"),"Only a rejected patch envelope may trigger patch guidance");
        }
        if(turn==first||mode=="twice"){
            sink({"model.http_response",R"({"status":200,"request_id":"req_123456789012345678901234567890ab"})"});
            sink({"model.http_first_body","{}"});
            if(mode=="unavailable"||mode=="invalid"||mode=="invalid-partial"||mode.starts_with("proposal")){
                for(int i=0;i<8;++i)sink({"model.text",R"({"text":"","pending":true})"});
                if(mode.starts_with("proposal")){
                    for(const auto* kind:{"tool","command","edit","create"})
                        sink({"model.text",std::string(R"({"text":"","pending":true,"draft":")")+kind+R"("})"});
                }
            }
            if(mode=="partial")sink({"model.text",R"({"text":"partial"})"});
            sink({"model.usage",R"({"prompt_tokens":17,"completion_tokens":4,"total_tokens":21})"});
            if(mode=="unavailable"||mode=="invalid"||mode=="invalid-partial"||mode.starts_with("proposal")){
                if(mode=="unavailable")throw ModelProtocolError("Invalid or unavailable text action");
                if(mode=="invalid-partial"||mode=="proposal-partial"||mode=="proposal-vector-partial")
                    sink({"model.text",R"({"text":"already visible"})"});
                if(mode=="proposal-vector"||mode=="proposal-vector-partial")throw ModelProtocolError("Unexpected argument vector");
                if(mode=="proposal-patch"){
                    sink({"agent.invalid_proposal",R"({"shape":"bare_patch","transport":"stream"})"});
                    throw ModelProtocolError("Malformed text action");
                }
                if(mode=="proposal-trailing"){
                    sink({"agent.invalid_proposal",R"({"shape":"trailing_content","transport":"stream"})"});
                    throw ModelProtocolError("Invalid action fields");
                }
                if(mode.starts_with("proposal")){
                    sink({"agent.invalid_proposal",R"({"shape":"edit_anchors","transport":"stream"})"});
                    throw ModelProtocolError("Invalid edit block");
                }
                throw ModelProtocolError("Invalid review choice");
            }
            sink({"agent.empty_stream",R"({"auxiliary_output":false,"content_field":true,"content_state":"empty","message_field":false})"});
            throw ModelProtocolError("Empty text action response");
        }
        return {"Finished.","","stop","{}",{},"[]"};
    }
    ResponsesTokenCount count_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Unexpected count");
    }
    ResponsesCompactionResult compact_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{
        throw std::logic_error("Unexpected compact");
    }
};
void empty_reply_contract(PersistenceService& store,AgentSettings settings,
    const std::shared_ptr<const BoundProcessExecutable>& image){
    // Inject the gateway, never contact the public endpoint.
    settings.provider.endpoint="https://serve.cantorai.com/v1/chat/completions";
    settings.provider.model="gpt-oss-120b-4080x2";
    for(const std::string mode:{"before","after","progress","cap","twice","partial","invalid","unavailable","invalid-partial",
        "proposal","proposal-trailing","proposal-patch","proposal-vector","proposal-vector-partial","proposal-partial","header-after","header-twice","header-partial",
        "upstream-after","upstream-twice","upstream-header","upstream-partial","upstream-uncorrelated","upstream-usage"}){
        if(mode=="cap")for(int turn:{2,4,6})
            std::filesystem::create_directories(std::filesystem::u8path(*settings.workspace)/("step-"+std::to_string(turn)));
        const bool timeout_mode=mode.starts_with("header-")||mode.starts_with("upstream-");
        if(timeout_mode){
            settings.run_timeout=180s;
            settings.provider.deadline=90s;
        }
        const auto root="empty-"+mode,session=root+"-session";
        const auto gateway=std::make_shared<EmptyReplyProvider>(mode);
        store.create_session(session,"Empty model reply").get();
        ExecutionPlatform service(store,settings,1,2,[&](PersistenceService& actual,const AgentSettings& captured){
            return make_agent_worker_coding_executor(actual,captured,image,gateway);
        });
        service.submit(root,session,"Perform the selected task.");
        const auto until=std::chrono::steady_clock::now()+10s;
        while(!service.idle()&&std::chrono::steady_clock::now()<until){
            for(const auto& op:store.operations(root).get())if(op.state==OperationState::awaiting_approval){
                require((mode=="after"||mode=="progress"||mode=="header-after"||mode=="upstream-after")&&op.spec.tool=="create_file","Unexpected operation");
                store.decide_operation(op.id,OperationDecision::allow,"fixture-controller").get();
            }
            std::this_thread::sleep_for(5ms);
        }
        const auto events=store.events(root).get();
        if(timeout_mode){
            const bool after=mode.ends_with("-after");
            const bool ineligible=mode.ends_with("-partial")||mode=="upstream-uncorrelated"||mode=="upstream-usage";
            const int calls=after?3:ineligible?1:2;
            if(gateway->calls!=calls||store.run(root).get().state!=(after?RunState::completed:RunState::failed)){
                std::cerr<<mode<<" calls "<<gateway->calls<<" reserved "<<store.root_budget(root).get().model_calls_reserved<<std::endl;
                for(const auto& e:events)std::cerr<<e.kind<<" ";
            }
            require(service.idle()&&service.healthy()&&gateway->calls==calls&&
                store.root_budget(root).get().model_calls_reserved==calls&&
                store.run(root).get().state==(after?RunState::completed:RunState::failed),"Incorrect model timeout recovery");
            require(std::count_if(events.begin(),events.end(),[](const auto& e){return e.kind=="agent.model_timeout_retry";})==(ineligible?0:1),
                "Retry requires a single silent model timeout");
            const auto operations=store.operations(root).get();
            require(after?(operations.size()==1&&operations.front().state==OperationState::succeeded):operations.empty(),
                "A model timeout must never replay completed tools");
            continue;
        }
        const bool partial=mode=="partial"||mode=="invalid-partial"||mode=="proposal-partial"||mode=="proposal-vector-partial";
        const auto expected=mode=="cap"?7:mode=="progress"?4:mode=="after"?3:partial?1:2;
        const auto success=mode=="progress"||mode=="before"||mode=="after"||mode=="invalid"||mode=="unavailable"||
            mode=="proposal"||mode=="proposal-trailing"||mode=="proposal-patch"||mode=="proposal-vector";
        if(gateway->calls!=expected||store.run(root).get().state!=(success?RunState::completed:RunState::failed)){
            std::cerr<<mode<<" calls "<<gateway->calls<<std::endl;
            for(const auto& e:events)std::cerr<<e.kind<<" ";
            throw std::runtime_error("Unexpected empty response outcome");
        }
        require(service.idle()&&service.healthy()&&store.root_budget(root).get().model_calls_reserved==expected,
                "Every request needs a distinct funded attempt and a terminal worker");
        require(std::count_if(events.begin(),events.end(),[](const auto& e){return e.kind=="worker.model.rejected";})==
                (mode=="cap"?3:mode=="progress"?2:partial?0:1),"Only proven rejections without output may recover within the cap");
        require(std::count_if(events.begin(),events.end(),[](const auto& e){return e.kind=="agent.model_call_limits";})==expected,
                "Each attempt must publish its own clock");
        const auto ops=store.operations(root).get();
        require((mode=="after"||mode=="progress")?(ops.size()==1&&ops.front().state==OperationState::succeeded):ops.empty(),
                "Recovery must not replay an approved effect");
    }
}


namespace {
constexpr auto tree_run="parent-exit-root";
int tree_process(bool helper){
    if(GetConsoleWindow())return 3;
    if(helper){
        std::ofstream out("helper.pid");
        out<<GetCurrentProcessId()<<std::endl;
        out.close();
        Sleep(15000);
        return 4;
    }
    wchar_t image[32768]{};
    const auto length=GetModuleFileNameW(nullptr,image,32768);
    if(!length||length>=32768)return 5;
    std::wstring command=L"\""+std::wstring(image)+L"\" --owned-helper";
    STARTUPINFOW startup{};
    startup.cb=sizeof(startup);
    startup.dwFlags=STARTF_USESHOWWINDOW;
    startup.wShowWindow=SW_HIDE;
    PROCESS_INFORMATION child{};
    if(!CreateProcessW(image,command.data(),nullptr,nullptr,FALSE,CREATE_NO_WINDOW,nullptr,nullptr,&startup,&child))return 6;
    CloseHandle(child.hThread);
    CloseHandle(child.hProcess);
    return 0;
}
class TreeProvider final:public AgentModelGateway {
public:
    std::atomic<unsigned> calls=0;
    ModelCompletion complete(const ChatProviderConfig&,const ModelRequest&,ChatCompletionStream::Sink,std::stop_token)override{
        ++calls;
        return {"","","tool_calls","{}",{{"tree-once","run_process",
            R"({"profile":"fixture-process","arguments":["--owned-parent"],"timeout_ms":2000})"}},"[]"};
    }
    ResponsesTokenCount count_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{throw std::logic_error("Unexpected count");}
    ResponsesCompactionResult compact_context(const ChatProviderConfig&,const ModelRequest&,std::stop_token)override{throw std::logic_error("Unexpected compact");}
};
void check_tree_terminal(PersistenceService& store){
    const auto ops=store.operations(tree_run).get();
    require(ops.size()==1&&ops.front().state==OperationState::uncertain,"An interrupted tree must have one quarantined effect");
    const auto data=Json::parse(ops.front().result_json);
    require(data.at("exit_code")==0&&data.at("termination")=="timed_out"&&data.at("process_tree_retired")==true,
        "Parent exit zero cannot establish success while its helper outlives the command");
    const auto events=store.events(tree_run).get();
    require(store.run(tree_run).get().state==RunState::failed&&
        std::count_if(events.begin(),events.end(),[](const auto& e){return e.kind=="run.failed";})==1,
        "Command timeout must leave exactly one terminal failure");
    const auto admitted=std::find_if(events.begin(),events.end(),[](const auto& e){return e.kind=="worker.lease.admitted";});
    require(admitted!=events.end(),"Missing worker lease");
    const auto lease=store.agent_worker_lease(Json::parse(admitted->json).at("generation").get<std::string>()).get();
    require(lease.state=="retired"&&observe_owner_exit(lease.spec.pid,lease.spec.creation_time,0).exited,
        "Timed-out worker must exit before terminal acceptance");
}
void tree_contract(PersistenceService& store,AgentSettings settings,const std::shared_ptr<const BoundProcessExecutable>& image,
    const std::filesystem::path& self){
    settings.process_profiles.front().executable=self.string();
    const auto gateway=std::make_shared<TreeProvider>();
    store.create_session("tree-session","Parent exits before its helper").get();
    ExecutionPlatform service(store,settings,1,2,[&](PersistenceService& actual,const AgentSettings& captured){
        return make_agent_worker_coding_executor(actual,captured,image,gateway);
    });
    service.submit(tree_run,"tree-session","Exercise a process tree.");
    const auto until=std::chrono::steady_clock::now()+10s;
    HANDLE child=nullptr;
    while(!service.idle()&&std::chrono::steady_clock::now()<until){
        for(const auto& op:store.operations(tree_run).get())if(op.state==OperationState::awaiting_approval){
            require(op.spec.tool=="run_process","Unexpected effect");
            store.decide_operation(op.id,OperationDecision::allow,"fixture-controller").get();
        }
        DWORD pid=0;
        if(!child&&std::ifstream(std::filesystem::u8path(*settings.workspace)/"helper.pid")>>pid)
            child=OpenProcess(SYNCHRONIZE,FALSE,pid);
        std::this_thread::sleep_for(10ms);
    }
    require(child!=nullptr,"Did not observe a running hidden descendant");
    const auto state=WaitForSingleObject(child,0);
    CloseHandle(child);
    require(state==WAIT_OBJECT_0&&gateway->calls==1,"The helper must exit without model replay");
    check_tree_terminal(store);
    require(service.healthy()&&service.idle(),"Owner must drain the failed run without restart");
}
}

int main(int argc,char** argv){
    if(argc==2&&std::string_view(argv[1])=="--owned-parent")return tree_process(false);
    if(argc==2&&std::string_view(argv[1])=="--owned-helper")return tree_process(true);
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
            empty_reply_contract(store,settings,image);
            tree_contract(store,settings,image,std::filesystem::canonical(argv[0]));
            store.close();
        }
        {
            PersistenceService reopened((directory/"state.sqlite").string(),{argv[1],argv[2]});
            check_tree_terminal(reopened);
            reopened.close();
        }
        require(std::filesystem::canonical(directory).parent_path()==parent&&directory.filename().string().starts_with("model-deadline-"),"Fixture cleanup escaped its build directory");
        std::filesystem::remove_all(directory);
        std::cout<<"Provider deadlines and HTTP failures preserved through native worker retirement, including the fixed input-limit diagnostic.\n";
        return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<"; retained fixture: "<<directory<<'\n';return 1;}
}

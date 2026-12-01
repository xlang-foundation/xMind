#include "model_process_failure_feedback_fixture.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/create_executor.hpp"
#include "agentflow/dynamic_plan.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/process_executor.hpp"
#include "agentflow/responses_context.hpp"
#include "agentflow/workspace_tools.hpp"
#include "nlohmann/json.hpp"
#include <cstddef>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace model_process_failure_feedback_fixture {
using namespace agentflow;
using Json=nlohmann::json;
namespace {
void require(bool value,const char* message){if(!value)throw std::runtime_error(message);}
}
void check_sealed_coding_catalogue(PersistenceService& store,const std::string& run_id,
                                   const std::string& workspace_root,const ProcessProfile& profile){
    const auto capabilities=store.dynamic_capabilities(run_id).get();
    require(capabilities.catalogue_finalized,"Production coding command must finalize native planning capabilities");
    WorkspaceTools workspace(workspace_root);
    WorkspaceToolSet members(workspace.identity(),1,{{workspace.identity(),workspace.root_path()}});
    ProcessExecutor process_catalogue(store,workspace,workspace.root_path(),{profile});
    std::vector<ModelToolDefinition> native_tools{CreateExecutor::definition(),process_catalogue.definition()};
    for(const auto& definition:members.definitions())
        if(definition.name=="read_file")native_tools.push_back(definition);
    require(capabilities.tool_catalog_json==seal_dynamic_tool_catalogue(native_tools,"[]"),
            "Sealed planning catalogue must keep the exact native read, create and process schemas");
}

void contract(){
    const auto captured=[](const std::string& text){
        return Json{{"data",text},{"encoding","utf-8"},{"byte_count",text.size()},{"retained_bytes",text.size()}};
    };
    const auto receipt=[&](const std::string& profile,int exit_code,const std::string& operation,const std::string& stdout_text){
        const std::string stderr_text="Observed command diagnostic.\n";
        return Json{{"operation_id",operation},{"job_id",operation},{"profile_id",profile},{"pid",7252},
            {"exit_code",exit_code},{"termination","exited"},{"elapsed_ms",170},{"stdout",captured(stdout_text)},
            {"stderr",captured(stderr_text)},{"truncated",false},{"output_artifact",{{"operation_id",operation},
                {"state","complete"},{"stdout_bytes",stdout_text.size()},{"stderr_bytes",stderr_text.size()}}},
            {"process_tree_retired",true},{"independently_verified",false}};
    };
    const auto append_command=[](ModelRequest& request,const char* id,const Json& arguments,const Json& result){
        request.messages.push_back({MessageRole::assistant,"",{{id,"run_process",arguments.dump()}}});
        request.messages.push_back({MessageRole::tool,result.dump(),{},id});
    };
    const auto unchanged=[](ModelRequest request,const char* message,const std::vector<std::size_t>& pins={}){
        const auto original=encode_agent_model_request(request);
        require(!add_native_process_failure_feedback(request,pins)&&encode_agent_model_request(request)==original,message);
    };

    const auto arguments=Json{{"profile","xlang3"},{"arguments",Json::array({"-m","pytest","-q"})}};
    const auto result=receipt("xlang3",2,"beee486612064b67bc50c071dbb22f78","Actual process output.\n");
    ModelRequest source;source.messages.push_back({MessageRole::user,"Validate the current Python changes."});
    append_command(source,"failed-check",arguments,result);
    const auto source_bytes=encode_agent_model_request(source);
    auto projected=source;
    require(add_native_process_failure_feedback(projected),"An acknowledged current native command with a nonzero exit needs model feedback");
    auto annotated=Json::parse(projected.messages.back().content);
    const auto& feedback=annotated.at("native_process_feedback");
    const auto guidance=feedback.at("guidance").get<std::string>();
    require(feedback.at("status")=="command_failed"&&feedback.at("exit_code")==2&&
            guidance.find("stderr")!=std::string::npos&&guidance.find("stdout")!=std::string::npos&&
            guidance.find("unittest")!=std::string::npos&&guidance.find("discover")!=std::string::npos&&
            guidance.find("-s")!=std::string::npos&&guidance.find("-p")!=std::string::npos&&
            guidance.find("directory")!=std::string::npos&&guidance.find("pattern")!=std::string::npos,
            "Failure feedback must report the actual exit code and show directory-based xlang3 unittest discovery");
    annotated.erase("native_process_feedback");
    require(annotated.dump()==result.dump()&&projected.messages.size()==source.messages.size()&&
            projected.messages.back().tool_call_id=="failed-check"&&
            projected.messages[1].tool_calls.front().arguments_json==arguments.dump()&&
            encode_agent_model_request(source)==source_bytes,
            "Feedback must preserve the exact result fields, tool correlation, arguments and source window");
    unchanged(projected,"Process feedback must be idempotent");

    const auto passed=receipt("xlang3",0,"dc194963a4c8414396002405ee61a5df","Passed.\n").dump();
    auto mixed=source;
    mixed.messages[1].tool_calls.insert(mixed.messages[1].tool_calls.begin(),ModelToolCall{"success","run_process",arguments.dump()});
    mixed.messages.insert(mixed.messages.begin()+2,ModelMessage{MessageRole::tool,passed,{},"success"});
    const auto mixed_source=mixed;
    require(add_native_process_failure_feedback(mixed)&&mixed.messages[2].content==passed&&
            Json::parse(mixed.messages.back().content).contains("native_process_feedback"),
            "Only the latest native command in a mixed tool group should receive its failure feedback");
    auto mixed_latest_success=mixed_source;
    std::swap(mixed_latest_success.messages[1].tool_calls[0],mixed_latest_success.messages[1].tool_calls[1]);
    std::swap(mixed_latest_success.messages[2],mixed_latest_success.messages[3]);
    unchanged(mixed_latest_success,"A later successful native result in the same tool group supersedes an earlier failure");

    ModelRequest generic;generic.messages.push_back({MessageRole::user,"Build the project."});
    append_command(generic,"build",Json{{"profile","cmake"},{"arguments",Json::array({"--build","build"})}},
        receipt("cmake",1,"d45512c9dc094d49b1e865decc947b4b","Compiler output.\n"));
    require(add_native_process_failure_feedback(generic),"Generic commands need native nonzero-exit feedback");
    const auto generic_guidance=Json::parse(generic.messages.back().content).at("native_process_feedback").at("guidance").get<std::string>();
    require(generic_guidance.find("stderr")!=std::string::npos&&generic_guidance.find("stdout")!=std::string::npos&&
            generic_guidance.find("runner")!=std::string::npos&&generic_guidance.find("unittest")==std::string::npos,
            "Generic feedback must point to observed output and available runners without Python-specific commands");

    auto log_source=source;
    const auto long_result=receipt("xlang3",2,"beee486612064b67bc50c071dbb22f78",std::string(20000,'x'));
    log_source.messages.back().content=long_result.dump();
    auto excerpted=log_source;
    require(bound_historical_file_reads(excerpted),"The large native command output should be excerpted");
    const auto before_feedback=excerpted.messages.back().content;
    require(add_native_process_failure_feedback(excerpted),"An excerpted native command must retain failure feedback");
    auto annotated_excerpt=Json::parse(excerpted.messages.back().content);
    require(annotated_excerpt.at("original_observation_sha256")==context_digest(long_result.dump())&&
            annotated_excerpt.at("native_process_feedback").at("exit_code")==2,
            "Command feedback must not change the original observation digest or exit code");
    annotated_excerpt.erase("native_process_feedback");
    require(annotated_excerpt.dump()==before_feedback&&log_source.messages.back().content==long_result.dump(),
            "Feedback must preserve existing head/tail log excerpts and the raw command receipt");

    for(const auto& [field,value]:std::vector<std::pair<const char*,Json>>{
        {"exit_code",0},{"exit_code",2.0},{"termination","timed_out"},{"termination","cancelled"},
        {"process_tree_retired",false},{"profile_id",""},{"profile_id","other-profile"},{"job_id","foreign-job"},
        {"output_artifact",{{"operation_id","foreign-artifact"}}},{"exit_code",nullptr}}){
        auto invalid=source;auto observation=result;observation[field]=value;invalid.messages.back().content=observation.dump();
        unchanged(invalid,"Successful, interrupted or unbound process observations must not acquire failure feedback");
    }
    auto refused=source;refused.messages.back().content=R"({"error":{"code":"process_not_dispatched"}})";
    unchanged(refused,"A command that was not dispatched has no terminal exit feedback");
    for(const auto* mode:{"background","persistent"}){
        auto invalid=source;auto invocation=arguments;invocation[mode]=true;
        invalid.messages[1].tool_calls.front().arguments_json=invocation.dump();
        unchanged(invalid,"Background and persistent process invocations must not acquire foreground exit feedback");
    }
    for(const auto* tool:{"mcp_run_process","wait_process","stop_process"}){
        auto foreign=source;foreign.messages[1].tool_calls.front().name=tool;
        unchanged(foreign,"Other tool results must not acquire native foreground exit feedback");
    }
    auto newer_success=source;
    append_command(newer_success,"success",arguments,receipt("xlang3",0,"dc194963a4c8414396002405ee61a5df","Passed.\n"));
    unchanged(newer_success,"A later successful command must not repeat earlier failure feedback");
    auto newer_read=source;
    newer_read.messages.push_back({MessageRole::assistant,"",{{"later-read","read_file",R"({"path":"fixture.py"})"}}});
    newer_read.messages.push_back({MessageRole::tool,R"({"path":"fixture.py","content":"value = 1"})",{},"later-read"});
    unchanged(newer_read,"A later tool group must not carry stale process feedback");
    auto previous_turn=source;previous_turn.messages.push_back({MessageRole::user,"Check something else."});
    unchanged(previous_turn,"A new user turn must not carry earlier process feedback");
    auto unmatched=source;unmatched.messages.back().tool_call_id="some-other-call";
    unchanged(unmatched,"An uncorrelated tool result must not acquire failure feedback");
    auto opaque=source;opaque.messages[1].provider_items_json=R"([{"opaque":"provider continuation"}])";
    unchanged(opaque,"Opaque provider continuations must remain exact");
    unchanged(source,"Protected process assistant remains exact",{1});
    unchanged(source,"Protected process result remains exact",{2});
    auto canonical=source;
    canonical.canonical_window=parse_responses_canonical_window(R"([{"id":"cmp_process_feedback","type":"compaction","encrypted_content":"fixture"}])");
    unchanged(canonical,"Canonical provider windows must not acquire native process feedback");
}
}

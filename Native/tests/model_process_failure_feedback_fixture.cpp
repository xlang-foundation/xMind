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
void compact_process_history_contract(){
    const auto capture=[](const std::string& data){
        return Json{{"data",data},{"encoding","utf-8"},{"byte_count",data.size()},{"retained_bytes",data.size()},{"truncated",false}};
    };
    const auto append_process=[&](ModelRequest& request,const std::string& id,const std::string& stdout_text){
        const auto operation="operation-"+id;
        const auto output=Json{
            {"profile_id","xlang3"},{"exit_code",2},{"termination","exited"},{"process_tree_retired",true},
            {"operation_id",operation},{"job_id",operation},
            {"output_artifact",{{"operation_id",operation},{"state","complete"},{"stdout_bytes",stdout_text.size()}}},
            {"stdout",capture(stdout_text)},{"stderr",capture("compiler error\n")}
        };
        request.messages.push_back({MessageRole::assistant,"",{{id,"run_process",R"({"profile":"xlang3","arguments":["-m","unittest"]})"}}});
        request.messages.push_back({MessageRole::tool,output.dump(),{},id});
        return request.messages.size()-1;
    };
    const auto unchanged=[](ModelRequest request,const char* message,bool compact=true,std::vector<std::size_t>* protected_indices=nullptr){
        const auto before=encode_agent_model_request(request);
        require(!bound_historical_file_reads(request,protected_indices,nullptr,compact)&&encode_agent_model_request(request)==before,message);
    };

    ModelRequest short_log;
    short_log.messages.push_back({MessageRole::user,"Verify the build."});
    const auto result_index=append_process(short_log,"short-run","one test ran\n");
    unchanged(short_log,"Compact mode must preserve the exact short process receipt");
    auto no_savings=short_log;
    auto receipt=Json::parse(no_savings.messages[result_index].content);
    receipt["stdout"]=capture(std::string(257,'x'));
    receipt["output_artifact"]["stdout_bytes"]=257;
    no_savings.messages[result_index].content=receipt.dump();
    unchanged(no_savings,"Compact mode must preserve a process receipt when excerpt metadata would make it larger");

    const std::string log="first compiler diagnostic \xe4\xb8\xad\n"+std::string(900,'x')+"\nlast compiler diagnostic \xe9\x9b\xaa\n";
    ModelRequest ordinary;
    ordinary.messages.push_back({MessageRole::user,"Verify the build."});
    const auto ordinary_index=append_process(ordinary,"ordinary-run",log);
    unchanged(ordinary,"An ordinary request must preserve an exact roughly 1 KiB process receipt",false);

    auto background=ordinary;
    background.messages[ordinary_index-1].tool_calls[0].arguments_json=R"({"profile":"xlang3","arguments":["-m","unittest"],"background":true})";
    unchanged(background,"Compact mode must leave a background process receipt exact");
    auto hex=ordinary;
    auto hex_receipt=Json::parse(hex.messages[ordinary_index].content);
    hex_receipt["stdout"]={{"data",std::string(2000,'a')},{"encoding","hex"},{"byte_count",1000},{"retained_bytes",1000},{"truncated",false}};
    hex_receipt["output_artifact"]["stdout_bytes"]=1000;
    hex.messages[ordinary_index].content=hex_receipt.dump();
    unchanged(hex,"Compact mode must leave a hexadecimal process receipt exact");
    std::vector<std::size_t> protected_indices{ordinary_index};
    unchanged(ordinary,"Compact mode must leave a protected process receipt exact",true,&protected_indices);

    ModelRequest original;
    original.messages.push_back({MessageRole::user,"Verify the earlier build."});
    const auto older_first=append_process(original,"older-first",log);
    const auto older_latest=append_process(original,"older-latest",log);
    original.messages.push_back({MessageRole::user,"Verify the current build."});
    const auto active_first=append_process(original,"active-first",log);
    const auto active_middle=append_process(original,"active-middle",log);
    const auto active_latest=append_process(original,"active-latest",log);
    const auto original_wire=encode_agent_model_request(original);
    auto compact=original;
    require(bound_historical_file_reads(compact,nullptr,nullptr,true)&&encode_agent_model_request(compact).size()<original_wire.size(),
        "Compact process history must reduce the encoded request");
    const auto escaped_text_bytes=[](const Json& text){
        const auto quoted=text.dump();
        return Json(quoted.substr(1,quoted.size()-2)).dump().size()-2;
    };
    require(compact.messages.size()==original.messages.size(),"Compact process excerpts must retain complete tool pairs");
    for(const bool small:{true,false}){
        ModelRequest failed;
        failed.messages.push_back({MessageRole::user,"Run the checks."});
        const auto index=append_process(failed,"broken",std::string(10000,'a')+"\ncheck ***Failed\nmissing resource\n"+std::string(10000,'b'));
        const auto raw=failed.messages[index].content;
        require(bound_historical_file_reads(failed,nullptr,nullptr,small),"Failed log must be bounded");
        const auto value=Json::parse(failed.messages[index].content);
        const auto& output=value.at("stdout");
        require(output.at("diagnostic_excerpt").get<std::string>().find("missing resource")!=std::string::npos,
            "A failure in the omitted middle must stay visible");
        if(small)require(escaped_text_bytes(output.at("diagnostic_excerpt"))+escaped_text_bytes(output.at("data"))+
            escaped_text_bytes(output.at("tail_data"))+escaped_text_bytes(value.at("stderr").at("data"))<=256,
            "The diagnostic must share the escaped stream allowance");
        else require(value.at("original_observation_sha256")==context_digest(raw),"Keep the exact original receipt digest");
    }
    auto restored=compact;
    const auto check_receipt=[&](std::size_t index){
        const auto raw=Json::parse(original.messages[index].content);
        auto value=Json::parse(compact.messages[index].content);
        require(value.at("historical_process_excerpt")==true,"Compact excerpts must identify omitted process log content");
        value.erase("historical_process_excerpt");
        std::size_t bytes=0;
        for(const auto* channel:{"stdout","stderr"}){
            auto& stream=value.at(channel);
            bytes+=escaped_text_bytes(stream.at("data"));
            if(!stream.contains("historical_excerpt"))continue;
            const auto data=raw.at(channel).at("data").get<std::string>();
            const auto prefix=stream.at("data").get<std::string>(),suffix=stream.at("tail_data").get<std::string>();
            require(stream.at("historical_excerpt")==true&&data.starts_with(prefix)&&data.ends_with(suffix)&&
                stream.at("original_data_bytes")==data.size()&&stream.at("omitted_data_bytes")==data.size()-prefix.size()-suffix.size(),
                "Compact excerpts must retain exact prefix and suffix text with actual omission accounting");
            bytes+=escaped_text_bytes(stream.at("tail_data"));
            stream["data"]=data;
            stream.erase("historical_excerpt");
            stream.erase("tail_data");
            stream.erase("original_data_bytes");
            stream.erase("omitted_data_bytes");
        }
        require(value==raw&&bytes<=256,"Compact results must preserve counts, status and provenance within 256 escaped log bytes");
        restored.messages[index].content=original.messages[index].content;
        return bytes;
    };
    const auto old_latest_bytes=check_receipt(older_latest),old_first_bytes=check_receipt(older_first);
    const auto active_latest_bytes=check_receipt(active_latest),active_middle_bytes=check_receipt(active_middle),active_first_bytes=check_receipt(active_first);
    require(old_latest_bytes>0&&old_first_bytes==0&&old_latest_bytes+old_first_bytes<=128,
        "Earlier-turn logs must share 128 escaped bytes, newest first");
    require(active_latest_bytes>0&&active_middle_bytes>0&&active_first_bytes==0&&active_latest_bytes+active_middle_bytes+active_first_bytes<=512,
        "Active-turn logs must share 512 escaped bytes, newest first");
    const auto latest=Json::parse(compact.messages[active_latest].content);
    require(latest.at("stderr").at("data")=="compiler error\n"&&
        latest.at("stdout").at("data").get<std::string>().starts_with("first compiler diagnostic \xe4\xb8\xad\n")&&
        latest.at("stdout").at("tail_data").get<std::string>().ends_with("last compiler diagnostic \xe9\x9b\xaa\n"),
        "Compact receipts must preserve the short error and UTF-8 diagnostic boundaries");
    require(encode_agent_model_request(restored)==original_wire&&encode_agent_model_request(original)==original_wire,
        "Compact process history must preserve prompts, tool correlation and the unprojected request");
}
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
    compact_process_history_contract();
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

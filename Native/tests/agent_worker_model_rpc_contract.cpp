#include "fixture_worker_channel.hpp"
#include "agent_worker_rpc_fixture.hpp"
// Actual private child/channel and native HTTP/SSE, controlled provider data.
// Model and native read proxies plus a plain AgentRunner fixture; product
// worker placement and an actual child coding AgentRunner remain open.
#include "agentflow/agent_worker_model_rpc.hpp"
#include "agentflow/agent_worker_journal_rpc.hpp"
#include "agentflow/agent_worker_retirement.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/responses_context.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include "agent_worker_runner_fixture.hpp"
#include "nlohmann/json.hpp"
#define NOMINMAX
#include <windows.h>
#include "agent_worker_crash_fixture.hpp"
#include <atomic>
#include <algorithm>
#include <array>
#include <charconv>
#include <filesystem>
#include <future>
#include <iostream>
#include <random>
#include "agent_worker_read_fixture.hpp"
#include "agent_worker_file_fixture.hpp"
#include "agent_worker_process_fixture.hpp"
#include "agent_worker_control_rpc_fixture.hpp"
#include "agent_worker_journal_role_fixture.hpp"
#include "agent_worker_remote_rpc_fixture.hpp"
#include "agent_worker_coding_remote_fixture.hpp"
#include "agent_worker_read_runner_fixture.hpp"
#include "agent_worker_context_fixture.hpp"
#include "agent_worker_supervisor_fixture.hpp"
#include "agent_worker_delegated_runner_fixture.hpp"
#include "agent_worker_graph_runner_fixture.hpp"
#include "agent_worker_graph_scheduler_fixture.hpp"
#include "agent_worker_graph_coding_fixture.hpp"
#include "agent_worker_graph_callable_fixture.hpp"
#include "agent_worker_delegated_scheduler_fixture.hpp"
#include "agent_worker_parent_delegation_fixture.hpp"
#include "agent_worker_service_fixture.hpp"
#include "agent_worker_factory_fixture.hpp"
#include "agent_worker_profile_factory_fixture.hpp"
#include "agent_worker_coding_fixture.hpp"
#include "agent_worker_coding_language_fixture.hpp"
#include "agent_worker_coding_callable_fixture.hpp"
#include "agent_worker_coding_skills_fixture.hpp"
#include "agent_worker_coding_context_fixture.hpp"
#include "agent_worker_context_failure_fixture.hpp"
#include "agent_worker_coding_process_fixture.hpp"
#include "agent_worker_coding_service_fixture.hpp"
#include "agentflow/agent_worker_runner.hpp"
#include "agentflow/root_work_executor.hpp"
#include "model_listing_history_fixture.hpp"
#include "model_process_failure_feedback_fixture.hpp"

using namespace agentflow;
using Json=nlohmann::json;
using namespace std::chrono_literals;
namespace {
using Clock=std::chrono::steady_clock;
void require(bool value,const char* message){if(!value)throw std::runtime_error(message);}
template<class Error,class Function> void rejects(Function action){try{action();}catch(const Error&){return;}throw std::runtime_error("Expected native RPC rejection did not occur");}
std::string executable(){std::wstring buffer(32768,L'\0');const auto size=GetModuleFileNameW(nullptr,buffer.data(),static_cast<DWORD>(buffer.size()));require(size&&size<buffer.size(),"Cannot resolve RPC fixture image");buffer.resize(size);const auto path=std::filesystem::path(buffer).u8string();return {reinterpret_cast<const char*>(path.data()),path.size()};}
void repeated_command_denial_projection_contract(){
    const std::string denied=R"({"error":{"code":"permission_denied","message":"Controller denied this command before dispatch. Do not repeat the same command in this turn; choose another permitted approach or explain the blocker."}})";
    const std::string arguments=R"({"arguments":["-m","pytest","dominoes/dominoes_test.py","-v"],"folder_id":"windows-local-file-v1:fixture:000000000000000009f02a0000000000","profile":"xlang3","timeout_ms":60000})";
    const auto append_denial=[&](ModelRequest& request,const std::string& call){
        request.messages.push_back({MessageRole::assistant,"",{{call,"run_process",arguments}}});
        request.messages.push_back({MessageRole::tool,denied,{},call});
    };
    ModelRequest source;
    source.messages={{MessageRole::system,"Exact trusted prefix."},{MessageRole::user,"First request."}};
    append_denial(source,"prior-first");
    append_denial(source,"prior-last");
    const auto prior_last=source.messages.size()-2;
    const auto current_user=source.messages.size();
    source.messages.push_back({MessageRole::user,"Follow-up request."});
    for(int index=0;index<6;++index)append_denial(source,"current-"+std::to_string(index));
    const auto current_last=source.messages.size()-2;
    const auto later_message=source.messages.size();
    source.messages.push_back({MessageRole::assistant,"Actual final message."});
    const auto source_bytes=encode_agent_model_request(source);
    const std::vector<std::size_t> original_pins{0,current_user,later_message};
    auto projected=source;
    auto pins=original_pins;
    require(bound_historical_file_reads(projected,&pins),"Adjacent identical denied commands must have a bounded model-only projection");
    require(pins.size()==original_pins.size(),"Projection must retain every protected index");
    for(std::size_t index=0;index<pins.size();++index){
        require(projected.messages.at(pins[index]).content==source.messages.at(original_pins[index]).content,
            "Protected prefix, current prompt and final message must survive remapping");
    }

    const auto note=std::find_if(projected.messages.begin(),projected.messages.end(),[](const auto& message){
        return message.role==MessageRole::system&&message.content.find("native.repeated-command-denials.v1")!=std::string::npos;
    });
    require(note!=projected.messages.end()&&note->content.size()<=1024,"Deduplication must retain a compact fixed system note");
    const auto json_start=note->content.find('{'),json_end=note->content.rfind('}');
    require(json_start!=std::string::npos&&json_end>json_start,"Denial projection note must carry a structured receipt");
    const auto receipt=Json::parse(note->content.substr(json_start,json_end-json_start+1));
    require(receipt.at("policy")=="native.repeated-command-denials.v1"&&receipt.at("prior_omitted_pairs")==1&&receipt.at("current_omitted_pairs")==5,
        "The note must count complete omitted pairs separately across user turns");

    auto retained=projected;
    retained.messages.erase(retained.messages.begin()+(note-projected.messages.begin()));
    auto expected=source;
    expected.messages.clear();
    for(const auto index:std::array<std::size_t,8>{0,1,prior_last,prior_last+1,current_user,current_last,current_last+1,later_message})
        expected.messages.push_back(source.messages[index]);
    require(encode_agent_model_request(retained)==encode_agent_model_request(expected),
        "The latest exact assistant and tool pairs, call IDs, request controls and intervening messages must survive");
    const auto projected_bytes=encode_agent_model_request(projected);
    const auto projected_pins=pins;
    require(encode_agent_model_request(source)==source_bytes&&!bound_historical_file_reads(projected,&pins)&&
        encode_agent_model_request(projected)==projected_bytes&&pins==projected_pins,
        "Projection must preserve source bytes and be idempotent, including remapped indices");

    ModelRequest two;
    two.messages.push_back({MessageRole::user,"Inspect repeated commands."});
    append_denial(two,"first-denial");
    append_denial(two,"last-denial");
    auto prior_only=two;
    prior_only.messages.push_back({MessageRole::user,"Run the previously requested check with the current approval."});
    require(bound_historical_file_reads(prior_only)&&
            prior_only.messages.front().content.find("using current permissions")!=std::string::npos&&
            prior_only.messages.front().content.find("different permitted command")==std::string::npos,
            "An earlier denial must not constrain approvals in the new turn");
    const auto unchanged=[](ModelRequest request,const char* message,std::vector<std::size_t> pins={}){
        const auto bytes=encode_agent_model_request(request);
        const auto protected_before=pins;
        require(!bound_historical_file_reads(request,&pins)&&encode_agent_model_request(request)==bytes&&pins==protected_before,message);
    };
    unchanged(two,"A protected assistant call must stop denial compression",{1});
    unchanged(two,"A protected tool result must stop denial compression",{4});
    auto changed_scope=two;
    auto other_arguments=Json::parse(arguments);
    other_arguments["folder_id"]="windows-local-file-v1:fixture:00000000000000006c692e0000000000";
    changed_scope.messages[3].tool_calls.front().arguments_json=other_arguments.dump();
    unchanged(changed_scope,"Different admitted folder arguments cannot merge");
    auto changed_bytes=two;
    changed_bytes.messages[3].tool_calls.front().arguments_json+=" ";
    unchanged(changed_bytes,"Different exact argument bytes cannot merge even when parsed JSON agrees");
    auto user_boundary=two;
    user_boundary.messages.insert(user_boundary.messages.begin()+3,{MessageRole::user,"Different user turn."});
    unchanged(user_boundary,"Identical denial pairs cannot merge across a new user prompt");
    auto intervening_message=two;
    intervening_message.messages.insert(intervening_message.messages.begin()+3,{MessageRole::assistant,"Actual separate response."});
    unchanged(intervening_message,"A separate response breaks adjacency between denial pairs");

    auto opaque=two;
    opaque.messages[1].provider_items_json=R"([{"opaque":"provider continuation"}])";
    unchanged(opaque,"An opaque assistant continuation must keep its exact pair");
    auto opaque_tool=two;
    opaque_tool.messages[4].provider_items_json=R"([{"opaque":"provider result"}])";
    unchanged(opaque_tool,"An opaque tool continuation must keep its exact pair");
    auto explicit_text=two;
    explicit_text.messages[1].content="Actual assistant text.";
    unchanged(explicit_text,"Explicit assistant text must keep its exact pair");
    auto refusal=two;
    refusal.messages[3].refusal="Actual refusal.";
    unchanged(refusal,"A refusal must keep its exact pair");
    auto foreign_result=two;
    foreign_result.messages[4].tool_call_id="unmatched";
    unchanged(foreign_result,"An unmatched result must never become a duplicate command denial");
    auto compound=two;
    compound.messages[3].tool_calls.push_back({"other-call","read_file",R"({"path":"fixture.txt"})"});
    compound.messages.push_back({MessageRole::tool,R"({"path":"fixture.txt","content":"fixture"})",{},"other-call"});
    unchanged(compound,"A compound assistant tool call must retain every exact result");
    auto remote=two;
    remote.messages[1].tool_calls.front().name=remote.messages[3].tool_calls.front().name="mcp_run_process";
    unchanged(remote,"Remote process lookalikes must not acquire native denial semantics");

    auto other_denial=two;
    other_denial.messages[2].content=other_denial.messages[4].content=R"({"error":{"code":"permission_denied","message":"Unrelated denial."}})";
    unchanged(other_denial,"Only the fixed native controller-denial result may be compressed");
    auto noncanonical_denial=two;
    noncanonical_denial.messages[4].content+=" ";
    unchanged(noncanonical_denial,"Different denial bytes cannot stand in for the native receipt");
    for(const int exit_code:{0,1}){
        auto exited=two;
        const auto output=Json{{"exit_code",exit_code},{"termination","exited"},{"stderr",{{"data","actual diagnostic"}}}}.dump();
        exited.messages[2].content=exited.messages[4].content=output;
        unchanged(exited,"Successful and nonzero executed commands are distinct observations");
    }
    auto canonical=two;
    canonical.canonical_window=parse_responses_canonical_window(R"([{"id":"cmp_denied_fixture","type":"compaction","encrypted_content":"fixture"}])");
    unchanged(canonical,"A counted canonical provider window must bypass denial projection",{3});
}
void values_contract(){
    repeated_command_denial_projection_contract();
    model_process_failure_feedback_fixture::contract();
    model_listing_history_fixture::contract();
    AgentWorkerModelAdmission admission;admission.model_id="public-model";admission.tools=Capability::supported;admission.stream_usage=Capability::supported;admission.output_limit=Capability::supported;admission.reasoning=Capability::supported;admission.reasoning_effort=ReasoningEffort::high;admission.include_usage=true;admission.max_output_tokens=123;admission.owned_request_window=true;
    const auto admission_bytes=encode_agent_worker_model_admission(admission);require(encode_agent_worker_model_admission(decode_agent_worker_model_admission(admission_bytes))==admission_bytes,"Public model admission must round-trip exact captured controls");
    const auto proxy=agent_worker_model_config(admission);require(proxy.endpoint=="worker://captured"&&proxy.model==admission.model_id&&proxy.reasoning_effort==admission.reasoning_effort&&proxy.stream_usage==Capability::supported,"Worker proxy config must derive public controls without a provider endpoint");
    for(const auto& [key,value]:std::vector<std::pair<std::string,Json>>{{"endpoint","private"},{"version",2},{"version",1.0},{"tools","automatic"},{"wire","automatic"},{"include_usage",1},{"max_output_tokens",0},{"max_output_tokens",1.5},{"reasoning_effort","automatic"},{"owned_request_window","true"}}){auto changed=Json::parse(admission_bytes);changed[key]=value;rejects<ModelProtocolError>([&]{decode_agent_worker_model_admission(changed.dump());});}
    rejects<ModelProtocolError>([&]{decode_agent_worker_model_admission(std::string("{\"version\":1,")+admission_bytes.substr(1));});
    admission.include_usage=false;require(agent_worker_model_config(admission).stream_usage==Capability::unsupported,"Explicit usage policy must not be widened by provider capability");admission.include_usage=true;admission.stream_usage=Capability::unsupported;rejects<std::invalid_argument>([&]{agent_worker_model_config(admission);});
    ModelRequest request;request.messages.push_back({MessageRole::assistant,std::string("owned\0text",10),{{"call-one","fixture_tool",R"({"number":1.0000000000000001})"}},"","",R"([{"opaque":"exact","number":1.0000000000000001}])"});request.tools.push_back({"fixture_tool","Owned definition",R"({"type":"object","default":1.0000000000000001})"});request.include_usage=true;request.max_output_tokens=123;
    const auto bytes=encode_agent_model_request(request);const auto decoded=decode_agent_model_request(bytes);require(encode_agent_model_request(decoded)==bytes&&decoded.messages[0].provider_items_json==request.messages[0].provider_items_json&&decoded.messages[0].tool_calls[0].arguments_json==request.messages[0].tool_calls[0].arguments_json,"Owned model request must retain exact opaque and argument bytes");
    auto forged=Json::parse(bytes);forged["endpoint"]="must-not-route";rejects<ModelProtocolError>([&]{decode_agent_model_request(forged.dump());});rejects<ModelProtocolError>([&]{decode_agent_model_request(std::string("{\"include_usage\":true,")+bytes.substr(1));});
    ModelRequest legacy;std::string original_text;for(int line=1;line<=500;++line)original_text+="line "+std::to_string(line)+" \xe4\xb8\xad\n";
    const auto original_output=Json{{"path","types.ts"},{"content",original_text},{"workspace_id","owned-workspace"}}.dump();
    legacy.messages={{MessageRole::user,"Preserve the actual request."},{MessageRole::assistant,"",{{"legacy-read","read_file",R"({"path":"types.ts"})"}},"","",R"([{"opaque":"retained"}])"},{MessageRole::tool,original_output,{},"legacy-read"}};
    const auto original_request=encode_agent_model_request(legacy);auto projected=legacy;
    require(bound_historical_file_reads(projected),"Legacy full-file history must receive a bounded model-only projection");
    const auto excerpt=Json::parse(projected.messages[2].content);
    require(excerpt.at("historical_excerpt")==true&&excerpt.at("truncated")==true&&excerpt.at("content").get<std::string>().ends_with("line 200 \xe4\xb8\xad\n")&&excerpt.at("suggested_current_read_offset")==201,"Historical excerpts must preserve exact UTF-8 and a usable line boundary");
    require(excerpt.at("original_content_bytes")==original_text.size()&&excerpt.at("original_observation_sha256")==context_digest(original_output)&&excerpt.at("workspace_id")=="owned-workspace"&&encode_agent_model_request(legacy)==original_request,"Projection must retain provenance without rewriting the source conversation");
    require(projected.messages[0].content==legacy.messages[0].content&&projected.messages[1].provider_items_json==legacy.messages[1].provider_items_json&&projected.messages[2].tool_call_id=="legacy-read"&&!bound_historical_file_reads(projected),"Projection must be idempotent and retain user text, opaque assistant values and tool correlation");
    auto non_file=legacy;non_file.messages[1].tool_calls[0].name="mcp_read_file";const auto non_file_before=encode_agent_model_request(non_file);require(!bound_historical_file_reads(non_file)&&encode_agent_model_request(non_file)==non_file_before,"Unrelated peer results must not be rewritten by native file history policy");
    ModelRequest process_history;process_history.messages.push_back({MessageRole::user,"Earlier completed checks."});
    const std::string log_text="first diagnostic \xe4\xb8\xad\n"+std::string(64000,'x')+"\nlast diagnostic \xe9\x9b\xaa\n";
    const auto log_output=Json{{"job_id","owned-job"},{"operation_id","owned-operation"},{"exit_code",2},{"process_tree_retired",true},{"output_artifact",{{"operation_id","owned-operation"},{"state","complete"},{"stdout_bytes",log_text.size()}}},{"stdout",{{"data",log_text},{"encoding","utf-8"},{"byte_count",log_text.size()},{"retained_bytes",log_text.size()}}},{"stderr",{{"data","actual compiler error\n"},{"encoding","utf-8"},{"byte_count",22},{"retained_bytes",22}}}};
    const auto process_pair=[&](std::string name,std::string id){process_history.messages.push_back({MessageRole::assistant,"",{{id,name,"{}"}}});process_history.messages.push_back({MessageRole::tool,log_output.dump(),{},id});};
    process_pair("run_process","old-process");process_history.messages.push_back({MessageRole::user,"Validate the current changes."});for(int index=0;index<3;++index)process_pair(index==1?"wait_process":"run_process","current-process-"+std::to_string(index));
    const auto process_source=process_history;const auto process_before=encode_agent_model_request(process_source);require(bound_historical_file_reads(process_history),"Large captured command logs must receive a bounded model-only projection");
    std::size_t old_log_bytes=0,current_log_bytes=0;
    for(std::size_t index=0;index<process_history.messages.size();++index)if(process_history.messages[index].role==MessageRole::tool){const auto value=Json::parse(process_history.messages[index].content);const auto& original=log_output;require(value.at("exit_code")==2&&value.at("job_id")==original.at("job_id")&&value.at("operation_id")==original.at("operation_id")&&value.at("output_artifact")==original.at("output_artifact")&&value.at("process_tree_retired")==true,"Process log projection must retain actual status, ownership and artifact receipts");std::size_t bytes=0;for(const auto* stream:{"stdout","stderr"}){const auto& part=value.at(stream);bytes+=part.at("data").dump().size()-2;if(part.contains("tail_data"))bytes+=part.at("tail_data").dump().size()-2;require(part.at("byte_count")==original.at(stream).at("byte_count")&&part.at("retained_bytes")==original.at(stream).at("retained_bytes"),"Original capture counts must not become invented excerpt counts");}if(index<3)old_log_bytes+=bytes;else current_log_bytes+=bytes;require(value.at("historical_process_excerpt")==true&&value.at("original_observation_sha256")==context_digest(log_output.dump()),"Command excerpts require original observation provenance");}
    const auto newest=Json::parse(process_history.messages.back().content);require(old_log_bytes<=4096&&current_log_bytes<=16384&&newest.at("stdout").at("data").get<std::string>().starts_with("first diagnostic")&&newest.at("stdout").at("tail_data").get<std::string>().ends_with("last diagnostic \xe9\x9b\xaa\n")&&newest.at("stderr").at("data")=="actual compiler error\n","Shared log allowances must preserve recent UTF-8 head/tail diagnostics and short errors");
    require(encode_agent_model_request(process_source)==process_before&&!bound_historical_file_reads(process_history),"Process projection must preserve original records and be idempotent");
    auto remote_process=process_source;for(auto& message:remote_process.messages)for(auto& call:message.tool_calls)call.name="mcp_run_process";const auto remote_before=encode_agent_model_request(remote_process);require(!bound_historical_file_reads(remote_process)&&encode_agent_model_request(remote_process)==remote_before,"Remote peer results cannot acquire native process projection semantics");
    ModelRequest escaped_log;escaped_log.messages={{MessageRole::user,"Read a command result."},{MessageRole::assistant,"",{{"escaped-log","run_process","{}"}}},{MessageRole::tool,Json{{"stdout",{{"data",std::string(5000,'\x1b')}}}}.dump(),{},"escaped-log"}};require(bound_historical_file_reads(escaped_log),"Escaped command log bytes must count against the model payload allowance");const auto escaped_part=Json::parse(escaped_log.messages.back().content).at("stdout");require(escaped_part.at("data").dump().size()+escaped_part.at("tail_data").dump().size()-4<=8192,"Control-character escaping cannot bypass the command log payload limit");
    ModelRequest working;working.messages.push_back({MessageRole::user,"Complete the current source task."});for(int index=0;index<6;++index){const auto id="working-"+std::to_string(index);working.messages.push_back({MessageRole::assistant,"",{{id,"read_file","{}"}}});working.messages.push_back({MessageRole::tool,Json{{"path",id+".ts"},{"content",std::string(3500,char('a'+index))}}.dump(),{},id});}const auto working_before=encode_agent_model_request(working);require(!bound_historical_file_reads(working)&&encode_agent_model_request(working)==working_before,"The active turn must retain a bounded multi-file working set without evicting already inspected source");
    ModelRequest crowded;for(int index=0;index<4;++index){const auto id="history-"+std::to_string(index);crowded.messages.push_back({MessageRole::assistant,"",{{id,"read_file","{}"}}});crowded.messages.push_back({MessageRole::tool,Json{{"path",id+".ts"},{"content",std::string(3000,char('a'+index))}}.dump(),{},id});}
    crowded.messages.push_back({MessageRole::user,"Continue with a new turn."});
    const auto crowded_source=crowded;const auto crowded_before=encode_agent_model_request(crowded);require(bound_historical_file_reads(crowded),"Several individually small earlier-turn reads must share a bounded history content allowance");std::size_t retained=0;for(const auto& message:crowded.messages)if(message.role==MessageRole::tool)retained+=Json::parse(message.content).at("content").get<std::string>().size();require(retained<=8192&&Json::parse(crowded.messages[7].content).at("content")==std::string(3000,'d'),"The earlier-turn allowance must retain the newest actual observation first");require(Json::parse(crowded.messages[1].content).at("historical_excerpt")==true&&Json::parse(crowded.messages[1].content).at("content")==""&&encode_agent_model_request(crowded_source)==crowded_before&&!bound_historical_file_reads(crowded),"Omitted older contents need explicit provenance and idempotence without changing stored originals");
    auto paged=legacy;auto page_output=Json::parse(original_output);page_output["offset"]=40;paged.messages[2].content=page_output.dump();const auto paged_before=encode_agent_model_request(paged);require(!bound_historical_file_reads(paged)&&encode_agent_model_request(paged)==paged_before,"Explicit pages within the shared allowance must retain their exact supplied range metadata");
    auto paged_crowded=crowded_source;for(auto& message:paged_crowded.messages)if(message.role==MessageRole::tool){auto value=Json::parse(message.content);value["offset"]=40;message.content=value.dump();}require(bound_historical_file_reads(paged_crowded),"Explicit pages cannot bypass the aggregate file-content allowance");const auto old_page=Json::parse(paged_crowded.messages[1].content);require(old_page.at("original_offset")==40&&!old_page.contains("offset")&&old_page.at("historical_excerpt")==true,"An omitted explicit page must identify its original range without pretending to be a current page");
    auto partial_page=paged;for(int index=0;index<2;++index){const auto id="newer-read-"+std::to_string(index);partial_page.messages.push_back({MessageRole::assistant,"",{{id,"read_file","{}"}}});partial_page.messages.push_back({MessageRole::tool,Json{{"path",id+".ts"},{"content",std::string(14000,'n')}}.dump(),{},id});}require(bound_historical_file_reads(partial_page)&&Json::parse(partial_page.messages[2].content).at("content").get<std::string>().size()>3000&&!bound_historical_file_reads(partial_page),"A partly retained explicit page longer than 200 lines must remain idempotent");
    auto extended=crowded;const auto next_user=extended.messages.back();extended.messages.pop_back();extended.messages.push_back({MessageRole::assistant,"",{{"added-read","read_file","{}"}}});extended.messages.push_back({MessageRole::tool,Json{{"path","added.ts"},{"content",std::string(1000,'z')}}.dump(),{},"added-read"});extended.messages.push_back(next_user);require(bound_historical_file_reads(extended)&&Json::parse(extended.messages[3].content).at("original_observation_sha256")==context_digest(crowded_source.messages[3].content)&&!bound_historical_file_reads(extended),"Rebounding earlier-turn observations must retain the exact original provenance");
    std::string one_line(16383,'x');one_line+="\xf0\x9f\x98\x80";one_line+=std::string(2000,'y');auto unicode=legacy;unicode.messages[2].content=Json{{"path","single.ts"},{"content",one_line}}.dump();require(bound_historical_file_reads(unicode),"Long source lines also require a bounded projection");require(Json::parse(unicode.messages[2].content).at("content").get<std::string>()==std::string(16383,'x'),"A per-file byte boundary must not split a UTF-8 code point");
    ModelRequest prior;prior.messages.push_back({MessageRole::user,"Earlier request."});
    const auto pair=[&](const std::string& name,const std::string& id,const Json& output){prior.messages.push_back({MessageRole::assistant,"",{{id,name,"{}"}}});prior.messages.push_back({MessageRole::tool,output.dump(),{},id});return prior.messages.size()-1;};
    std::vector<std::size_t> referenced;
    for(int index=0;index<6;++index){const auto id="prior-"+std::to_string(index);referenced.push_back(pair("read_file",id,Json{{"path",id+".ts"},{"content",std::string(6000,'p')}}));}
    referenced.push_back(pair("list_files","prior-list",Json{{"entries",Json::array({Json{{"name","source.ts"},{"kind","file"}}})}}));
    referenced.push_back(pair("search_files","prior-search",Json{{"matches",Json::array({Json{{"path","source.ts"},{"line",1},{"text","observed symbol"}}})}}));
    const auto denied=pair("read_file","prior-denied",Json{{"path","denied.ts"},{"content","Retain exact failed observation data."},{"error",Json{{"code","access_denied"}}}});
    const auto peer=pair("mcp_read_file","prior-peer",Json{{"path","peer.txt"},{"content","Unrelated peer bytes"}});
    const auto guidance=pair("read_repository_instructions","prior-guidance",Json{{"sources",Json::array({Json{{"path","AGENTS.md"},{"content","Preserve actual guidance."}}})}});
    const auto opaque=pair("read_file","prior-opaque",Json{{"path","opaque.ts"},{"content","Preserve signed context bytes."}});prior.messages[opaque-1].provider_items_json=R"([{"opaque":"exact"}])";
    const auto public_result=pair("read_file","prior-public",Json{{"path","public.ts"},{"content","Preserve the observation accompanying public findings."}});prior.messages[public_result-1].content="Previously observed public finding.";
    prior.messages.push_back({MessageRole::assistant,"",{{"mixed-read","read_file","{}"},{"mixed-effect","run_process","{}"}}});const auto mixed=prior.messages.size();prior.messages.push_back({MessageRole::tool,Json{{"path","mixed.ts"},{"content","Effect-dependent observation"}}.dump(),{},"mixed-read"});prior.messages.push_back({MessageRole::tool,R"({"exit_code":0})",{},"mixed-effect"});
    prior.messages.push_back({MessageRole::user,"Current request and attached source must remain exact."});const auto protected_user=prior.messages.size()-1;const auto current=pair("read_file","current-read",Json{{"path","current.ts"},{"content",std::string(6000,'c')}});
    const auto prior_source=prior;const auto prior_before=encode_agent_model_request(prior);const std::vector<std::size_t> protected_source{denied,peer,guidance,opaque,opaque-1,public_result,mixed,mixed+1,protected_user,current};auto protected_positions=protected_source;
    require(bound_historical_file_reads(prior,&protected_positions),"Large closed earlier-turn inspection groups must leave the model window");
    for(const auto index:referenced)for(const auto& message:prior.messages){require(message.tool_call_id!=prior_source.messages[index].tool_call_id,"Compacted prior results must not remain as dangling tool messages");for(const auto& call:message.tool_calls)require(call.id!=prior_source.messages[index].tool_call_id,"Compacted prior inspection calls must not prime another execution");}
    for(std::size_t index=0;index<protected_source.size();++index){const auto& original=prior_source.messages[protected_source[index]];const auto& actual=prior.messages[protected_positions[index]];require(actual.role==original.role&&actual.content==original.content&&actual.tool_call_id==original.tool_call_id&&actual.provider_items_json==original.provider_items_json,"Remapped current data, denials, peer results, guidance, opaque values and effect receipts must remain exact");}
    require(prior.messages.size()<prior_source.messages.size()&&prior.messages[0].role==MessageRole::system&&prior.messages[0].content.find("source_groups_sha256")!=std::string::npos&&encode_agent_model_request(prior_source)==prior_before&&!bound_historical_file_reads(prior,&protected_positions),"A single backend history reference must preserve source provenance, originals and idempotence");
    auto protected_projection=prior_source;
    std::vector<std::size_t> retained_positions{referenced.front()};
    bound_historical_file_reads(protected_projection,&retained_positions);
    require(retained_positions.size()==1 && retained_positions.front()<protected_projection.messages.size() &&
        protected_projection.messages.at(retained_positions.front()).tool_call_id==prior_source.messages.at(referenced.front()).tool_call_id &&
        protected_projection.messages.at(retained_positions.front()).content==prior_source.messages.at(referenced.front()).content &&
        encode_agent_model_request(prior_source)==prior_before,"Protected inspection must remain exact after projection");
    auto invalid_projection=prior_source;
    std::vector<std::size_t> invalid_position{prior_source.messages.size()};
    rejects<ModelProtocolError>([&]{bound_historical_file_reads(invalid_projection,&invalid_position);});
    require(encode_agent_model_request(invalid_projection)==prior_before && invalid_position.front()==prior_source.messages.size(),
        "Invalid continuation index must fail before mutation");
    auto trusted_prefix=prior_source;trusted_prefix.messages.insert(trusted_prefix.messages.begin(),{MessageRole::system,"TRUSTED_PREFIX"});std::vector<std::size_t> protected_opaque{opaque};require(bound_historical_file_reads(trusted_prefix,&protected_opaque)&&trusted_prefix.messages.front().content.starts_with("TRUSTED_PREFIX")&&trusted_prefix.messages.front().content.find("source_groups_sha256")!=std::string::npos&&std::count_if(trusted_prefix.messages.begin(),trusted_prefix.messages.end(),[](const auto& message){return message.role==MessageRole::system;})==1&&trusted_prefix.messages[protected_opaque.front()].provider_items_json==prior_source.messages[opaque-1].provider_items_json,"A compacted ordinary window must retain its trusted prefix, one system message and remapped signed values");
    ModelCompletion response{"Owned completion","","stop",R"({"total_tokens":10})",{},R"([{"opaque":"exact","number":1.0000000000000001}])"};require(encode_agent_model_completion(decode_agent_model_completion(encode_agent_model_completion(response)))==encode_agent_model_completion(response),"Model response must round-trip supplied usage/private bytes");
}
ModelRequest request(const std::string& mode){ModelRequest value;value.include_usage=true;value.messages.push_back({MessageRole::user,"Native child model RPC "+mode+"."});return value;}
constexpr std::array<const char*,8> invalid_provider_errors={
    R"({"status":400})",R"({"status":400.5,"code":""})",R"({"status":99,"code":""})",
    R"({"status":429,"code":"context_length_exceeded"})",R"({"status":400,"code":"unregistered"})",
    R"({"status":400,"code":"","message":"private-provider-message"})",
    R"({"status":400,"status":401,"code":""})",R"({"status":18446744073709551615,"code":""})"};
int child(int argc,char** argv){
    require(argc==4&&std::string(argv[2])=="--channel-handle","Child receives only its private inherited handle");const std::string argument=argv[3];std::uintptr_t handle=0;const auto number=std::from_chars(argument.data(),argument.data()+argument.size(),handle);require(number.ec==std::errc{}&&number.ptr==argument.data()+argument.size(),"Invalid fixture inherited handle");
    auto channel=AgentWorkerChannel::accept_inherited(handle,Clock::now()+10s);const auto boot=fixture_worker_channel(*channel).receive(Clock::now()+10s);require(boot.operation=="fixture.boot","Child requires captured fixture boot");std::string mode=boot.payload;std::shared_ptr<NativeWorkerModelClient> sdk_services;
    if(!mode.empty()&&mode.front()=='{'){const auto startup=Json::parse(mode);require(startup.size()==2&&startup.at("mode").is_string(),"SDK fixture boot must name its captured mode");mode=startup.at("mode").get<std::string>();const auto& model=startup.at("model");require(model.size()==3&&model.at("endpoint").is_string()&&model.at("ticket").is_string()&&model.at("pid").is_number_unsigned(),"SDK fixture boot requires typed private access");const auto& scope=channel->scope();sdk_services=std::make_shared<NativeWorkerModelClient>(NativeWorkerModelAccess{model.at("endpoint").get<std::string>(),model.at("ticket").get<std::string>(),model.at("pid").get<std::uint32_t>()},scope.root_id,scope.run_id,scope.workspace_id,scope.generation,scope.workspace_revision); }
    if(mode=="drain_wait"){
        const auto control=fixture_worker_channel(*channel).receive(Clock::now()+5s);require(control.operation=="fixture.wait_control","Drain fixture requires its private release event");const std::wstring name(control.payload.begin(),control.payload.end());const auto released=OpenEventW(SYNCHRONIZE,FALSE,name.c_str());require(released!=nullptr,"Drain fixture must open its exact owned event");
        fixture_worker_channel(*channel).send({"fixture.waiting","{}"},Clock::now()+5s);const auto observed=WaitForSingleObject(released,10000);CloseHandle(released);require(observed==WAIT_OBJECT_0,"Drain fixture requires explicit owner release");return 0;
    }
    struct HeldExit {HANDLE value=nullptr;~HeldExit(){if(value)CloseHandle(value);}} held_exit;
    if(mode=="completion_hold"){const auto control=fixture_worker_channel(*channel).receive(Clock::now()+5s);require(control.operation=="fixture.wait_control","Completed child needs its exact exit control");const std::wstring name(control.payload.begin(),control.payload.end());held_exit.value=OpenEventW(SYNCHRONIZE,FALSE,name.c_str());require(held_exit.value!=nullptr,"Completed child requires its owned release event");}
    if(mode=="duplicate"){
        const auto frame=Json{{"version",1},{"id",1},{"method","fixture.ping"},{"payload",""}}.dump();fixture_worker_channel(*channel).send({"rpc.request",frame},Clock::now()+5s);const auto response=fixture_worker_channel(*channel).receive(Clock::now()+5s);require(response.operation=="rpc.response","First raw RPC must be admitted");fixture_worker_channel(*channel).send({"rpc.request",frame},Clock::now()+5s);rejects<AgentWorkerProtocolError>([&]{fixture_worker_channel(*channel).receive(Clock::now()+5s);});return 0;
    }
    FixtureWorkerRpcPeer* self=nullptr;std::stop_source runner_stop;
    FixtureWorkerRpcPeer peer(*channel,[&](const std::string& method,const std::string& payload,AgentWorkerRpcSink,std::stop_token handler_cancel)->std::string{
        if(mode=="journal_role")return worker_journal_role_fixture::child(*self,method);
        if(mode=="control_rpc")return worker_control_rpc_fixture::child(*self,method);
        if(mode=="remote_rpc")return worker_remote_rpc_fixture::child(*self,method);
        if(method=="fixture.cancel"){if((mode!="runner_cancel"&&mode!="runner_read_cancel"&&mode!="native_runner_read_cancel")||payload!="{}")throw AgentWorkerRpcRemoteError("rejected");runner_stop.request_stop();return "stop_requested";}if(method!="fixture.run"&&method!="fixture.stale")throw AgentWorkerRpcRemoteError("unsupported");
        if(mode=="native_runner_read"||mode=="native_runner_read_cancel"){try{std::stop_callback propagate(handler_cancel,[&]{runner_stop.request_stop();});const auto result=execute_agent_worker_read_root(*self,runner_stop.get_token());return Json{{"pid",GetCurrentProcessId()},{"actual_runner",result.run.state==RunState::completed},{"native_assembly",true},{"tool_turns",result.progress.tool_turns},{"tool_events",result.progress.tool_events},{"model_events",result.progress.model_events},{"final_assistant",result.progress.canonical_assistant}}.dump();}catch(const AgentTerminalHandoff& intent){return Json{{"pid",GetCurrentProcessId()},{"terminal_handoff",to_string(intent.outcome())}}.dump();}catch(const std::exception& error){return Json{{"runner_failure",error.what()}}.dump();}}
        if(mode=="runner_read"||mode=="runner_read_cancel"){std::stop_callback propagate(handler_cancel,[&]{runner_stop.request_stop();});return worker_read_runner_fixture::execute(*self,runner_stop.get_token());}
        if(mode=="read_context")return worker_context_fixture::child(*self);
        if(mode.starts_with("file_"))return worker_file_fixture::child(*self,mode,method);
        if(mode.starts_with("process_"))return worker_process_fixture::child(*self,mode,method);
        if(mode.starts_with("read"))return worker_read_fixture::child(*self,mode,method);
        if(mode=="runner"||mode=="runner_error"||mode=="runner_cancel"){try{std::stop_callback propagate(handler_cancel,[&]{runner_stop.request_stop();});const auto result=worker_runner_fixture::execute(*self,runner_stop.get_token());return Json{{"pid",GetCurrentProcessId()},{"attempt_id",result.attempt},{"actual_assistant_json",result.assistant},{"observed_events",result.events},{"actual_runner",result.run.state==RunState::completed}}.dump();}catch(const AgentTerminalHandoff& intent){return Json{{"pid",GetCurrentProcessId()},{"terminal_handoff",to_string(intent.outcome())}}.dump();}catch(const std::exception& error){return Json{{"runner_failure",error.what()}}.dump();}}
        const auto attempt=Json::parse(payload).at("attempt_id").get<std::string>();AgentWorkerModelClient client(*self);const auto input=request(mode);
        AgentWorkerJournalClient journal(*self);const auto id="rpc-"+mode;
        if(method=="fixture.stale"){rejects<Conflict>([&]{client.complete(attempt,input,[](const ModelEvent&){});});rejects<Conflict>([&]{journal.run(id);});rejects<Conflict>([&]{journal.run_history(id);});rejects<Conflict>([&]{journal.reserve_model_call("revoked-funding");});rejects<Conflict>([&]{journal.start_model_call("capacity-0");});return "stale-rejected";}
        const auto current=journal.run(id);const auto session=journal.session(current.session_id);const auto history=journal.run_history(id);const auto budget=journal.root_budget(id);const auto initial=journal.events(id);
        require(current.id==id&&current.state==RunState::running&&session.id==id&&history.size()==1&&history[0].role=="user"&&history[0].json==R"({"content":"Controlled native child model fixture"})"&&budget.root_run_id==id&&budget.model_calls_reserved==(mode=="normal"?1:0)&&!initial.empty(),"Actual child must read exact backend-owned run/session/history/budget values");
        require(journal.events(id,initial.back().sequence).empty(),"Event cursor must preserve the exact admitted boundary");
        require(std::any_of(initial.begin(),initial.end(),[](const Event& e){return e.kind=="fixture.journal_owned"&&e.json==R"({"opaque":1.0000000000000001,"text":"owned\u0000value"})";}),"Journal RPC must retain exact opaque event payload bytes");
        if(mode=="normal"){
            rejects<Conflict>([&]{journal.run("rpc-foreign");});rejects<Conflict>([&]{journal.session("rpc-foreign");});rejects<Conflict>([&]{journal.run_history("rpc-foreign");});rejects<Conflict>([&]{journal.events("rpc-foreign");});rejects<Conflict>([&]{journal.root_budget("rpc-foreign");});rejects<Conflict>([&]{journal.events(id,-1);});
            for(const auto* malformed:{R"({"target":"rpc-normal","after":0,"sql":"must-not-run"})",R"({"target":"rpc-normal","target":"rpc-foreign","after":0})",R"({"target":"rpc-normal","after":0.5})",R"({"target":"rpc-normal","after":18446744073709551615})"})rejects<AgentWorkerRpcRemoteError>([&]{self->call("journal.events",malformed);});
            rejects<AgentWorkerRpcRemoteError>([&]{self->call("journal.transition",R"({"target":"rpc-normal","after":0})");});
            rejects<Conflict>([&]{journal.reserve_model_call("stale-attempt");});rejects<Conflict>([&]{journal.start_model_call("stale-attempt");});
            for(const auto* malformed:{R"({"attempt_id":"forged","owner_run_id":"rpc-foreign"})",R"({"attempt_id":"forged","role":"leaf"})",R"({"attempt_id":"one","attempt_id":"two"})",R"({"attempt_id":""})"})rejects<AgentWorkerRpcRemoteError>([&]{self->call("journal.reserve_model",malformed);});
        }
        const auto reserved=journal.reserve_model_call(attempt);require(reserved.state=="reserved"&&reserved.owner_run_id==id&&reserved.root_run_id==id&&reserved.role==ModelCallRole::parent&&journal.reserve_model_call(attempt).state=="reserved"&&journal.root_budget(id).model_calls_reserved==budget.model_calls_reserved+1,"Actual child funding and reserved replay must charge exactly once");
        require(journal.start_model_call(attempt).state=="started","Actual child must start its captured generation's funded attempt");rejects<Conflict>([&]{journal.start_model_call(attempt);});rejects<Conflict>([&]{journal.reserve_model_call(attempt);});
        rejects<Conflict>([&]{journal.finish_model_call(attempt);});rejects<Conflict>([&]{journal.complete_run(attempt);});
        if(mode=="normal")for(std::size_t i=0;i<invalid_provider_errors.size();++i)rejects<ModelProtocolError>([&]{client.complete("invalid-error-"+std::to_string(i),input,[](const ModelEvent&){});});
        std::stop_source cancellation;unsigned observed=0;bool text=false;
        if(mode=="normal")for(unsigned index=0;index<8;++index)rejects<AgentWorkerProtocolError>([&]{journal.commit_read_turn("invalid-turn-"+std::to_string(index));});
        if(mode=="overflow"||mode=="other_error"){
            unsigned status_receipts=0;
            const auto observe_failure=[&](const ModelEvent& event){
                if(event.kind=="model.http_response"&&event.json==R"({"status":400})")++status_receipts;
                else ++observed;
            };
            bool caught=false;try{client.complete(attempt,input,observe_failure);}catch(const ProviderHttpError& error){caught=true;require(error.status==400&&error.code==(mode=="overflow"?"context_length_exceeded":"")&&error.type.empty()&&error.param.empty(),"Worker must retain only the registered context rebuild signal and HTTP status");require(std::string(error.what()).find("private-provider-message")==std::string::npos,"Provider error messages must stay outside worker RPC");}
            require(caught&&status_receipts==1&&observed==0&&self->call("fixture.ping","")=="pong","Pre-output provider failure must leave a usable channel without fabricated stream output");rejects<Conflict>([&]{client.complete(attempt,input,[](const ModelEvent&){});});return Json{{"provider_error",true},{"pid",GetCurrentProcessId()},{"observed_events",observed}}.dump();
        }
        auto sink=[&](const ModelEvent& event){++observed;if(event.kind=="model.text"){text=true;if(mode=="crash")TerminateProcess(GetCurrentProcess(),73);if(mode=="cancel")cancellation.request_stop();}const auto saved=journal.events(id);require(std::any_of(saved.begin(),saved.end(),[&](const Event& e){return e.kind==event.kind&&e.json==event.json;}),"Nested journal RPC must observe the backend-recorded actual model event");require(self->call("fixture.observe_event",encode_agent_model_event(event))=="recorded","Stream callback must complete nested RPC without deadlock");};
        if(mode=="cancel"){rejects<TransportCancelled>([&]{client.complete(attempt,input,sink,cancellation.get_token());});require(text&&self->call("fixture.ping","")=="pong","Cancellation must acknowledge the actual stream and keep the RPC session usable");return Json{{"cancelled",true},{"pid",GetCurrentProcessId()},{"observed_events",observed}}.dump();}
        const auto result=client.complete(attempt,input,sink);require(text&&observed>=2,"Native child must receive actual streamed model events");
        if(mode=="normal"){
            const auto recorded=journal.events(id);require(std::any_of(recorded.begin(),recorded.end(),[](const Event& event){return event.kind=="model.http_response"&&Json::parse(event.json)==Json{{"status",200},{"request_id","0123456789abcdef0123456789abcdef"}};}),"Actual server request ID must survive standard worker RPC and exact backend journal observation");
        }
        std::string actual_assistant;
        if(mode=="normal"||mode=="completion"||mode=="completion_delivery"||mode=="completion_rollback"||mode=="completion_hold"){
            rejects<Conflict>([&]{journal.complete_run(attempt);});
            for(const auto* method:{"journal.finish_model","journal.complete_run"})rejects<AgentWorkerRpcRemoteError>([&]{self->call(method,Json{{"attempt_id",attempt},{"assistant_json",R"({"content":"forged","usage":{"total_tokens":0}})"}}.dump());});
            const auto finished=journal.finish_model_call(attempt);actual_assistant=finished.actual_assistant_json;const auto receipt=Json::parse(actual_assistant);
            require(finished.state=="finished"&&receipt.at("content")==result.content&&receipt.at("model")=="worker-rpc-fixture"&&receipt.at("usage").at("total_tokens")==10&&receipt.at("first_token_ms")<=receipt.at("elapsed_ms"),"Worker finish must return the actual backend-built assistant and supplied usage/timing");
            const auto count=journal.events(id).size();require(journal.finish_model_call(attempt).actual_assistant_json==actual_assistant&&journal.events(id).size()==count,"Repeated worker finish must preserve the exact receipt without another event");
        }
        if(mode=="completion"||mode=="completion_delivery"||mode=="completion_hold"){
            require(journal.complete_run(attempt).state==RunState::completed,"Actual child must complete from its latest retired backend receipt");rejects<Conflict>([&]{journal.complete_run(attempt);});rejects<Conflict>([&]{journal.finish_model_call(attempt);});
            require(self->call("fixture.ping","")=="pong","Atomic run/lease closure must retain transport until owner drain");
        }
        if(mode=="completion_rollback"){
            const auto count=journal.events(id).size();bool retirement_fault=false;try{journal.complete_run(attempt);}catch(const AgentWorkerRpcRemoteError& error){retirement_fault=error.code()=="failed";}require(retirement_fault,"Expected backend retirement transaction fault");require(journal.run(id).state==RunState::running&&journal.run_history(id).size()==1&&journal.events(id).size()==count,"Injected retirement fault must roll back assistant, run and lifecycle event writes");
        }
        if(mode=="normal"){
            rejects<Conflict>([&]{client.complete(attempt,input,[](const ModelEvent&){});});auto changed=input;changed.include_usage=false;rejects<Conflict>([&]{client.complete(attempt,changed,[](const ModelEvent&){});});rejects<Conflict>([&]{client.complete("unfunded-attempt",input,[](const ModelEvent&){});});
            const auto forged=Json{{"attempt_id",attempt},{"request",encode_agent_model_request(input)},{"endpoint","must-not-route"}}.dump();rejects<AgentWorkerRpcRemoteError>([&]{self->call("model.complete",forged);});rejects<AgentWorkerRpcRemoteError>([&]{self->call("model.unknown","");});
            for(unsigned i=0;i<6;++i)require(journal.reserve_model_call("capacity-"+std::to_string(i)).state=="reserved","Backend must fund only the remaining durable allowance");
            rejects<RootBudgetExhausted>([&]{journal.reserve_model_call("capacity-over");});require(journal.reserve_model_call("capacity-0").state=="reserved"&&journal.root_budget(id).model_calls_reserved==8,"Exhaustion and reserved replay must not mint or refund allowance");
            rejects<Conflict>([&]{journal.complete_run(attempt);});
        }
        std::array<wchar_t,2> env{};require(GetEnvironmentVariableW(L"XMIND_AUTH_TOKEN",env.data(),static_cast<DWORD>(env.size()))==0,"Child must not inherit the backend auth environment");return Json{{"pid",GetCurrentProcessId()},{"completion",encode_agent_model_completion(result)},{"actual_assistant_json",actual_assistant},{"observed_events",observed}}.dump();
    },Clock::now()+20s,std::move(sdk_services));self=&peer;peer.start();peer.wait_closed();peer.stop();if(held_exit.value)require(WaitForSingleObject(held_exit.value,10000)==WAIT_OBJECT_0,"Completed child waits for explicit physical release");return 0;
}
void duplicate_rpc(const std::shared_ptr<const BoundProcessExecutable>& image){
    auto worker=AgentWorkerProcess::launch(image,{"rpc-protocol","rpc-protocol","rpc-workspace","rpc-protocol-generation",7},Clock::now()+5s);fixture_worker_channel(worker->channel()).send({"fixture.boot","duplicate"},Clock::now()+5s);std::atomic<unsigned> accepted=0;FixtureWorkerRpcPeer peer(worker->channel(),[&](const std::string& method,const std::string&,AgentWorkerRpcSink,std::stop_token){require(method=="fixture.ping","Unexpected replay fixture method");++accepted;return std::string("pong");},Clock::now()+10s);peer.start();peer.wait_closed();peer.stop();require(accepted==1&&worker->wait(Clock::now()+5s)==0,"New authenticated frame with replayed RPC ID must not redispatch its handler");
}
void root(PersistenceService& store,const std::string& id,const std::string& identity){
    const bool runner=id=="rpc-runner"||id=="rpc-runner_error"||id=="rpc-runner_cancel";store.create_session(id,"Controlled cross-process model RPC").get();RootBudgetSpec budget{"native.direct-agent",1,runner?"workspace:none":"rpc-workspace",identity,0,0,8,600000};
    store.start_prompt_run(id,id,runner?Json{{"content","Native child model RPC "+id.substr(4)+"."}}.dump():R"({"content":"Controlled native child model fixture"})",budget).get();
    if(!runner){store.transition(id,RunState::queued,RunState::running).get();store.append_event(id,"agent.workspace_membership",R"({"workspace_id":"rpc-workspace","revision":7,"snapshot":"backend_fixture"})").get();}
    store.append_event(id,"fixture.journal_owned",R"({"opaque":1.0000000000000001,"text":"owned\u0000value"})").get();
}
void drain_timeout(PersistenceService& store,const std::shared_ptr<const BoundProcessExecutable>& image){
    const std::string id="rpc-drain_wait",generation="generation-drain_wait",identity=R"({"wire":"chat-completions","model_id":"worker-rpc-fixture"})";root(store,id,identity);
    const auto name=L"Local\\xmind-drain-"+std::to_wstring(GetCurrentProcessId())+L"-"+std::to_wstring(std::random_device{}());
    struct ReleaseEvent {HANDLE value;~ReleaseEvent(){if(value){SetEvent(value);CloseHandle(value);}}} release{CreateEventW(nullptr,TRUE,FALSE,name.c_str())};require(release.value&&GetLastError()!=ERROR_ALREADY_EXISTS,"Drain timeout needs a fresh owned release event");
    auto worker=AgentWorkerProcess::launch(image,{id,id,"rpc-workspace",generation,7},Clock::now()+5s);const auto pid=worker->pid();const auto birth=worker->creation_time();const auto lease=store.admit_agent_worker({generation,id,id,"rpc-workspace",7,pid,std::to_string(birth),worker->executable_identity(),identity}).get().spec;
    store.reserve_model_call(id,id,"held-without-dispatch",ModelCallRole::parent).get();
    fixture_worker_channel(worker->channel()).send({"fixture.boot","drain_wait"},Clock::now()+5s);fixture_worker_channel(worker->channel()).send({"fixture.wait_control",std::string(name.begin(),name.end())},Clock::now()+5s);require(fixture_worker_channel(worker->channel()).receive(Clock::now()+5s).operation=="fixture.waiting","Child must acknowledge its explicit blocked exit boundary");
    FixtureWorkerRpcPeer peer(worker->channel(),[](const std::string&,const std::string&,AgentWorkerRpcSink,std::stop_token)->std::string{throw std::runtime_error("Unexpected drain-only RPC");},Clock::now()+10s);peer.start();const auto events=store.events(id).get().size();
    rejects<AgentWorkerChannelTimeout>([&]{drain_and_terminate_agent_worker(store,*worker,peer,lease,RunState::cancelled,"cancelled",Clock::now()-1ms);});
    require(worker->alive()&&!peer.alive()&&worker->pid()==pid&&worker->creation_time()==birth&&store.run(id).get().state==RunState::running&&store.agent_worker_lease(generation).get().state=="active"&&store.events(id).get().size()==events&&store.root_budget(id).get().model_calls_reserved==1,"Observation timeout must retain the exact live child and durable ownership without terminal commit or charge reset");
    require(SetEvent(release.value)!=0,"Only explicit owner release may unblock the child");const auto terminal=drain_and_terminate_agent_worker(store,*worker,peer,lease,RunState::cancelled,"cancelled",Clock::now()+5s);
    require(terminal.exit_code==0&&terminal.run.state==RunState::cancelled&&!worker->alive()&&worker->pid()==pid&&worker->creation_time()==birth&&store.root_budget(id).get().model_calls_reserved==1,"Reobservation must finish the same child without restart, dispatch or refund");
    std::cout<<"Owned drain observation timeout verified: child_pid="<<pid<<" creation_time="<<birth<<" stayed live until explicit release; same process retired without restart or model dispatch."<<std::endl;
}

void model_case(PersistenceService& store,const std::shared_ptr<const BoundProcessExecutable>& image,const std::string& base,const std::string& mode,const std::function<void()>& clear_terminal_fault={}){
    const std::string id="rpc-"+mode,generation="generation-"+mode,identity=R"({"wire":"chat-completions","model_id":"worker-rpc-fixture"})";std::string attempt="attempt-"+mode;root(store,id,identity);const auto deadline=Clock::now()+20s;const auto workspace=(mode=="runner"||mode=="runner_error"||mode=="runner_cancel")?"workspace:none":"rpc-workspace";const auto revision=(mode=="runner"||mode=="runner_error"||mode=="runner_cancel")?1:7;
    auto worker=AgentWorkerProcess::launch(image,{id,id,workspace,generation,revision},deadline);require(worker->pid()!=GetCurrentProcessId(),"Model proxy must execute in a distinct actual child PID");std::cout<<"Native RPC case "<<mode<<" child_pid="<<worker->pid()<<" creation_time="<<worker->creation_time()<<std::endl;AgentWorkerLeaseSpec lease{generation,id,id,workspace,revision,worker->pid(),std::to_string(worker->creation_time()),worker->executable_identity(),identity};lease=store.admit_agent_worker(lease).get().spec;
    if(mode=="normal"){store.reserve_model_call(id,id,"stale-attempt",ModelCallRole::parent).get();store.start_model_call(id,id,"stale-attempt").get();}ChatProviderConfig config{base+"/"+mode,"worker-rpc-fixture",Capability::supported,Capability::supported};config.deadline=10s;config.idle_timeout=10s;auto gateway=make_persistence_agent_model_gateway(store,CredentialReference{"worker","rpc-model","provider:chat"});AgentWorkerModelHost host(store,lease,config,{},AgentWorkerModelPolicy{true,{},(mode=="completion"||mode=="completion_delivery"||mode=="completion_hold")?identity:std::string{}},gateway,deadline);
    auto foreign=worker->channel().scope();foreign.run_id="foreign-run";rejects<Conflict>([&]{bind_agent_worker_model_rpc(host,foreign);});auto dispatch=bind_agent_worker_model_rpc(host,worker->channel().scope());std::atomic<unsigned> observed=0;std::promise<void> captured,release;auto captured_ready=captured.get_future();auto released=release.get_future().share();
    rejects<Conflict>([&]{bind_agent_worker_journal_rpc(store,lease,foreign,deadline);});auto forged_lease=lease;++forged_lease.pid;rejects<Conflict>([&]{store.read_agent_worker_journal(forged_lease,{AgentWorkerJournalReadKind::run,id}).get();});
    auto journal_dispatch=bind_agent_worker_journal_rpc(store,lease,worker->channel().scope(),deadline);
    std::atomic<bool> rollback_observed=false,provider_failure_observed=false,runner_stream_seen=false;std::promise<void> runner_streaming;auto runner_stream_ready=runner_streaming.get_future();
    FixtureWorkerRpcHandler journal_invoke=[&](const std::string& method,const std::string& payload,AgentWorkerRpcSink sink,std::stop_token cancel)->std::string{try{return journal_dispatch(method,payload,std::move(sink),cancel);}catch(const DatabaseError& error){if(mode=="completion_rollback"&&std::string(error.what()).find("fixture_worker_completion_abort")!=std::string::npos)rollback_observed=true;throw;}};
    for(unsigned field=0;field<5;++field){auto changed=lease;if(field==0)++changed.workspace_revision;if(field==1)changed.workspace_id="foreign-workspace";if(field==2)changed.creation_time="1";if(field==3)changed.executable_identity="foreign-image";if(field==4)changed.provider_identity_json=R"({"wire":"chat-completions","model_id":"foreign-model"})";rejects<Conflict>([&]{store.read_agent_worker_journal(changed,{AgentWorkerJournalReadKind::run,id}).get();});}
    auto expired=bind_agent_worker_journal_rpc(store,lease,worker->channel().scope(),Clock::now()-1ms);try{expired("journal.run",Json{{"target",id},{"after",0}}.dump(),{},{});throw std::runtime_error("Expired journal read unexpectedly passed");}catch(const AgentWorkerRpcRemoteError& e){require(e.code()=="timeout","Captured journal deadline must not reset per call");}
    std::stop_source owner_cancel;auto cancelled_read=bind_agent_worker_journal_rpc(store,lease,worker->channel().scope(),deadline,owner_cancel.get_token());owner_cancel.request_stop();try{cancelled_read("journal.run",Json{{"target",id},{"after",0}}.dump(),{},{});throw std::runtime_error("Cancelled journal read unexpectedly passed");}catch(const AgentWorkerRpcRemoteError& e){require(e.code()=="cancelled","Journal read must honor backend owner cancellation");}
    const auto before_rejected_mutation=store.root_budget(id).get().model_calls_reserved;
    for(auto* handler:{&expired,&cancelled_read})for(const auto* method:{"journal.reserve_model","journal.start_model","journal.finish_model","journal.complete_run"})rejects<AgentWorkerRpcRemoteError>([&]{(*handler)(method,R"({"attempt_id":"expired-or-cancelled"})",{},{});});
    auto wrong_process=lease;++wrong_process.pid;rejects<Conflict>([&]{store.reserve_agent_worker_model(wrong_process,"wrong-process",deadline).get();});require(store.root_budget(id).get().model_calls_reserved==before_rejected_mutation,"Rejected deadline/cancelled/foreign-process mutations must leave allowance unchanged");
    FixtureWorkerRpcPeer peer(worker->channel(),[&](const std::string& method,const std::string& payload,AgentWorkerRpcSink sink,std::stop_token cancel)->std::string{
        // Fixture-only malformed authenticated replies exercise the child decoder;
        // they never enter production dispatch or claim an inference attempt.
        if(mode=="normal"&&method=="journal.commit_read_turn"){
            const auto attempt=Json::parse(payload).at("attempt_id").get<std::string>();if(attempt.starts_with("invalid-turn-")){
                const auto index=std::stoul(attempt.substr(13));Json reply={{"model",{{"generation",lease.generation},{"root_run_id",id},{"owner_run_id",id},{"attempt_id",attempt},{"request_binding",std::string(64,'a')}}},{"message_sequences",{1,2}},{"messages_binding",std::string(64,'b')}};
                if(index==0)reply["unexpected"]=true;if(index==1)reply["model"]["generation"]="foreign";if(index==2)reply["message_sequences"]={2,2};if(index==3)reply["message_sequences"]={1,2.5};if(index==4)reply["messages_binding"]="not-a-binding";if(index==5)reply["model"]["attempt_id"]="foreign";if(index==6)reply["message_sequences"]={1,9007199254740992LL};if(index==7)return "{\"messages_binding\":\""+std::string(64,'b')+"\","+reply.dump().substr(1);return reply.dump();
            }
        }
        if(mode=="normal"&&method=="model.complete")for(std::size_t i=0;i<invalid_provider_errors.size();++i)if(Json::parse(payload).at("attempt_id")=="invalid-error-"+std::to_string(i))throw AgentWorkerRpcRemoteError("provider_http",invalid_provider_errors[i]);
        if(method=="fixture.observe_event"){const auto event=decode_agent_model_event(payload);require(event.kind.starts_with("model."),"Nested fixture call must carry its actual model event");++observed;return "recorded";}
        if(method=="fixture.ping")return "pong";if(method.starts_with("journal.")){auto result=journal_invoke(method,payload,std::move(sink),cancel);if(mode=="completion_delivery"&&method=="journal.complete_run"){captured.set_value();while(released.wait_for(10ms)!=std::future_status::ready)if(cancel.stop_requested())throw AgentWorkerRpcRemoteError("cancelled");}return result;}
        std::string result;try{result=dispatch(method,payload,[&](const std::string& bytes){sink(bytes);if(mode=="runner_cancel"&&!runner_stream_seen.exchange(true))runner_streaming.set_value();},cancel);}catch(const AgentWorkerRpcRemoteError& error){if(mode=="runner_error"&&method=="model.complete"&&error.code()=="provider_http")provider_failure_observed=true;throw;}if(mode=="delivery"){captured.set_value();while(released.wait_for(10ms)!=std::future_status::ready)if(cancel.stop_requested())throw AgentWorkerRpcRemoteError("cancelled");}return result;
    },deadline);
    const auto exit_name=L"Local\\xmind-completed-exit-"+std::to_wstring(GetCurrentProcessId())+L"-"+std::to_wstring(std::random_device{}());struct ExitRelease {HANDLE value=nullptr;~ExitRelease(){if(value){SetEvent(value);CloseHandle(value);}}} exit_release;
    if(mode=="completion_hold"){exit_release.value=CreateEventW(nullptr,TRUE,FALSE,exit_name.c_str());require(exit_release.value&&GetLastError()!=ERROR_ALREADY_EXISTS,"Completed drain requires a fresh exit control");}
    fixture_worker_channel(worker->channel()).send({"fixture.boot",mode},deadline);if(exit_release.value)fixture_worker_channel(worker->channel()).send({"fixture.wait_control",std::string(exit_name.begin(),exit_name.end())},deadline);peer.start();
    if(mode=="delivery"||mode=="completion_delivery"){
        auto run=std::async(std::launch::async,[&]{return peer.call("fixture.run",Json{{"attempt_id",attempt}}.dump());});struct Unblock {std::promise<void>& value;~Unblock(){try{value.set_value();}catch(...){}}} unblock{release};require(captured_ready.wait_for(5s)==std::future_status::ready,"Backend must capture the actual provider reply before delivery fault");const auto before=store.agent_worker_model_claim(id,attempt).get();require(before.state=="responded"&&!before.actual_assistant_json.empty(),"Actual response and backend assistant must already be durable before the delivery barrier");if(mode=="completion_delivery")require(store.run(id).get().state==RunState::completed&&store.agent_worker_lease(generation).get().retirement_reason=="completed"&&store.run_history(id).get().size()==2,"Completion and lease closure must commit before the reply-delivery fault");worker->terminate();release.set_value();rejects<AgentWorkerRpcClosed>([&]{run.get();});if(mode=="completion_delivery"){const auto count=store.events(id).get().size();const auto terminal=drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()+5s);const auto repeated=drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()+5s);require(terminal.exit_code==1&&repeated.exit_code==1&&terminal.run.state==RunState::completed&&repeated.run.state==RunState::completed&&store.events(id).get().size()==count,"Lost completion reply and nonzero child exit must preserve canonical completion without another event");std::cout<<"Native completed drain preserved lost completion reply and nonzero exit without terminal rewrite or replay."<<std::endl;}else{peer.stop();require(worker->wait(Clock::now()+5s)==1,"Delivery fault must observe its exact explicitly retired worker");}const auto after=store.agent_worker_model_claim(id,attempt).get();require(after.state=="responded"&&after.actual_response_json==before.actual_response_json&&after.response_binding==before.response_binding&&after.actual_assistant_json==before.actual_assistant_json&&after.assistant_binding==before.assistant_binding,"Worker death after acknowledgement must retain the actual supplied response without replay");
        if(mode=="completion_delivery")require(store.run_history(id).get().size()==2&&store.run_history(id).get().back().json==after.actual_assistant_json,"Lost completion delivery must not duplicate the actual final assistant");
    }else if(mode=="crash"){
        rejects<AgentWorkerRpcClosed>([&]{peer.call("fixture.run",Json{{"attempt_id",attempt}}.dump());});const auto terminal=drain_and_terminate_agent_worker(store,*worker,peer,lease,RunState::failed,"worker_exit",Clock::now()+5s);std::cout<<"Streaming crash retirement: exit_code="<<terminal.exit_code<<" claim="<<store.agent_worker_model_claim(id,attempt).get().state<<std::endl;require(terminal.exit_code==73&&terminal.run.state==RunState::failed&&!worker->alive()&&store.agent_worker_model_claim(id,attempt).get().state=="uncertain","Actual streaming worker death must drain backend dispatch before atomic terminal retirement");std::cout<<"Owned worker exit drained before terminal commit; actual exit code 73 and charged uncertainty retained."<<std::endl;
    }else if(mode=="runner_error"||mode=="runner_cancel"){
        const bool cancelled=mode=="runner_cancel";std::stop_source controller_cancel;Json intent;
        if(cancelled){auto running=std::async(std::launch::async,[&]{return peer.call("fixture.run","{}");});require(runner_stream_ready.wait_for(5s)==std::future_status::ready,"Controller cancellation must wait for the actual runner's backend model stream");controller_cancel.request_stop();require(peer.call("fixture.cancel","{}")=="stop_requested","Exact child must acknowledge the explicit controller stop");intent=Json::parse(running.get());}
        else intent=Json::parse(peer.call("fixture.run","{}"));
        require(intent.size()==2&&intent.at("pid")==worker->pid()&&intent.at("terminal_handoff")== (cancelled?"cancelled":"failed")&&(cancelled?controller_cancel.stop_requested():provider_failure_observed.load()),"Actual AgentRunner must hand off without inventing a terminal Run; backend must own the actual cancellation or provider failure");
        const auto events=store.events(id).get();const auto funded=std::find_if(events.begin(),events.end(),[](const Event& event){return event.kind=="budget.model_call.reserved";});require(funded!=events.end(),"Actual failing runner must own its funded attempt");attempt=Json::parse(funded->json).at("attempt_id").get<std::string>();
        require(worker->alive()&&store.run(id).get().state==RunState::running&&store.agent_worker_lease(generation).get().state=="active"&&store.run_history(id).get().size()==1&&store.agent_worker_model_claim(id,attempt).get().state=="uncertain","Terminal intent must preserve live ownership, unfinished accounting and actual model uncertainty before drain");
        const auto terminal=drain_and_terminate_agent_worker(store,*worker,peer,lease,cancelled?RunState::cancelled:RunState::failed,cancelled?"cancelled":"provider_failure",Clock::now()+5s);const auto retired=store.events(id).get();require(terminal.exit_code==0&&!worker->alive()&&terminal.run.state==(cancelled?RunState::cancelled:RunState::failed)&&store.run_history(id).get().size()==1&&store.root_budget(id).get().model_calls_reserved==1&&std::count_if(retired.begin(),retired.end(),[](const Event& event){return event.kind=="budget.model_call.interrupted";})==1&&std::count_if(retired.begin(),retired.end(),[&](const Event& event){return event.kind==(cancelled?"run.cancelled":"run.failed");})==1,"Only post-drain native retirement may interrupt the real runner's charged attempt and terminalize once");
        if(cancelled)std::cout<<"Actual child AgentRunner cancellation verified: explicit controller stop reached the real runner and model, cancelled handoff before drain, one retained charge and post-exit atomic retirement."<<std::endl;
        else std::cout<<"Actual child AgentRunner provider failure verified: terminal handoff before drain, no fabricated Run, one retained charged attempt, post-exit atomic retirement."<<std::endl;
    }else{
        const auto result=Json::parse(peer.call("fixture.run",Json{{"attempt_id",attempt}}.dump()));if(result.contains("runner_failure"))throw std::runtime_error(result.at("runner_failure").get<std::string>());require(result.at("pid")==worker->pid()&&(mode=="runner"||observed==result.at("observed_events").get<unsigned>()),"Actual child must observe every model event through nested RPC");
        if(mode=="runner"){
            attempt=result.at("attempt_id").get<std::string>();const auto actual=store.agent_worker_model_claim(id,attempt).get();const auto history=store.run_history(id).get();const auto events=store.events(id).get();
            require(result.at("actual_runner")==true&&store.run(id).get().state==RunState::completed&&store.agent_worker_lease(generation).get().retirement_reason=="completed"&&history.size()==2&&history.back().json==actual.actual_assistant_json&&result.at("actual_assistant_json").get<std::string>()==actual.actual_assistant_json,"Real child AgentRunner must persist exactly its backend model receipt and atomically retire");
            require(std::count_if(events.begin(),events.end(),[](const Event& e){return e.kind=="run.running";})==1&&std::count_if(events.begin(),events.end(),[](const Event& e){return e.kind.starts_with("model.");})==result.at("observed_events").get<std::int64_t>(),"Child AgentRunner must start once and acknowledge every actual model event without duplicates");
            std::cout<<"Actual AgentRunner executed in child PID "<<worker->pid()<<" through queued startup, scoped funding, backend stream acknowledgements and canonical completion."<<std::endl;
        }else
        if(mode=="normal"){
            const auto actual=store.agent_worker_model_claim(id,attempt).get();require(actual.state=="responded"&&result.at("completion")==actual.actual_response_json&&Json::parse(decode_agent_model_completion(actual.actual_response_json).usage_json).at("total_tokens")==10,"Child must receive exact durable supplied response and usage bytes");
            store.retire_agent_worker(generation,"cancelled").get();require(worker->alive(),"Authority revocation must be tested while the actual child remains alive");require(peer.call("fixture.stale",R"({"attempt_id":"stale-attempt"})")=="stale-rejected","A valid worker channel must lose model authority after lease revocation");rejects<NotFound>([&]{store.agent_worker_model_claim(id,"stale-attempt").get();});
        }else if(mode=="completion"||mode=="completion_hold"){const auto actual=store.agent_worker_model_claim(id,attempt).get();const auto history=store.run_history(id).get();require(store.run(id).get().state==RunState::completed&&store.agent_worker_lease(generation).get().retirement_reason=="completed"&&history.size()==2&&history.back().json==actual.actual_assistant_json&&result.at("actual_assistant_json")==actual.actual_assistant_json&&Json::parse(history.back().json).at("provider_context")==Json::parse(identity),"Actual child closure must persist exactly the backend assistant and captured provider context, and retire its lease atomically");}
        else if(mode=="completion_rollback"){const auto actual=store.agent_worker_model_claim(id,attempt).get();require(rollback_observed&&store.run(id).get().state==RunState::running&&store.run_history(id).get().size()==1&&store.agent_worker_lease(generation).get().state=="active"&&store.agent_worker_lease(generation).get().revision==1&&actual.state=="responded"&&actual.actual_assistant_json==result.at("actual_assistant_json").get<std::string>(),"Completion rollback must preserve lease authority, charged actual model acknowledgement and absence of an invented final message");std::cout<<"Observed injected completion retirement fault; run/history/events/lease rollback verified."<<std::endl;}
        else if(mode=="overflow"||mode=="other_error"){const auto claim=store.agent_worker_model_claim(id,attempt).get();require(result.at("provider_error")==true&&observed==0&&claim.state=="uncertain"&&claim.actual_response_json.empty(),"Provider failure must retain the charged claim without inventing a completion or authorizing retry");}
        else require(result.at("cancelled")==true&&store.agent_worker_model_claim(id,attempt).get().state=="uncertain","Acknowledged streaming cancellation must retain uncertainty and no invented final response");
        if(mode=="cancel"||mode=="overflow"||mode=="other_error"){
            auto wrong=lease;++wrong.pid;rejects<Conflict>([&]{drain_and_terminate_agent_worker(store,*worker,peer,wrong,RunState::cancelled,"cancelled",Clock::now()+5s);});require(worker->alive()&&peer.alive(),"Identity mismatch must not stop the actual owned worker or RPC");
            if(mode=="cancel"){
                auto other=AgentWorkerProcess::launch(image,worker->channel().scope(),Clock::now()+5s);FixtureWorkerRpcPeer alien(other->channel(),[](const std::string&,const std::string&,AgentWorkerRpcSink,std::stop_token){return std::string{};},Clock::now()+5s);
                rejects<std::invalid_argument>([&]{drain_and_terminate_agent_worker(store,*worker,alien,lease,RunState::cancelled,"cancelled",Clock::now()+5s);});require(worker->alive()&&peer.alive()&&other->alive(),"Matching scope alone cannot authorize stopping another channel");other->terminate();require(other->wait(Clock::now()+5s)==1,"Only the explicitly owned unused fixture child may be retired");
            }
            if(mode=="other_error"){
                const auto events=store.events(id).get().size(),history=store.run_history(id).get().size();const auto claim_before=store.agent_worker_model_claim(id,attempt).get();bool observed_fault=false;
                try{drain_and_terminate_agent_worker(store,*worker,peer,lease,RunState::failed,"provider_failure",Clock::now()+5s);}catch(const DatabaseError& error){observed_fault=std::string(error.what()).find("fixture_post_drain_abort")!=std::string::npos;}
                const auto claim_after=store.agent_worker_model_claim(id,attempt).get();require(observed_fault&&!worker->alive()&&!peer.alive()&&store.run(id).get().state==RunState::running&&store.agent_worker_lease(generation).get().state=="active"&&store.agent_worker_lease(generation).get().revision==1&&store.events(id).get().size()==events&&store.run_history(id).get().size()==history&&store.root_budget(id).get().model_calls_reserved==1&&claim_after.state==claim_before.state&&claim_after.actual_response_json==claim_before.actual_response_json,"Post-drain recording fault must preserve active durable ownership, charged facts and exact history/events while the same child remains exited");
                require(static_cast<bool>(clear_terminal_fault),"Post-drain fixture needs its explicit fault remover");clear_terminal_fault();std::cout<<"Post-drain terminal write fault verified: exact exited child retained, durable ownership rolled back, no model replay."<<std::endl;
            }
            const bool cancelled=mode=="cancel";const auto terminal=drain_and_terminate_agent_worker(store,*worker,peer,lease,cancelled?RunState::cancelled:RunState::failed,cancelled?"cancelled":"provider_failure",Clock::now()+5s);require(terminal.exit_code==0&&terminal.run.state==(cancelled?RunState::cancelled:RunState::failed)&&!worker->alive()&&store.agent_worker_lease(generation).get().state=="retired","Owned channel and handlers must drain and actual child exit before terminal commit");std::cout<<"Owned "<<mode<<" worker drained before terminal commit; actual exit code 0 and charged uncertainty retained."<<std::endl;
        }else if(mode=="completion_hold"){
            const auto count=store.events(id).get().size(),history=store.run_history(id).get().size();const auto pid=worker->pid();const auto birth=worker->creation_time();std::promise<void> timed_out;auto timeout_seen=timed_out.get_future();std::atomic<bool> next_ran=false;RootWorkExecutor pool(1,2);
            auto first=pool.stage([&](std::stop_token){rejects<AgentWorkerChannelTimeout>([&]{drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()-1ms);});timed_out.set_value();require(WaitForSingleObject(exit_release.value,5000)==WAIT_OBJECT_0,"Owner must explicitly release the same completed child");const auto terminal=drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()+5s);require(terminal.exit_code==0&&terminal.run.state==RunState::completed&&!worker->alive(),"Physical worker action ends only after the same completed child exits");});first->commit();require(timeout_seen.wait_for(5s)==std::future_status::ready,"Completed drain must expose its observation timeout");
            auto second=pool.stage([&](std::stop_token){next_ran=true;});second->commit();require(pool.running()==1&&pool.waiting()==1&&!next_ran&&worker->alive()&&!peer.alive()&&worker->pid()==pid&&worker->creation_time()==birth&&store.run(id).get().state==RunState::completed&&store.events(id).get().size()==count,"Durable completion and an observation timeout cannot release physical root capacity or restart the child");require(SetEvent(exit_release.value)!=0,"Only explicit owner release may permit child exit");first->result().get();second->result().get();const auto repeated=drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()+5s);require(next_ran&&repeated.exit_code==0&&pool.running()==0&&store.events(id).get().size()==count&&store.run_history(id).get().size()==history&&store.root_budget(id).get().model_calls_reserved==1,"Reobservation preserves completion, exact history/events and one charge; capacity releases after exit");
            std::cout<<"Completed drain physical capacity verified: child_pid="<<pid<<" creation_time="<<birth<<"; timeout retained one occupied root slot and queued work until explicit exit, without model replay."<<std::endl;
        }else if(mode=="completion"){auto wrong=lease;wrong.provider_identity_json="{}";rejects<Conflict>([&]{drain_completed_agent_worker(store,*worker,peer,wrong,Clock::now()+5s);});require(worker->alive()&&peer.alive(),"Full retired lease mismatch cannot stop a completed child");const auto terminal=drain_completed_agent_worker(store,*worker,peer,lease,Clock::now()+5s);require(terminal.exit_code==0&&terminal.run.state==RunState::completed,"Native completed drain observes canonical completion");}else{peer.stop();require(worker->wait(Clock::now()+5s)==0,"Normal RPC owner closure must let the actual worker exit cleanly");}
    }
    if(store.agent_worker_lease(generation).get().state=="active")store.retire_agent_worker(generation,mode=="normal"?"completed":mode=="cancel"?"cancelled":"worker_exit").get();require(store.root_budget(id).get().model_calls_reserved==(mode=="normal"?8:1),"RPC cancellation/crash/delivery must never refund charged model allowance");
}
}
int main(int argc,char** argv){initialize_fixture_worker_channel();worker_crash_fixture::install();try{if(argc>1&&std::string(argv[1])=="agent-channel-worker")return child(argc,argv);if(argc==2&&std::string(argv[1])=="--listing-history"){model_listing_history_fixture::contract();return 0;}if(argc!=4&&argc!=5)return 2;const std::string phase=argc==5?argv[4]:"all";if(phase!="all"&&phase!="transport"&&phase!="production"&&phase!="clock"&&phase!="attached")return 2;values_contract();auto image=ForegroundProcess::bind_executable(executable());if(phase=="clock"){worker_journal_role_fixture::parent(image);return 0;}if(phase!="attached")duplicate_rpc(image);std::random_device random;std::filesystem::path folder;for(unsigned i=0;i<32;++i){auto candidate=std::filesystem::temp_directory_path()/("xmind-model-rpc-"+std::to_string(random())+"-"+std::to_string(random()));if(std::filesystem::create_directory(candidate)){folder=std::move(candidate);break;}}require(!folder.empty(),"Cannot create private model RPC fixture");{
    {PersistenceService initialize((folder/"state.sqlite").string(),{argv[1],argv[2]});initialize.close();}
    {XlangSqlite fault((folder/"state.sqlite").string(),{argv[1],argv[2]});fault.execute("CREATE TRIGGER fixture_worker_completion_abort BEFORE INSERT ON events WHEN NEW.run_id='rpc-completion_rollback' AND NEW.kind='worker.lease.retired' AND json_extract(NEW.payload,'$.reason')='completed' BEGIN SELECT RAISE(ABORT,'fixture_worker_completion_abort'); END");}
    {XlangSqlite fault((folder/"state.sqlite").string(),{argv[1],argv[2]});fault.execute("CREATE TRIGGER fixture_worker_read_turn_abort BEFORE INSERT ON information WHEN NEW.category='native-agent-worker-tool-turns' AND json_extract(NEW.payload,'$.model.root_run_id')='rpc-read_turn_rollback' BEGIN SELECT RAISE(ABORT,'fixture_worker_read_turn_abort'); END");}
    {XlangSqlite fault((folder/"state.sqlite").string(),{argv[1],argv[2]});fault.execute("CREATE TRIGGER fixture_post_drain_abort BEFORE UPDATE ON information WHEN OLD.category='native-agent-worker-leases' AND json_extract(NEW.payload,'$.spec.generation')='generation-other_error' AND json_extract(NEW.payload,'$.state')='retired' BEGIN SELECT RAISE(ABORT,'fixture_post_drain_abort'); END");}
    PersistenceService store((folder/"state.sqlite").string(),{argv[1],argv[2]});if(std::string(argv[3])=="prelaunch-expired"){const auto directory=folder/"expired-startup";require(std::filesystem::create_directory(directory),"Fresh expired startup workspace required");WorkspaceTools workspace(directory.string());worker_supervisor_fixture::expired_prelaunch(store,image,workspace.identity(),R"({"wire":"chat-completions","model_id":"worker-rpc-fixture"})");store.close();return 0;}if(std::string(argv[3])=="graph-callable"){const auto product=ForegroundProcess::bind_executable((std::filesystem::u8path(executable()).parent_path()/"xmind.exe").string());worker_graph_callable_fixture::parent(store,product,folder,{argv[1],argv[2]});store.close();return 0;}if(std::string(argv[3])=="graph-no-context"){const auto product=ForegroundProcess::bind_executable((std::filesystem::u8path(executable()).parent_path()/"xmind.exe").string());worker_graph_coding_fixture::parent(store,product,folder,{argv[1],argv[2]},false);store.close();return 0;}const std::string secret="synthetic-model-rpc-not-live";store.put_credential("worker","rpc-model","provider:chat","Controlled RPC peer",SecretBytes(std::span<const std::uint8_t>(reinterpret_cast<const std::uint8_t*>(secret.data()),secret.size())),0).get();
    if(phase=="attached"){
        const auto product=ForegroundProcess::bind_executable((std::filesystem::u8path(executable()).parent_path()/"xmind.exe").string());
        worker_coding_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]},true);
    }else{
    root(store,"rpc-foreign",R"({"wire":"chat-completions","model_id":"worker-rpc-fixture"})");if(phase!="production"){for(const auto* mode:{"normal","cancel","crash","delivery","overflow","other_error","completion","completion_delivery","completion_rollback","completion_hold","runner","runner_error","runner_cancel"})model_case(store,image,argv[3],mode,[&]{XlangSqlite fault((folder/"state.sqlite").string(),{argv[1],argv[2]});fault.execute("DROP TRIGGER fixture_post_drain_abort");});for(const auto* mode:{"read","read_delivery","read_denied","read_cancel","read_turn_delivery","read_turn_rollback"})worker_read_fixture::parent(store,image,argv[3],folder,mode);for(const auto* mode:{"file_create","file_denied","file_cancel","file_delivery","file_unrecorded"})worker_file_fixture::parent(store,image,argv[3],folder,mode,{argv[1],argv[2]});worker_context_fixture::parent(store,image,argv[3],folder);worker_context_fixture::parent(store,image,argv[3],folder,"runner_read");worker_context_fixture::parent(store,image,argv[3],folder,"runner_read_cancel");worker_context_fixture::parent(store,image,argv[3],folder,"native_runner_read");worker_context_fixture::parent(store,image,argv[3],folder,"native_runner_read_cancel");}const auto product=ForegroundProcess::bind_executable((std::filesystem::u8path(executable()).parent_path()/"xmind.exe").string());if(phase!="transport"){worker_service_fixture::parent(store,product,argv[3],folder);worker_factory_fixture::parent(store,product,argv[3],folder);worker_profile_factory_fixture::parent(store,product,argv[3],folder);worker_supervisor_fixture::parent(store,product,argv[3],folder);worker_delegated_runner_fixture::parent(store,product,folder);worker_graph_runner_fixture::parent(store,product,folder,{argv[1],argv[2]});worker_graph_scheduler_fixture::parent(store,product,folder,{argv[1],argv[2]});worker_graph_scheduler_fixture::parent(store,product,folder,{argv[1],argv[2]},true);worker_graph_scheduler_fixture::parent(store,product,folder,{argv[1],argv[2]},true,true);worker_graph_coding_fixture::parent(store,product,folder,{argv[1],argv[2]});worker_delegated_scheduler_fixture::parent(store,product,folder,{argv[1],argv[2]});worker_parent_delegation_fixture::parent(store,product,argv[3],folder);worker_parent_delegation_fixture::parent(store,product,argv[3],folder,"parent_delegation_counted",{argv[1],argv[2]});worker_parent_delegation_fixture::parent(store,product,argv[3],folder,"parent_delegation_unrecorded",{argv[1],argv[2]});for(const auto* mode:{"parent_delegation_denied","parent_delegation_budget","parent_delegation_cancel","parent_delegation_child_failure"})worker_parent_delegation_fixture::parent(store,product,argv[3],folder,mode);worker_context_fixture::parent(store,product,argv[3],folder,"product_no_tools");worker_context_fixture::parent(store,product,argv[3],folder,"product_read");worker_context_fixture::parent(store,product,argv[3],folder,"product_read_cancel");worker_context_fixture::parent(store,product,argv[3],folder,"product_read_error");worker_context_fixture::parent(store,product,argv[3],folder,"product_profile_read");worker_context_fixture::parent(store,product,argv[3],folder,"product_profile_read_cancel");for(const auto* mode:{"product_admission_cancel","product_admission_timeout","product_journal_cancel","product_journal_timeout"})worker_context_fixture::parent(store,product,argv[3],folder,mode);worker_coding_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]});worker_coding_language_fixture::parent(store,product,argv[3],folder);worker_coding_callable_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]});worker_coding_skills_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]});worker_coding_context_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]});worker_context_failure_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]});worker_coding_process_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]});worker_coding_service_fixture::parent(store,product,argv[3],folder,{argv[1],argv[2]});worker_coding_service_fixture::asynchronous(store,product,argv[3],folder,{argv[1],argv[2]});worker_coding_service_fixture::asynchronous(store,product,argv[3],folder,{argv[1],argv[2]},true);worker_journal_role_fixture::parent(image);worker_control_rpc_fixture::parent(image,folder,{argv[1],argv[2]});worker_remote_rpc_fixture::parent(image,folder,{argv[1],argv[2]});worker_coding_remote_fixture::parent(store,product,argv[3],folder);worker_coding_remote_fixture::parent(store,product,argv[3],folder,true);worker_coding_remote_fixture::factory(store,product,argv[3],folder);worker_coding_remote_fixture::factory(store,product,argv[3],folder,true);worker_coding_remote_fixture::factory(store,product,argv[3],folder,false,true);for(const auto* mode:{"process_create","process_denied","process_cancel","process_delivery","process_unrecorded"})worker_process_fixture::parent(store,image,argv[3],folder,mode,{argv[1],argv[2]});{auto invalid=AgentWorkerProcess::launch(product,{"bad-boot","bad-boot","workspace:none","bad-boot",1},Clock::now()+5s);rejects<AgentWorkerProtocolError>([&]{invalid->channel().configure_model({false,{"lrpc:1",std::string(64,'a'),0}},Clock::now()+5s);});invalid->terminate();require(!invalid->alive(),"Invalid startup must be refused before execution and its exact owner retired");std::cout<<"Invalid typed startup refused before execution; owned child retired."<<std::endl;}drain_timeout(store,image);}}
    std::cout<<"Fixture persistence close begin."<<std::endl;store.close();std::cout<<"Fixture persistence close returned."<<std::endl;}
    std::cout<<"Fixture workspace removal begin."<<std::endl;std::filesystem::remove_all(folder);std::cout<<"Fixture workspace removal returned."<<std::endl;std::cout<<"Actual child model RPC, nested stream callbacks, scope/duplicate rejection, cancellation, crash and lost delivery passed; product AgentRunner/journal/tool placement remains open.\n";return 0;
}catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}}

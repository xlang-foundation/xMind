#pragma once
#include "agentflow/public_usage.hpp"
#include "agentflow/public_work_plan.hpp"
#include <algorithm>
#include <cstdint>
#include <initializer_list>
#include <stdexcept>
#include <string>
#include <string_view>

namespace agentflow::watch_protocol {
using Json=nlohmann::json;
inline constexpr std::size_t page_size=32;
inline constexpr std::int64_t max_cursor=9007199254740991LL;
inline bool identity(std::string_view id){
    return !id.empty() && id.size()<=128 &&
        id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")==std::string_view::npos;
}
inline bool terminal(std::string_view state){
    return state=="completed" || state=="cancelled" || state=="failed";
}
// Discovery and projection share the public vocabulary. Unknown internal
// events collapse to progress without exposing their names or payloads.
inline constexpr std::string_view event_types[]={
        "progress",
        "run.queued","run.running","run.paused","run.completed","run.cancelled","run.failed",
        "budget.model_call.started","budget.model_call.finished","model.text","model.refusal","model.usage",
        "conversation.assistant","tool.started","tool.completed","tool.failed",
        "operation.awaiting_approval","operation.approved","operation.ready","operation.expired","operation.denied","operation.executing",
        "operation.succeeded","operation.failed","operation.cancelled","operation.uncertain"
};
inline constexpr std::string_view diagnostic_types[]={
    "worker.model.provider_error","worker.model.request_timeout","budget.model_call.interrupted",
    "agent.incomplete_action_retry","agent.read_answer_retry","agent.command_repeat_skipped","agent.model_call_limits",
    "agent.command_evidence_required","agent.command_report_corrected","agent.edit_repeat_skipped","agent.provider_traffic","agent.work_plan",
    "agent.test_evidence_restored"
};
inline Json capabilities(bool diagnostics,bool retries,bool skipped_commands,bool limits=false,bool command_recovery=false,bool edit_skips=false,bool traffic=false,bool plans=false,bool test_evidence=false){
    Json result={{"schema_version",1},{"page_size",page_size},{"max_cursor",max_cursor},
                 {"event_types",Json::array()},{"diagnostic_event_types",Json::array()}};
    for(auto name:event_types)result["event_types"].push_back(std::string(name));
    if(diagnostics)for(auto name:diagnostic_types)
        if((retries||(name!="agent.incomplete_action_retry"&&name!="agent.read_answer_retry"))&&
           (skipped_commands||name!="agent.command_repeat_skipped")&&
           (edit_skips||name!="agent.edit_repeat_skipped")&&
           (limits||name!="agent.model_call_limits")&&
           (plans||name!="agent.work_plan")&&
           (test_evidence||name!="agent.test_evidence_restored")&&
           (traffic||name!="agent.provider_traffic")&&
           (command_recovery||(name!="agent.command_evidence_required"&&name!="agent.command_report_corrected")))
            result["diagnostic_event_types"].push_back(std::string(name));
    return result;
}
inline bool duplicate_edit(const Json& data){
    return data.contains("name") && data.at("name")=="edit_file" &&
        data.contains("data") && data.at("data").contains("skipped") &&
        data.at("data").at("skipped")=="duplicate_edit";
}
// Project at the backend and again at the application boundary.
inline constexpr std::initializer_list<std::string_view> action_errors={
    "empty","output_limit","invalid_action","invalid_sequence","missing_field","missing_plan","invalid_block","invalid_edit"
};
// Dispatch receipts and historical usage expose the same bounded values.
// An incomplete set cannot establish a deadline for a particular attempt.
inline Json public_call_limits(const Json& data){
    Json limits=Json::object();
    if(!data.is_object())return limits;
    for(const auto* key:{"deadline_ms","idle_ms","run_ms","remaining_ms","first_output_ms"}){
        if(!data.contains(key)){
            if(std::string_view(key)=="first_output_ms")continue;
            return Json::object();
        }
        const auto& value=data.at(key);
        const bool turn=std::string_view(key)=="run_ms"||std::string_view(key)=="remaining_ms";
        if(!value.is_number_integer()||value<1||value>(turn?1800000:600000))return Json::object();
        limits[key]=value;
    }
    if(limits.at("deadline_ms")>limits.at("remaining_ms")||limits.at("remaining_ms")>limits.at("run_ms")||
       (limits.contains("first_output_ms")&&limits.at("first_output_ms")>limits.at("deadline_ms")))
        return Json::object();
    return limits;
}
inline Json project(std::string kind,const Json& data,bool diagnostics=false,bool tool_receipts=false,bool edit_skips=true,bool traffic=true,bool plans=false,bool response_times=false,bool rejected_times=false,bool legacy_receipts=false,bool action_failures=false,bool search_coverage=false){
    Json payload=Json::object();
    // Reuse the existing completion cursor. A skipped activity has no new
    // operation. Return only its identity and the original write reference.
    const bool raw_skip=kind=="tool.completed" && duplicate_edit(data);
    if(kind=="agent.work_plan"){
        if(!diagnostics||!plans||!public_work_plan::valid(data))
            return {{"kind","progress"},{"payload",Json::object()}};
        for(const auto* key:{"revision","steps","current"})payload[key]=data.at(key);
        return {{"kind",kind},{"payload",payload}};
    }
    if(kind=="agent.provider_traffic"){
        const Json generic={{"kind","progress"},{"payload",Json::object()}};
        if(!diagnostics||!traffic||!data.is_object()||!data.contains("attempt_id")||
           !data.at("attempt_id").is_string()||!data.contains("at_ms"))return generic;
        const auto& id=data.at("attempt_id").get_ref<const std::string&>();
        const auto& stamp=data.at("at_ms");
        if(id.size()!=32||id.find_first_not_of("0123456789abcdef")!=std::string::npos||
           !stamp.is_number_integer()||stamp<1||stamp>253402300799999LL)return generic;
        Json payload={{"attempt_id",id},{"at_ms",stamp}};
        if(data.contains("sse_comment")&&data.at("sse_comment")==true)payload["sse_comment"]=true;
        return {{"kind",kind},{"payload",payload}};
    }
    if(kind=="agent.edit_repeat_skipped" || (raw_skip && diagnostics && edit_skips)){
        const auto& receipt=raw_skip?data.at("data"):data;
        const auto valid=[](const Json& object,const char* key){
            if(!object.contains(key)||!object.at(key).is_string())return false;
            const auto& id=object.at(key).get_ref<const std::string&>();
            return id.size()==32 && id.find_first_not_of("0123456789abcdef")==std::string::npos;
        };
        if(!diagnostics || !edit_skips || !valid(data,"activity_id") || !valid(receipt,"previous_operation_id") ||
           data.at("activity_id")==receipt.at("previous_operation_id"))
            return {{"kind","progress"},{"payload",Json::object()}};
        return {{"kind","agent.edit_repeat_skipped"},{"payload",{
            {"activity_id",data.at("activity_id")},{"previous_operation_id",receipt.at("previous_operation_id")}}}};
    }
    const bool diagnostic=diagnostics&&std::ranges::find(diagnostic_types,kind)!=std::end(diagnostic_types);
    const bool interrupted=diagnostic&&kind=="budget.model_call.interrupted";
    const bool retry=diagnostic&&kind=="agent.incomplete_action_retry";
    const bool skipped=diagnostic&&kind=="agent.command_repeat_skipped";
    const bool worker=diagnostic&&kind.starts_with("worker.model.");
    if(!diagnostic&&std::ranges::find(event_types,kind)==std::end(event_types))kind="progress";
    if(!data.is_object() && kind!="progress")throw std::runtime_error("Invalid event payload");
    const auto copy_id=[&](const char* key){
        if(data.contains(key)&&data.at(key).is_string()&&identity(data.at(key).get_ref<const std::string&>()))
            payload[key]=data.at(key);
    };
    const auto usage=[&](const Json& source){
        auto counts=connection_values::public_usage(source);
        if(diagnostics && source.contains("input_tokens_scope") && source.at("input_tokens_scope")=="uncached")
            counts["input_tokens_scope"]="uncached";
        return counts;
    };
    if(kind=="model.usage")payload=usage(data);
    if(kind=="model.text"||kind=="model.refusal"){
        if(data.value("pending",false))payload["pending"]=true;
        else if(data.contains("text")&&data.at("text").is_string())payload["text"]=data.at("text");
    }
    if(kind=="conversation.assistant"){
        if(data.contains("content")&&data.at("content").is_string())payload["content"]=data.at("content");
        for(auto key:{"elapsed_ms","first_token_ms"})
            if(data.contains(key)&&data.at(key).is_number_integer()&&data.at(key)>=0&&data.at(key)<=max_cursor)
                payload[key]=data.at(key);
        if(data.contains("usage"))payload["usage"]=usage(data.at("usage"));
    }
    if(kind.starts_with("budget.model_call."))copy_id("attempt_id");
    if(kind.starts_with("tool.")||kind.starts_with("operation.")){
        copy_id("operation_id");copy_id("activity_id");copy_id("name");copy_id("tool");
    }
    if(kind.starts_with("run."))payload["state"]=kind.substr(4);
    // Never pass through arbitrary reasons, HTTP headers or response text.
    const auto count=[&](const char* key,std::int64_t max=max_cursor){
        return data.contains(key)&&data.at(key).is_number_integer()&&data.at(key)>=0&&data.at(key)<=max;
    };
    // Observation time changes on replay. Only expose bounded journal
    // times for identified attempts when diagnostics were requested.
    if(diagnostics && (kind=="budget.model_call.started" || kind=="budget.model_call.finished") &&
       payload.contains("attempt_id") && count("at_ms",253402300799999LL) && data.at("at_ms")>0)
        payload["at_ms"]=data.at("at_ms");
    if(diagnostics && response_times && kind=="budget.model_call.finished" &&
       payload.contains("attempt_id") && count("elapsed_ms")){
        payload["elapsed_ms"]=data.at("elapsed_ms");
        if(count("first_token_ms") && data.at("first_token_ms")<=data.at("elapsed_ms"))
            payload["first_token_ms"]=data.at("first_token_ms");
    }
    const auto matches=[&](const char* key,std::initializer_list<std::string_view> options){
        if(!data.contains(key)||!data.at(key).is_string())return false;
        const auto& value=data.at(key).get_ref<const std::string&>();
        return std::ranges::find(options,value)!=options.end();
    };
    // Both the HTTP adapter and CLI project these records. Keep the same
    // bounded shape on replay. Never copy arbitrary tool output or arguments.
    if(tool_receipts&&(kind=="tool.completed"||kind=="tool.failed")&&
       data.contains("data")&&data.at("data").is_object()){
        const auto& receipt=data.at("data");
        Json summary=Json::object();
        const auto number=[&](const char* key,std::int64_t low,std::int64_t high){
            if(!receipt.contains(key))return;
            const auto& n=receipt.at(key);
            if(n.is_number_unsigned()){
                if(n.get<std::uint64_t>()<=static_cast<std::uint64_t>(high))summary[key]=n;
            }else if(n.is_number_integer()&&n>=low&&n<=high)summary[key]=n;
        };
        number("elapsed_ms",0,max_cursor);
        if(matches("name",{"run_command","run_validation"}))number("exit_code",-2147483648LL,4294967295LL);
        if(search_coverage && kind=="tool.completed" && matches("name",{"search_files"}) &&
           receipt.contains("truncated") && receipt.at("truncated").is_boolean()){
            number("matches",0,40);
            number("scanned_files",0,4096);
            if(summary.contains("matches") && summary.contains("scanned_files")){
                summary["truncated"]=receipt.at("truncated");
                number("skipped_entries",0,12000);
                number("ignored_entries",0,12000);
                const auto limits=receipt.find("limits");
                if(summary.at("truncated")==true && limits!=receipt.end() && limits->is_array() && limits->size()<=10){
                    Json safe=Json::array();
                    for(auto code:{"matches","output","time","bytes","files","entries","directories","listing","ignore_metadata","ignore_matching"})
                        if(std::find(limits->begin(),limits->end(),code)!=limits->end())safe.push_back(code);
                    if(!safe.empty())summary["limits"]=std::move(safe);
                }
            }else{
                summary.erase("matches");
                summary.erase("scanned_files");
            }
        }
        if(!summary.empty())payload["data"]=std::move(summary);
    }
    if(kind=="agent.model_call_limits"){
        copy_id("attempt_id");
        if(!payload.contains("attempt_id"))return {{"kind","progress"},{"payload",Json::object()}};
        const auto& id=payload.at("attempt_id").get_ref<const std::string&>();
        if(id.size()!=32 || id.find_first_not_of("0123456789abcdef")!=std::string::npos)
            return {{"kind","progress"},{"payload",Json::object()}};
        auto limits=public_call_limits(data);
        if(limits.empty())return {{"kind","progress"},{"payload",Json::object()}};
        payload.update(limits);
    }
    const bool read_retry=diagnostic&&kind=="agent.read_answer_retry";
    if(retry||skipped||read_retry){
        const auto key=skipped?"previous_operation_id":"rejected_attempt";
        copy_id(key);
        if(!payload.contains(key))return {{"kind","progress"},{"payload",Json::object()}};
        const auto& id=payload.at(key).get_ref<const std::string&>();
        if(id.size()!=32||id.find_first_not_of("0123456789abcdef")!=std::string::npos)
            return {{"kind","progress"},{"payload",Json::object()}};
    }
    if(read_retry){
        if(!matches("timeout_kind",{"idle","deadline"})||!data.contains("received_output")||
           data.at("received_output")!=false||!matches("phase",{"response_body"}))
            return {{"kind","progress"},{"payload",Json::object()}};
        payload["timeout_kind"]=data.at("timeout_kind");
    }
    if(retry){
        // The first retry format had exactly one field. A malformed newer
        // marker must never be silently downgraded to an older one.
        if(legacy_receipts && data.size()==1)return {{"kind",kind},{"payload",payload}};
        if(!matches("action_error",action_errors)||
           (data.contains("retry_format")&&(!matches("retry_format",{"json","stream"})||
             (data.at("retry_format")=="json" && !matches("action_error",{"empty","missing_plan"})))))
            return {{"kind","progress"},{"payload",Json::object()}};
        // Older journals did not record a wire format. Never infer one on replay.
        if(data.contains("retry_format"))payload["retry_format"]=data.at("retry_format");
        payload["action_error"]=data.at("action_error");
        if(rejected_times&&count("first_token_ms"))payload["first_token_ms"]=data.at("first_token_ms");
    }
    if(interrupted){
        if(!payload.contains("attempt_id")||!data.contains("was_started")||!data.at("was_started").is_boolean())
            return {{"kind","progress"},{"payload",Json::object()}};
        payload["was_started"]=data.at("was_started");
        if(matches("reason",{"server_restart"}))payload["reason"]=data.at("reason");
    }
    if(worker){
        for(const auto key:{"generation","attempt_id"}){
            copy_id(key);
            if(!payload.contains(key))return {{"kind","progress"},{"payload",Json::object()}};
            const auto& id=payload.at(key).get_ref<const std::string&>();
            if(id.size()!=32||id.find_first_not_of("0123456789abcdef")!=std::string::npos)
                return {{"kind","progress"},{"payload",Json::object()}};
        }
        if(kind=="worker.model.request_timeout"){
            if(matches("source",{"native_operation","deadline"}))payload["source"]=data.at("source");
            if(matches("phase",{"request_send","response_headers","response_body"}))payload["phase"]=data.at("phase");
        }
    }
    if(diagnostics&&kind=="run.cancelled"&&matches("reason",{"permission_denied"}))
        payload["reason"]="permission_denied";
    if(diagnostics&&kind=="run.failed"&&matches("reason",{
        "server_restart","provider_http_error","provider_timeout","provider_failure","provider_transport_error","provider_protocol_error",
        "provider_incomplete_action","model_protocol_error","execution_budget","deadline","agent_timeout",
        "execution_budget_exhausted","model_turn_limit","context_capacity_exceeded","context_unavailable",
        "xlang_source_changed","trusted_callable_effect_uncertain",
        "process_effect_uncertain","process_timeout_uncertain","workspace_effect_uncertain","file_effect_uncertain","permission_denied","permission_expired",
        "model_call_limit","mcp_effect_uncertain","mcp_transport_error","mcp_protocol_error","requested_source_unavailable","attachment_required",
        "repeated_command","repeated_read","repeated_edit_conflict","file_version_conflict","command_input_changed",
        "git_checkout_changed","repository_guidance_unavailable","repository_guidance_changed","skill_guidance_unavailable","skill_guidance_changed",
        "no_server_in_session","port_in_use","already_started_use_status","invalid_page_path","server_http_error",
        "server_not_ready","server_exited","server_stop_unconfirmed","browser_check_failed","server_request_failed",
        "browser_tab_unavailable","browser_binding_changed","browser_origin_changed","browser_challenge","browser_results_unavailable","browser_dispatch_blocked","browser_evidence_missing","read_evidence_missing","command_evidence_missing","desktop_status_unavailable",
        "server_invalid_command","server_browser_disabled","server_command_restricted","server_commands_disabled"})){
        payload["reason"]=data.at("reason");
        if(matches("reason",{"provider_protocol_error","model_protocol_error"})&&
           matches("protocol_error_code",{"chat_provider_error_event","chat_event_invalid","chat_stream_error",
               "chat_tool_truncated","chat_tool_invalid",
                "chat_action_unavailable",
                "chat_action_fields_invalid",
                "chat_action_field_ambiguous",
                "chat_action_arguments_invalid","chat_upstream_protocol_error","chat_rate_limit",
               "chat_quota_exhausted","chat_concurrency_limit","chat_authentication",
               "chat_model_unavailable","chat_context_limit"}))
            payload["protocol_error_code"]=data.at("protocol_error_code");
        if(action_failures && payload.at("reason")=="provider_incomplete_action" &&
           matches("action_error",action_errors)){
            payload["action_error"]=data.at("action_error");
            if(data.at("action_error")=="empty" && matches("content_state",{"empty","missing","null","whitespace"}))
                payload["content_state"]=data.at("content_state");
        }
        if(rejected_times && payload.at("reason")=="provider_incomplete_action" &&
           count("first_token_ms") && data.contains("rejected_attempt") && data.at("rejected_attempt").is_string()){
            const auto& rejected=data.at("rejected_attempt").get_ref<const std::string&>();
            if(rejected.size()==32&&rejected.find_first_not_of("0123456789abcdef")==std::string::npos){
                payload["rejected_attempt"]=rejected;
                payload["first_token_ms"]=data.at("first_token_ms");
            }
        }
        if(payload.at("reason")=="provider_timeout"){
            if(matches("phase",{"request_send","response_headers","response_body"}))payload["phase"]=data.at("phase");
            if(matches("response_format",{"json","stream"}))payload["response_format"]=data.at("response_format");
            if(matches("timeout_kind",{"idle","deadline","unknown"}))payload["timeout_kind"]=data.at("timeout_kind");
            for(const auto key:{"elapsed_ms","deadline_ms","idle_ms"})if(count(key))payload[key]=data.at(key);
            if(data.contains("received_output")&&data.at("received_output").is_boolean())payload["received_output"]=data.at("received_output");
            if(payload.value("received_output",false)&&count("elapsed_ms")&&count("first_token_ms")&&
               data.at("first_token_ms")<=data.at("elapsed_ms"))payload["first_token_ms"]=data.at("first_token_ms");
        }
    }
    if(kind=="worker.model.provider_error"||(payload.contains("reason")&&payload.at("reason")=="provider_http_error")){
        if(count("status",599)&&data.at("status")>=400){
            const int status=data.at("status").get<int>();
            payload["status"]=status;
            const auto key=worker?"code":"provider_error_code";
            if((status==429&&matches(key,{"insufficient_quota","rate_limit_exceeded","concurrency_limit_exceeded"}))||
               (status==503&&matches(key,{"model_unavailable","service_unavailable"}))||
               (status==501&&matches(key,{"unsupported_capability"}))||
               (status==400&&matches(key,{"context_length_exceeded"}))||
               (status==401&&matches(key,{"invalid_api_key"}))||
               (status==404&&matches(key,{"model_not_found"})))payload[key]=data.at(key);
            if((status==429||status==503)&&count("retry_at_ms",253402300799999LL))
                payload["retry_at_ms"]=data.at("retry_at_ms");
        }else if(worker)return {{"kind","progress"},{"payload",Json::object()}};
    }
    return {{"kind",std::move(kind)},{"payload",std::move(payload)}};
}

// The server already checked phase and received_output before stripping
// them. Only the CLI's event-page reader may accept the compact receipt.
inline Json project_page(const std::string& kind,const Json& data,bool diagnostics,bool tool_receipts,bool search_coverage=false){
    if(diagnostics && kind=="agent.read_answer_retry" && data.size()==2 &&
       data.contains("rejected_attempt") && data.at("rejected_attempt").is_string() && data.contains("timeout_kind")){
        const auto& id=data.at("rejected_attempt").get_ref<const std::string&>();
        const auto& timer=data.at("timeout_kind");
        if(id.size()==32 && id.find_first_not_of("0123456789abcdef")==std::string::npos &&
           (timer=="idle" || timer=="deadline"))
            return {{"kind",kind},{"payload",data}};
    }
    return project(kind,data,diagnostics,tool_receipts,true,true,diagnostics,diagnostics,diagnostics,diagnostics,diagnostics,search_coverage);
}
}

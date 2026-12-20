#pragma once
#include "application_outcomes.hpp"
#include <algorithm>
#include <cstdint>
#include <string_view>

namespace agentflow::application_usage {
using Json=nlohmann::json;
using Count=std::int64_t;
inline void require(bool valid){
    if(!valid)throw std::invalid_argument("Invalid session usage");
}
inline Count counter(const Json& value){
    require(value.is_number_integer()&&value>=0&&value<=watch_protocol::max_cursor);
    return value.get<Count>();
}
inline Count plus(Count a,Count b){
    require(b<=watch_protocol::max_cursor-a);
    return a+b;
}
struct Sum {
    Count value=0,reported=0;
    bool partial=false;
    void add(const Json& row,const char* field,bool incomplete=false){
        if(!row.contains(field)){partial=true;return;}
        value=plus(value,counter(row.at(field)));
        ++reported;
        partial|=incomplete;
    }
    Json json()const{
        return {{"value",reported?Json(value):Json(nullptr)},{"reported",reported},{"partial",partial}};
    }
};
// Sum only matched pairs so a cancelled call with no output cannot be
// counted as time spent generating a reply. Keep a measured zero distinct.
struct Timing {
    Count matched=0,before=0,after=0;
    Json longest=nullptr;
    void add(const Json& row,const std::string& run,Count ordinal){
        if(!row.contains("ttft"))return;
        const auto wait=counter(row.at("ttft"));
        if(row.contains("ms")){
            const auto elapsed=counter(row.at("ms"));
            if(wait>elapsed)return;
            ++matched;
            before=plus(before,wait);
            after=plus(after,elapsed-wait);
        }
        if(longest.is_null()||wait>longest.at("ttft_ms"))
            longest={{"run_id",run},{"request",ordinal},{"ttft_ms",wait}};
    }
    Json json()const{
        return {{"paired_requests",matched},{"to_first_token_ms",matched?Json(before):Json(nullptr)},
                {"after_first_token_ms",matched?Json(after):Json(nullptr)},{"longest_wait",longest}};
    }
};
struct Summary {
    Count requests=0,retries=0,paired=0,denominator=0,hits=0;
    Sum input,output,total,cache,ms,elapsed;
    void add(const Json& row){
        ++requests;
        if(row.at("kind")=="retry")++retries;
        const bool incomplete=row.value("input_partial",false);
        input.add(row,"input",incomplete);
        output.add(row,"output");
        total.add(row,"total",row.value("total_partial",false));
        ms.add(row,"ms");
        cache.add(row,"cache");
        if(!incomplete&&row.contains("input")&&row.contains("cache")){
            ++paired;
            denominator=plus(denominator,counter(row.at("input")));
            hits=plus(hits,counter(row.at("cache")));
        }
    }
    Json json()const{
        return {{"requests",requests},{"retries",retries},{"input",input.json()},{"output",output.json()},
            {"cache",cache.json()},{"total",total.json()},{"model_ms",ms.json()},{"elapsed_ms",elapsed.json()},
            {"cache_rate_requests",paired},{"cache_rate_percent",denominator?Json(100.0*hits/denominator):Json(nullptr)}};
    }
};
inline bool one_of(const Json& value,std::initializer_list<std::string_view> options){
    if(!value.is_string())return false;
    const auto& text=value.get_ref<const std::string&>();
    return std::find(options.begin(),options.end(),text)!=options.end();
}
// Never forward arbitrary server fields, text, provider payloads or tool output.
inline Json request_row(const Json& raw,bool include_limits,bool diagnostics,bool terminal_failure){
    require(one_of(raw.at("kind"),{"tool","reply","retry","attempt"}));
    require(one_of(raw.at("status"),{"retried","completed","running","continued","unconfirmed","interrupted","failed"}));
    Json row={{"kind",raw.at("kind")},{"status",raw.at("status")}};
    for(auto key:{"input","output","cache","cache_write","uncached","total","ms","ttft"})
        if(raw.contains(key))row[key]=counter(raw.at(key));
    for(auto key:{"model","requested_model"})if(raw.contains(key)){
        const auto& name=raw.at(key).get_ref<const std::string&>();
        if(!name.empty()&&name.size()<=256&&!name.starts_with("sk-")&&
           name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:/-")==name.npos)
            row[key]=name;
    }
    const auto label=[&](const char* key,std::initializer_list<std::string_view> values){
        if(raw.contains(key)&&one_of(raw.at(key),values))row[key]=raw.at(key);
    };
    label("retry_reason",{"read_answer_timeout","context_limit","browser_evidence","command_evidence","incomplete_action"});
    label("action_error",watch_protocol::action_errors);
    label("retry_format",{"stream","json"});
    label("failure",{"provider_timeout","provider_transport_error","provider_protocol_error","provider_http_error","provider_incomplete_action"});
    if(row.value("action_error","")=="empty" &&
       ((row.at("status")=="retried" && row.at("kind")=="retry" && row.value("retry_reason","")=="incomplete_action") ||
        (row.at("status")=="failed" && row.value("failure","")=="provider_incomplete_action"))){
        label("response_format",{"json","stream"});
        if(diagnostics && row.contains("response_format"))
            label("content_state",{"empty","missing","null","whitespace"});
    }
    if(row.value("failure","")=="provider_timeout" && one_of(row.at("status"),{"continued","failed","retried"})){
        label("timeout_kind",{"deadline","idle","unknown"});
        label("phase",{"request_send","response_headers","response_body"});
        label("response_format",{"json","stream"});
        for(auto key:{"deadline_ms","idle_ms"})if(raw.contains(key))row[key]=counter(raw.at(key));
        if(raw.contains("received_output")&&raw.at("received_output").is_boolean())
            row["received_output"]=raw.at("received_output");
    }
    if(terminal_failure && row.at("status")=="failed" && row.value("failure","")=="provider_protocol_error" &&
       raw.contains("protocol_error_code")){
        const Json event={{"reason","provider_protocol_error"},{"protocol_error_code",raw.at("protocol_error_code")}};
        const auto safe=watch_protocol::project("run.failed",event,true).at("payload");
        if(safe.contains("protocol_error_code"))row["protocol_error_code"]=safe.at("protocol_error_code");
    }
    if(terminal_failure && row.at("status")=="failed" && row.value("failure","")=="provider_http_error" &&
       raw.contains("http_status")){
        // Share the watch allowlist and status/code pairing even for a remote backend.
        Json event={{"reason","provider_http_error"},{"status",raw.at("http_status")}};
        for(auto key:{"provider_error_code","retry_at_ms"})if(raw.contains(key))event[key]=raw.at(key);
        const auto safe=watch_protocol::project("run.failed",event,true).at("payload");
        if(safe.contains("status"))row["http_status"]=safe.at("status");
        for(auto key:{"provider_error_code","retry_at_ms"})if(safe.contains(key))row[key]=safe.at(key);
    }
    if(include_limits&&raw.contains("limits")){
        auto limits=watch_protocol::public_call_limits(raw.at("limits"));
        if(!limits.empty())row["limits"]=std::move(limits);
    }
    if(raw.value("input_partial",false))row["input_partial"]=true;
    if(row.contains("input")&&row.contains("cache")&&row.at("cache")>row.at("input"))row.erase("cache");
    // Inclusive input already accounts for cache reads and writes.
    if(!row.contains("total")&&row.contains("input")&&row.contains("output")){
        row["total"]=plus(counter(row.at("input")),counter(row.at("output")));
        if(row.contains("input_partial"))row["total_partial"]=true;
    }
    return row;
}
inline Json project(const Json& source,const std::string& session,const std::string& workspace,bool include_limits=false,bool timing=false,bool diagnostics=false){
    require(source.at("session_id")==session&&source.at("turns").is_array());
    std::set<std::string> seen;
    Summary all;
    Timing all_time;
    Count failed=0,cancelled=0;
    Json turns=Json::array();
    for(const auto& t:source.at("turns")){
        const auto& id=t.at("run_id").get_ref<const std::string&>();
        require(watch_protocol::identity(id)&&seen.insert(id).second&&t.at("session_id")==session);
        require(one_of(t.at("state"),{"queued","running","paused","completed","failed","cancelled"})&&t.at("requests").is_array());
        if(t.at("state")=="failed")++failed;
        if(t.at("state")=="cancelled")++cancelled;
        Summary turn;
        Timing turn_time;
        all.elapsed.add(t,"elapsed_ms");
        turn.elapsed.add(t,"elapsed_ms");
        Json rows=Json::array();
        const auto& calls=t.at("requests");
        for(const auto& call:calls){
            const bool terminal_failure=diagnostics && t.at("state")=="failed" && rows.size()+1==calls.size() &&
                t.contains("failure_reason") && call.contains("failure") && t.at("failure_reason")==call.at("failure");
            auto row=request_row(call,include_limits,diagnostics,terminal_failure);
            turn.add(row);
            all.add(row);
            if(timing){
                turn_time.add(row,id,turn.requests);
                all_time.add(row,id,turn.requests);
            }
            rows.push_back(std::move(row));
        }
        turns.push_back({{"run_id",id},{"state",t.at("state")},{"summary",turn.json()},{"requests",std::move(rows)}});
        if(timing)turns.back()["summary"]["timing"]=turn_time.json();
        if(diagnostics && t.at("state")=="cancelled" && t.contains("cancellation_reason") &&
            t.at("cancellation_reason")=="permission_denied")
            turns.back()["cancellation_reason"]="permission_denied";
        if(t.at("state")=="failed" && t.contains("failure_reason")){
            const auto safe=watch_protocol::project("run.failed",Json{{"reason",t.at("failure_reason")}},true).at("payload");
            if(safe.contains("reason"))turns.back()["failure_reason"]=safe.at("reason");
        }
    }
    auto summary=all.json();
    if(timing)summary["timing"]=all_time.json();
    summary["turns"]=turns.size();
    summary["failed"]=failed;
    summary["cancelled"]=cancelled;
    return {{"schema_version",1},{"type","session_usage"},{"workspace_id",workspace},{"session_id",session},
            {"summary",std::move(summary)},{"turns",std::move(turns)}};
}
inline int read(ConsoleTransport& client,const httplib::Headers& headers,const std::string& session,bool human=false,bool include_limits=false,bool timing=false,bool diagnostics=false){
    try{
        const auto response=client.Get("/v1/sessions/"+session+"/usage",headers);
        if(!response)throw std::runtime_error("Disconnected");
        if(response->status==401||response->status==403)throw ConsoleScopeDenied("Denied");
        if(response->status==404){std::cerr<<"Session usage not found\n";return 1;}
        require(response->status==200&&response->body.size()<=64*1024*1024);
        const auto report=project(application_outcomes::parse(response->body),session,client.workspace_id(),include_limits,timing,diagnostics);
        if(!human)std::cout<<report.dump(-1,' ',true)<<'\n';
        else{
            const auto& totals=report.at("summary");
            const auto display=[&](const char* key){
                const auto& sum=totals.at(key);
                if(sum.at("value").is_null())return std::string("unknown");
                return (sum.at("partial")==true?">=":"")+sum.at("value").dump();
            };
            std::cout<<"Turns "<<totals.at("turns")<<"  Requests "<<totals.at("requests")
                     <<"  Retries "<<totals.at("retries")<<"  Failed "<<totals.at("failed")
                     <<"  Cancelled "<<totals.at("cancelled")<<"\nInput "<<display("input")
                     <<"  Output "<<display("output")<<"  Cached "<<display("cache")<<"  Total "<<display("total")
                     <<"\nModel ms "<<display("model_ms")<<"  Elapsed ms "<<display("elapsed_ms")<<'\n';
        }
        std::cout.flush();
        return std::cout?0:5;
    }catch(const ConsoleScopeDenied&){std::cerr<<"Usage access denied\n";return 3;}
    catch(const std::exception&){std::cerr<<"Session usage unavailable\n";return 5;}
}
} // namespace agentflow::application_usage

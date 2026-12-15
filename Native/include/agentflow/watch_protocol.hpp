#pragma once
#include "agentflow/public_usage.hpp"
#include <algorithm>
#include <cstdint>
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
// Project at the backend and again at the application boundary. Adding a new
// internal event must never implicitly publish its payload to subprocesses.
inline Json project(std::string kind,const Json& data){
    static constexpr std::string_view allowed[]={
        "run.queued","run.running","run.paused","run.completed","run.cancelled","run.failed",
        "budget.model_call.started","budget.model_call.finished","model.text","model.refusal","model.usage",
        "conversation.assistant","tool.started","tool.completed","tool.failed",
        "operation.awaiting_approval","operation.approved","operation.ready","operation.expired","operation.denied","operation.executing",
        "operation.succeeded","operation.failed","operation.cancelled","operation.uncertain"
    };
    Json payload=Json::object();
    if(std::ranges::find(allowed,kind)==std::end(allowed))kind="progress";
    if(!data.is_object() && kind!="progress")throw std::runtime_error("Invalid event payload");
    const auto copy_id=[&](const char* key){
        if(data.contains(key)&&data.at(key).is_string()&&identity(data.at(key).get_ref<const std::string&>()))
            payload[key]=data.at(key);
    };
    if(kind=="model.usage")payload=connection_values::public_usage(data);
    if(kind=="model.text"||kind=="model.refusal"){
        if(data.value("pending",false))payload["pending"]=true;
        else if(data.contains("text")&&data.at("text").is_string())payload["text"]=data.at("text");
    }
    if(kind=="conversation.assistant"){
        if(data.contains("content")&&data.at("content").is_string())payload["content"]=data.at("content");
        for(auto key:{"elapsed_ms","first_token_ms"})
            if(data.contains(key)&&data.at(key).is_number_integer()&&data.at(key)>=0&&data.at(key)<=max_cursor)
                payload[key]=data.at(key);
        if(data.contains("usage"))payload["usage"]=connection_values::public_usage(data.at("usage"));
    }
    if(kind.starts_with("budget.model_call."))copy_id("attempt_id");
    if(kind.starts_with("tool.")||kind.starts_with("operation.")){
        copy_id("operation_id");copy_id("activity_id");copy_id("name");copy_id("tool");
    }
    if(kind.starts_with("run."))payload["state"]=kind.substr(4);
    return {{"kind",std::move(kind)},{"payload",std::move(payload)}};
}
}

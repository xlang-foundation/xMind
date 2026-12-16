#pragma once
#include "nlohmann/json.hpp"
namespace agentflow::connection_values {
inline nlohmann::json public_usage(const nlohmann::json& value){
    nlohmann::json result=nlohmann::json::object();if(!value.is_object())return result;
    for(const auto* field:{"input_tokens","output_tokens","total_tokens","prompt_tokens","completion_tokens","cached_tokens","reasoning_tokens","cache_read_input_tokens","cache_creation_input_tokens","promptTokenCount","candidatesTokenCount","totalTokenCount","thoughtsTokenCount","cachedContentTokenCount"})if(value.contains(field)&&value[field].is_number_integer()&&value[field]>=0&&value[field]<=9007199254740991)result[field]=value[field];
    for(const auto* field:{"input_tokens_details","output_tokens_details","prompt_tokens_details","completion_tokens_details"})if(value.contains(field)&&value[field].is_object()){
        auto details=nlohmann::json::object();for(const auto* key:{"cached_tokens","reasoning_tokens","audio_tokens","accepted_prediction_tokens","rejected_prediction_tokens"})if(value[field].contains(key)&&value[field][key].is_number_integer()&&value[field][key]>=0&&value[field][key]<=9007199254740991)details[key]=value[field][key];if(!details.empty())result[field]=std::move(details);
    }
    // Project a hit-only report onto the existing public counter.
    if(!result.contains("cached_tokens") && !result.contains(nlohmann::json::json_pointer("/prompt_tokens_details/cached_tokens")) &&
       !result.contains(nlohmann::json::json_pointer("/input_tokens_details/cached_tokens")) && value.contains("prompt_cache_hit_tokens")){
        const auto& hit=value.at("prompt_cache_hit_tokens");
        if(hit.is_number_integer() && hit>=0 && hit<=9007199254740991)result["cached_tokens"]=hit;
    }
    return result;
}
}

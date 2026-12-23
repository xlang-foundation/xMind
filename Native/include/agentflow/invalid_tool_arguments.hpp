#pragma once
#include "agentflow/model_provider.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>

namespace agentflow {
inline nlohmann::json invalid_tool_arguments(const ModelToolCall& call,const std::vector<ModelToolDefinition>& tools){
    using Json=nlohmann::json;
    Json error={{"code","invalid_arguments"},{"message","Arguments do not match the tool contract"}};
    // Only report names already present in the admitted public schema. Never
    // expose exception text, argument values, or infer missing arguments.
    try{
        const auto found=std::find_if(tools.begin(),tools.end(),[&](const auto& tool){return tool.name==call.name;});
        if(found==tools.end())return Json{{"error",error}};
        const auto schema=Json::parse(found->input_schema_json),arguments=Json::parse(call.arguments_json);
        if(!arguments.is_object()||!schema.contains("required")||!schema.at("required").is_array())return Json{{"error",error}};
        auto missing=Json::array();
        for(const auto& field:schema.at("required"))if(field.is_string()&&!arguments.contains(field.get<std::string>()))missing.push_back(field);
        if(!missing.empty()){
            error["missing_required"]=missing;
            error["message"]="Arguments do not match the tool contract. Supply the missing required fields listed in missing_required using the original tool schema.";
        }
    }catch(const Json::exception&){}
    return Json{{"error",error}};
}
}

#pragma once
#include "nlohmann/json.hpp"
#include <string_view>
namespace agentflow::desktop {
using Json=nlohmann::json;

// Separate wire contract for the coding backend. No keyboard input, document
// contents or reusable selection tickets are available in this mode.
inline Json agent_schema(bool bound){
    Json properties={{"action",{{"type","string"},{"enum",Json::array({"status"})}}}};
    if(bound){
        properties["action"]["enum"].push_back("inspect");
        properties["document"]={{"type","string"},{"minLength",5},{"maxLength",120}};
    }
    return {{"type","object"},{"properties",properties},{"required",Json::array({"action"})},{"additionalProperties",false}};
}
inline bool agent_arguments(const Json& args,std::string_view document){
    if(!args.is_object()||!args.contains("action"))return false;
    if(args["action"]=="status")return args.size()==1;
    return !document.empty()&&args["action"]=="inspect"&&args.size()==2&&
        args.contains("document")&&args["document"]==std::string(document);
}
inline bool agent_result(const Json& args,const Json& value,std::string_view document){
    if(!agent_arguments(args,document)||!value.is_object())return false;
    if(args["action"]=="status")
        return value.size()==3&&value.contains("accessibility")&&value["accessibility"].is_boolean()&&
            value.contains("bound")&&value["bound"]==!document.empty()&&
            value.contains("input_enabled")&&value["input_enabled"]==false;
    if(value.size()==2&&value.contains("available")&&value["available"]==false&&value.contains("reason"))
        return value["reason"]=="accessibility_denied"||value["reason"]=="target_unavailable";
    return value.size()==3&&value.contains("application")&&value["application"]=="TextEdit"&&
        value.contains("document")&&value["document"]==std::string(document)&&
        value.contains("empty")&&value["empty"].is_boolean();
}
} // namespace agentflow::desktop

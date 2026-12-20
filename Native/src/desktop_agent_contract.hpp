#pragma once
#include "nlohmann/json.hpp"
#include <string>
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
inline bool valid_status(const Json& value){
    return value.is_object()&&value.size()==3&&value.contains("accessibility")&&
        value["accessibility"].is_boolean()&&value.contains("bound")&&value["bound"].is_boolean()&&
        value.contains("input_enabled")&&value["input_enabled"]==false;
}
inline bool agent_result(const Json& args,const Json& value,std::string_view document){
    if(!agent_arguments(args,document)||!value.is_object())return false;
    if(args["action"]=="status")
        return valid_status(value)&&value["bound"]==!document.empty();
    if(value.size()==2&&value.contains("available")&&value["available"]==false&&value.contains("reason"))
        return value["reason"]=="accessibility_denied"||value["reason"]=="target_unavailable"||
               value["reason"]=="session_unavailable";
#ifdef __linux__
    constexpr auto application="Mousepad";
#else
    constexpr auto application="TextEdit";
#endif
    return value.size()==3&&value.contains("application")&&value["application"]==application&&
        value.contains("document")&&value["document"]==std::string(document)&&
        value.contains("empty")&&value["empty"].is_boolean();
}
// Render only the validated, read-only peer receipt. Do not echo peer text.
inline std::string status_summary(const Json& value){
    if(!valid_status(value))return {};
#ifdef __linux__
    std::string text=value["accessibility"]==true?"Linux AT-SPI is available. ":"Linux AT-SPI is unavailable. ";
#else
    std::string text=value["accessibility"]==true?"macOS Accessibility is granted. ":"macOS Accessibility is not granted. ";
#endif
    text+=value["bound"]==true?"A document is selected. ":"No document is selected. ";
    return text+"Typing is disabled for this read-only connection.";
}
} // namespace agentflow::desktop

#pragma once
#include "nlohmann/json.hpp"
#include <algorithm>
#include <string>
namespace agentflow {
// Evidence belongs to one execution. Never infer it from conversation text,
// a prior turn, a model assertion, a command log or HTTP readiness alone.
struct BrowserEvidence {
    bool requested=false,checked=false,passed=false,form=false,clicked=false,matched=false;
    explicit BrowserEvidence(std::string prompt){
        std::transform(prompt.begin(),prompt.end(),prompt.begin(),[](unsigned char c){
            return c>='A'&&c<='Z' ? static_cast<char>(c+32) : static_cast<char>(c);
        });
        for(const auto* negative:{"do not ","don't ","never ","without ","how to ","how do ","explain "})
            if(prompt.find(negative)!=std::string::npos)return;
        for(const auto* term:{"use browser_check","choose browser_check","run browser_check",
            "test in the browser","test in a browser","verify in the browser","verify in a browser",
            "test that page in","test the page in","check in edge","verify in edge","test in edge"})
            if(prompt.find(term)!=std::string::npos)requested=true;
        if(prompt.starts_with("browser_check "))requested=true;
    }
    void record(const nlohmann::json& result){
        // A later error or malformed receipt invalidates a previous pass.
        checked=passed=form=clicked=matched=false;
        if(result.contains("error")){checked=true;return;}
        if(!result.contains("passed") || !result.at("passed").is_boolean())return;
        checked=true;
        for(const auto key:{"typed","clicked","matched"})
            if(result.contains(key)&&!result.at(key).is_boolean())return;
        passed=result.at("passed").get<bool>();
        form=result.value("typed",false);
        clicked=result.value("clicked",false);
        matched=result.value("matched",false);
    }
    std::string failure_reason()const{
        if(!checked)return "browser_evidence_missing";
        return passed?"":"browser_check_failed";
    }
};

// The isolated peer reports what it performed. Do not accept a successful
// navigation as proof of a requested interaction or assertion.
inline bool verified_browser_check(const nlohmann::json& args,const nlohmann::json& result){
    if(!result.contains("passed") || result.at("passed")!=true || result.contains("error") ||
       !result.contains("status") || !result.at("status").is_number_integer() ||
       result.at("status")<200 || result.at("status")>=300 ||
       !result.contains("errors") || !result.at("errors").is_number_integer() || result.at("errors")!=0)return false;
    const auto confirmed=[&](const char* input,const char* receipt){
        return result.contains(receipt)&&result.at(receipt)==args.contains(input);
    };
    return confirmed("type","typed")&&confirmed("click","clicked")&&confirmed("expect","matched");
}
inline nlohmann::json browser_check_result(const nlohmann::json& args,const nlohmann::json& reply){
    using Json=nlohmann::json;
    const Json invalid={{"passed",false},{"reason","invalid_browser_receipt"}};
    if(reply.contains("error") || !reply.contains("result"))return invalid;
    const auto& envelope=reply.at("result");
    if((envelope.contains("isError") && envelope.at("isError")!=false) || !envelope.contains("content"))return invalid;
    const auto& content=envelope.at("content");
    if(!content.is_array() || content.size()!=1)return invalid;
    const auto& item=content.front();
    if(!item.contains("type") || item.at("type")!="text" || !item.contains("text") || !item.at("text").is_string())return invalid;
    auto result=Json::parse(item.at("text").get_ref<const std::string&>(),nullptr,false);
    if(!result.contains("passed") || !result.at("passed").is_boolean() ||
       (result.at("passed")==true && !verified_browser_check(args,result)))return invalid;
    return result;
}
inline void normalize_browser_options(nlohmann::json& args){
    // Some providers serialize unused optional string parameters as null.
    for(const auto* name:{"click","placeholder","type","expect"})
        if(args.contains(name) && args.at(name).is_null())args.erase(name);
    if(args.contains("placeholder")!=args.contains("type"))
        throw std::invalid_argument("Browser input requires placeholder and type together");
}
inline nlohmann::json browser_check_schema(){
    return nlohmann::json::parse(R"({
      "type":"object","additionalProperties":false,"required":["url"],
      "properties":{
        "url":{"type":"string","maxLength":1100},
        "placeholder":{"type":"string","minLength":1,"maxLength":120},
        "type":{"type":"string","minLength":1,"maxLength":200},
        "click":{"type":"string","minLength":1,"maxLength":120},
        "expect":{"type":"string","minLength":1,"maxLength":200}
      }
    })");
}
}

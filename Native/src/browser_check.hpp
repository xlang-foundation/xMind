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
        if(!result.contains("passed") || !result.at("passed").is_boolean())return;
        checked=true;
        passed=result.at("passed").get<bool>();
        form=result.value("typed",false);
        clicked=result.value("clicked",false);
        matched=result.value("matched",false);
    }
    std::string report()const{
        if(!checked)return "No browser result was recorded for this request. The page remains unverified.";
        if(!passed)return "The browser check failed. Review the recorded browser result.";
        std::string text="Edge opened the page.";
        if(form)text+=" It filled the field and pressed Enter.";
        if(clicked)text+=" It clicked the requested text.";
        if(matched)text+=" The expected text was visible.";
        return text;
    }
};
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

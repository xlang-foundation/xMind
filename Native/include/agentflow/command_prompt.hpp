#pragma once
#include <string_view>
#include "nlohmann/json.hpp"

namespace agentflow {
// Classify literal invocations only. A test-like name does not establish coverage.
inline bool shell_test_script(const nlohmann::json& args){
    if(!args.contains("executable") || !args.contains("arguments"))return false;
    const auto& exe=args["executable"];
    if(exe!="bash" && exe!="sh" && exe!="/bin/bash" && exe!="/bin/sh")return false;
    const auto& argv=args["arguments"];
    if(!argv.is_array() || argv.size()!=1 || !argv.front().is_string())return false;
    std::string_view path=argv.front().get_ref<const std::string&>();
    if(path.starts_with('-') || !path.ends_with(".sh"))return false;
    const auto name=path.substr(path.rfind('/')+1);
    return name=="test.sh" || name=="tests.sh" || name.starts_with("test_") ||
        name.starts_with("test-") || name.ends_with("_test.sh") || name.ends_with(".test.sh");
}

// Use the same opening instruction for provider formatting and execution
// evidence. Return a view so paths and arguments retain their original case.
inline std::string_view command_instruction(std::string_view task) {
    constexpr std::string_view space=" \t\r\n";
    constexpr std::string_view prefix="previous conversation is background only. current request:\n";
    auto equals=[](std::string_view word,std::string_view lower){
        if(word.size()!=lower.size())return false;
        for(std::size_t i=0;i<word.size();++i){
            auto ch=word[i];
            if(ch>='A'&&ch<='Z')ch+='a'-'A';
            if(ch!=lower[i])return false;
        }
        return true;
    };
    if(equals(task.substr(0,prefix.size()),prefix))task.remove_prefix(prefix.size());
    for(;;){
        const auto first=task.find_first_not_of(space);
        if(first==task.npos)return {};
        task.remove_prefix(first);
        const auto split=task.find_first_of(space);
        if(split==task.npos)return task;
        auto word=task.substr(0,split);
        if(word.ends_with(','))word.remove_suffix(1);
        if(!equals(word,"now")&&!equals(word,"then")&&!equals(word,"next")&&!equals(word,"please"))return task;
        task.remove_prefix(split);
    }
}
}

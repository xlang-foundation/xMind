#pragma once
#include <string_view>

namespace agentflow {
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

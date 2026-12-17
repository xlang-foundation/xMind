#pragma once
#include <string_view>

namespace agentflow {
// Recognize local intent even when the backend has commands disabled. A
// disabled or malformed command must never fall through to model execution.
inline bool local_server_prompt(std::string_view text) {
    const auto first=text.find_first_not_of(" \t\r\n");
    if(first==text.npos)return false;
    text.remove_prefix(first);
    constexpr std::string_view verb="/server";
    if(text.size()<verb.size())return false;
    for(std::size_t i=0;i<verb.size();++i){
        const auto c=text[i];
        if((c>='A'&&c<='Z'?c-'A'+'a':c)!=verb[i])return false;
    }
    return text.size()==verb.size() || std::string_view(" \t\r\n").find(text[verb.size()])!=text.npos;
}
} // namespace agentflow

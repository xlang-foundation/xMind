#pragma once
#include <optional>
#include <string_view>

namespace agentflow::cantorserve {
// Decode only the complete, single replacement grammar. Leave bytes inside
// each section unchanged so normal exact-match and approval checks still apply.
struct LiteralEdit {std::string_view path,before,after;};
inline std::optional<LiteralEdit> literal_edit(std::string_view text) {
    using namespace std::literals;
    if(text.size()>65536||!text.starts_with("EDIT ")||
       text.find_first_of("\r\0"sv)!=text.npos)return {};
    text.remove_prefix(5);
    const auto boundary=text.find('\n');
    if(boundary==text.npos||boundary==0||boundary>4096)return {};
    const auto path=text.substr(0,boundary);
    if(path.starts_with(' ')||path.ends_with(' ')||path.find('\t')!=path.npos)return {};
    text.remove_prefix(boundary+1);
    if(!text.starts_with("OLD\n"))return {};
    text.remove_prefix(4);
    if(text.ends_with('\n'))text.remove_suffix(1);
    if(!text.ends_with("\nEND_EDIT"))return {};
    text.remove_suffix(9);
    const auto split=text.find("\nNEW\n");
    if(split==text.npos||split==0)return {};
    const auto before=text.substr(0,split),after=text.substr(split+5);
    if(before==after||before.find_first_not_of(" \t\n")==before.npos)return {};
    for(auto part:{before,after}){
        while(!part.empty()){
            const auto end=part.find('\n');
            const auto line=part.substr(0,end);
            if(line=="OLD"||line=="NEW"||line=="END_EDIT"||line.starts_with("EDIT ")||
               line.starts_with("ACTION ")||line.starts_with("CREATE ")||line.starts_with("RUN "))return {};
            if(end==part.npos)break;
            part.remove_prefix(end+1);
        }
    }
    return LiteralEdit{path,before,after};
}
}

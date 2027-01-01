#pragma once
#include <string_view>

namespace agentflow::watch_protocol {
inline constexpr std::string_view diagnostic_headers[]={
    "X-XMind-Watch-Diagnostics","X-XMind-Watch-Edit-Skips",
    "X-XMind-Watch-Provider-Traffic","X-XMind-Watch-Work-Plans",
    "X-XMind-Watch-Response-Times","X-XMind-Watch-Rejected-Times",
    "X-XMind-Watch-Action-Failures","X-XMind-Watch-Legacy-Receipts"
};
inline constexpr std::string_view search_header="X-XMind-Watch-Search-Coverage";
inline constexpr std::string_view receipt_header="X-XMind-Watch-Tool-Receipts";
inline constexpr bool projection_header(std::string_view name){
    if(name==search_header || name==receipt_header)return true;
    for(const auto key:diagnostic_headers)if(name==key)return true;
    return false;
}
inline constexpr bool permitted_projection(std::string_view method,std::string_view path,
                                           std::string_view name,std::string_view value){
    if(method!="GET" || value!="1" || !projection_header(name))return false;
    if(path.starts_with("/v1/console-workspaces/")){
        path.remove_prefix(std::string_view("/v1/console-workspaces/").size());
        auto end=path.find('/');
        if(!end || end==path.npos)return false;
        path.remove_prefix(end);
    }
    constexpr std::string_view prefix="/v1/runs/",suffix="/event-page";
    if(!path.starts_with(prefix) || !path.ends_with(suffix) || path.size()<=prefix.size()+suffix.size())return false;
    return path.substr(prefix.size(),path.size()-prefix.size()-suffix.size()).find('/')==path.npos;
}
}

#pragma once
#include <initializer_list>
#include <string_view>

namespace agentflow {
// The native view and the server's View credential must admit the same
// DELETE paths. The binding owner and workspace are verified by the handler.
inline bool allowed_view_delete_route(std::string_view path) {
    constexpr std::string_view binding="/v1/connection-bindings/";
    constexpr std::string_view sessions="/sessions/";
    const bool bound=path.starts_with(binding);
    if(bound){
        path.remove_prefix(binding.size());
        if(path.size()<32||path.substr(0,32).find_first_not_of("0123456789abcdef")!=std::string_view::npos)
            return false;
        path.remove_prefix(32);
        if(path.empty())return true;
    }else{
        if(!path.starts_with("/v1/"))return false;
        path.remove_prefix(3);
    }
    if(!path.starts_with(sessions))return false;
    path.remove_prefix(sessions.size());
    const auto valid=[](std::string_view id){
        return !id.empty()&&id.size()<=128&&
            id.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")==std::string_view::npos;
    };
    const auto split=path.find('/');
    if(!valid(path.substr(0,split)))return false;
    if(split==std::string_view::npos)return !bound&&path!="active"&&path!="import";
    path.remove_prefix(split);
    for(const std::string_view kind:{"/inbox/","/permission-grants/"})
        if(path.starts_with(kind))return valid(path.substr(kind.size()));
    return false;
}
}

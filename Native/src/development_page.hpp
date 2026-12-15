#pragma once
#include <string>
#include <string_view>
namespace agentflow {
inline bool valid_page_path(std::string_view path){
    if(path.empty() || path.size()>1024 || path.front()!='/' || path.starts_with("//") ||
       path.find_first_not_of("/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._~-")!=std::string_view::npos)
        return false;
    return !path.ends_with("/.") && !path.ends_with("/..") &&
           path.find("/./")==std::string_view::npos && path.find("/../")==std::string_view::npos;
}
inline std::string development_url(int port,const std::string& path){
    if(port<1024 || port>65535 || !valid_page_path(path))return {};
    return "http://127.0.0.1:"+std::to_string(port)+path;
}
}

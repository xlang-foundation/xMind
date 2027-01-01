#include "native_request_channel.hpp"
#include <filesystem>

namespace agentflow {
std::string workspace_command(const LocalProfileConnection& connection,const std::string& method,const std::string& folder){
    const auto require=[](bool ok,const char* message){if(!ok)throw std::runtime_error(message);};
    require(method=="Info"||method=="InfoFor"||method=="List"||method=="AddFolder"||method=="Resolve","Invalid workspace operation");
    const auto session=NativeRequestSession::acquire(connection);
    std::lock_guard lock(session->mutex);
    const auto check=[&]{
        require(session->probe()==session->generation,"Server changed during workspace request. Check current membership before retrying.");
    };
    check();
    const auto bytes=connection.auth.view();
    const std::string token(reinterpret_cast<const char*>(bytes.data()),bytes.size());
    auto api=session->call(session->root["Workspaces"],{X::Value(session->runtime,token)});
    require(session->call(api["ApiVersion"]).ToInt64()==1,"Incompatible workspace API");
    std::vector<X::Value> arguments;
    if(method=="AddFolder"||method=="Resolve"||method=="InfoFor"){
        const auto path=std::filesystem::absolute(std::filesystem::u8path(folder)).u8string();
        arguments.emplace_back(session->runtime,std::string(path.begin(),path.end()));
    }
    check();
    const auto value=session->call(api[method.c_str()],arguments);
    const auto result=sdk_values::from_value(value);
    check();
    if(result.is_object()&&result.contains("error"))
        throw std::invalid_argument(result.at("error").get<std::string>());
    require(result.is_object()&&result.contains(method=="List"||method=="Resolve"?"workspaces":"workspace_id"),
            "Invalid workspace service response");
    return result.dump();
}
}

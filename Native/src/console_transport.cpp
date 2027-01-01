#include "agentflow/console_transport.hpp"
#include "native_request_channel.hpp"
#include "watch_headers.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <stdexcept>
#include <set>
#include <vector>
#if !defined(_WIN32)
#include <filesystem>
#include <sys/stat.h>
#endif
namespace agentflow {
#if !defined(_WIN32)
static std::string directory_identity(const std::string& root){
    struct stat directory{};
    if(::lstat(root.c_str(),&directory)!=0||!S_ISDIR(directory.st_mode))
        throw std::invalid_argument("Expected an existing workspace directory");
    return "posix-local-file-v1:"+std::to_string(directory.st_dev)+":"+std::to_string(directory.st_ino);
}
#endif
ConsoleTransport::ConsoleTransport(int port,const std::string& workspace,
    std::shared_ptr<const LocalProfileConnection> owner)
    :port_(port),owner_(std::move(owner)),client_("127.0.0.1",port){
    if(owner_&&(owner_->ipc_endpoint.empty()||owner_->workspace!=workspace||owner_->port!=port||
                !owner_->process_id||owner_->auth.view().empty()))
        throw ConsoleScopeDenied("Managed console requires a matching xlang3 IPC owner");
    if(!workspace.empty()){
#if defined(_WIN32)
        workspace_=std::make_unique<WorkspaceTools>(workspace);
        workspace_id_=workspace_->identity();root_=workspace_->root_path();
#else
        root_=std::filesystem::canonical(workspace).string();
        workspace_id_=directory_identity(root_);
#endif
    }
}
ConsoleTransport ConsoleTransport::sibling()const{
    return ConsoleTransport(port_,owner_?owner_->workspace:root_,owner_);
}
httplib::Result ConsoleTransport::request(const std::string& method,const std::string& target,
    const httplib::Headers& headers,const std::string& body,const std::string& type){
    if(owner_){
        NativeRequestChannel channel(*owner_,timeout_);
        auto response=method=="GET"?channel.Get(target,headers):
                      method=="POST"?channel.Post(target,headers,body,type):
                      channel.Delete(target,headers,body,"application/json");
        auto result=std::make_unique<httplib::Response>();
        result->status=response->status;
        result->headers=std::move(response->headers);
        result->body=std::move(response->body);
        return httplib::Result(std::move(result),httplib::Error::Success);
    }
    // HTTP is reserved for an explicitly selected external backend.
    if(method=="GET")return client_.Get(target,headers);
    if(method=="POST")return client_.Post(target,headers,body,type);
    return client_.Delete(target,headers);
}
void ConsoleTransport::verify(const httplib::Headers& headers){
    if(workspace_id_.empty())return;
#if defined(_WIN32)
    if(workspace_->identity()!=workspace_id_||workspace_->root_path()!=root_)
        throw std::runtime_error("Selected console workspace changed; reconnect explicitly");
#else
    if(directory_identity(root_)!=workspace_id_)
        throw std::runtime_error("Selected console workspace changed; reconnect explicitly");
#endif
    httplib::Headers scope_headers;
    for(const auto& [key,value]:headers)
        if(!watch_protocol::projection_header(key))scope_headers.emplace(key,value);
    const auto response=request("GET",prefix_+"/v1/workspace",scope_headers);
    if(response&&!prefix_.empty()&&response->status==404)
        throw ConsoleScopeDenied("Selected console workspace is not registered; no command was sent");
    if(response&&(response->status==401||response->status==403))throw ConsoleScopeDenied("Backend access denied");
    if(!response||response->status!=200||response->body.size()>131072)
        throw std::runtime_error("Cannot verify the selected console workspace; no command was sent");
    using Json=nlohmann::json;std::vector<std::set<std::string>> keys;
    const auto value=Json::parse(response->body,[&](int depth,Json::parse_event_t event,Json& parsed){
        if(depth>4)throw std::runtime_error("Invalid workspace metadata nesting");
        if(event==Json::parse_event_t::object_start)keys.emplace_back();
        else if(event==Json::parse_event_t::object_end)keys.pop_back();
        else if(event==Json::parse_event_t::key&&!keys.back().insert(parsed.get<std::string>()).second)
            throw std::runtime_error("Duplicate workspace metadata field; no command was sent");
        return true;
    });
#if !defined(_WIN32)
    // Only the initial metadata lookup may choose a registered secondary.
    // Subsequent requests remain pinned, even if the primary root changes.
    if(prefix_.empty()&&authority_.empty()&&response->get_header_value("X-XMind-Console-Workspaces")=="1"&&
       value.is_object()&&value.contains("workspace_id")&&value["workspace_id"]!=workspace_id_){
        prefix_="/v1/console-workspaces/"+workspace_id_;
        return verify(headers);
    }
#endif
    if(!value.is_object()||value.size()!=4||!value.contains("configured")||value.at("configured")!=true||
        !value.contains("workspace_id")||!value.at("workspace_id").is_string()||
        !value.contains("root")||!value.at("root").is_string()||
        !value.contains("authority_id")||!value.at("authority_id").is_string()||
        value.at("workspace_id")!=workspace_id_||value.at("root")!=root_)
        throw ConsoleScopeDenied("Backend workspace differs from the selected console workspace; no command was sent");
    const auto authority=value.at("authority_id").get<std::string>();
    if(authority.size()!=32||authority.find_first_not_of("0123456789abcdef")!=std::string::npos)
        throw std::runtime_error("Invalid backend workspace authority; no command was sent");
    if(authority_.empty())authority_=authority;
    else if(authority_!=authority)
        throw std::runtime_error("Backend workspace authority changed; reconnect explicitly. No command was sent");
}
httplib::Result ConsoleTransport::Get(const std::string& route,const httplib::Headers& headers){
    verify(headers);return request("GET",prefix_+route,headers);
}
httplib::Result ConsoleTransport::Observe(const std::string& route,const httplib::Headers& headers){
    try{return Get(route,headers);}
    catch(const ConsoleScopeDenied&){throw;}
    catch(const std::runtime_error&){
        if(!owner_||!reconnect_||owner_->bound_requests||owner_->process_birth.empty()||
           owner_->directory.empty()||workspace_id_.empty())throw;
        const auto next=reconnect_(*owner_);
        if(!next)throw;
        const auto auth=owner_->auth.view(),fresh=next->auth.view();
        if(next->bound_requests||next->workspace!=owner_->workspace||next->directory!=owner_->directory||
           next->process_birth.empty()||(next->process_id==owner_->process_id&&next->process_birth==owner_->process_birth)||
           !std::equal(auth.begin(),auth.end(),fresh.begin(),fresh.end()))
            throw ConsoleScopeDenied("Cannot authenticate the replacement xMind owner");
        // Recheck the actual folder and IPC endpoint before adopting a new
        // authority. A failed rebind leaves this transport pinned as before.
        ConsoleTransport replacement(next->port,next->workspace,next);
        replacement.timeout_=timeout_;
        if(replacement.workspace_id_!=workspace_id_||replacement.root_!=root_)
            throw ConsoleScopeDenied("Observed workspace identity changed");
        replacement.verify(headers);
        owner_=next;
        port_=next->port;
        authority_=std::move(replacement.authority_);
        prefix_=std::move(replacement.prefix_);
    }
    return Get(route,headers);
}
httplib::Result ConsoleTransport::Post(const std::string& route,const httplib::Headers& headers,const std::string& body,const std::string& content_type){
    verify(headers);
    if(!workspace_id_.empty()&&(route=="/v1/runs"||route=="/v1/graph-runs"||route=="/v1/application-runs"||
        (route.starts_with("/v1/sessions/")&&route.ends_with("/inbox")))){
        auto input=nlohmann::json::parse(body);if(!input.is_object())throw std::invalid_argument("Console run request must be an object");
        input["expected_workspace_id"]=workspace_id_;input["expected_workspace_authority_id"]=authority_;
        return request("POST",prefix_+route,headers,input.dump(),content_type);
    }
    return request("POST",prefix_+route,headers,body,content_type);
}
httplib::Result ConsoleTransport::Delete(const std::string& route,const httplib::Headers& headers){
    verify(headers);return request("DELETE",prefix_+route,headers);
}
}

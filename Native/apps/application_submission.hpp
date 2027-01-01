#pragma once
#include "agentflow/application_receipt.hpp"
#include "agentflow/console_transport.hpp"
#include "agentflow/watch_protocol.hpp"

namespace agentflow {
struct ApplicationSubmission {
    httplib::Result response;
    bool reconciled=false;
};

// Only an authenticated read may cross a server restart. Keep the existing
// exit codes for explicit denials, conflicts and capacity responses.
template<class Client>
ApplicationSubmission submit_application_once(Client& client,const httplib::Headers& headers,
                                               const nlohmann::json& input){
    const auto body=input.dump();
    try{
        auto response=client.Post("/v1/application-runs",headers,body,"application/json");
        if(response&&(response->status<500||response->status==503))
            return {std::move(response)};
    }catch(const ConsoleScopeDenied&){throw;}
    catch(const std::runtime_error&){/* The server may have committed before disconnecting. */}

    const auto& request=input.at("request_id").get_ref<const std::string&>();
    const auto revision=input.at("expected_workspace_revision").get<std::int64_t>();
    const auto supplied=input.value("session_id",std::string{});
    const auto workspace=client.workspace_id();
    if(workspace.empty()||!watch_protocol::identity(request))throw ConsoleScopeDenied("Invalid request scope");
    auto read=client.Observe("/v1/application-runs/receipts/"+request,headers);
    if(!read||read->status!=200||read->body.size()>4096)
        throw std::runtime_error("No confirmed application receipt");
    const auto receipt=nlohmann::json::parse(read->body);
    const auto& session=receipt.at("session_id").get_ref<const std::string&>();
    if(receipt.at("schema_version")!=1||receipt.at("request_id")!=request||
       receipt.at("workspace_id")!=workspace||client.workspace_id()!=workspace||
       receipt.at("workspace_revision")!=revision||receipt.at("run_id")!=application_receipt::run_id(request)||
       !watch_protocol::identity(session)||(!supplied.empty()&&session!=supplied)||
       receipt.at("digest")!=application_receipt::binding(workspace,revision,supplied,
           input.at("prompt").get_ref<const std::string&>()))
        throw std::runtime_error("Application receipt differs from the original request");
    return {std::move(read),true};
}
}

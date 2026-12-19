#include "agentflow/mcp_http_client.hpp"
#include "agentflow/mcp_http_transport.hpp"
#include "agentflow/mcp_http_stream.hpp"
#include "agentflow/mcp_subscriptions.hpp"
#include "agentflow/mcp_tool_codec.hpp"
#include "agentflow/http_stream_transport.hpp"
#include "agentflow/mcp_oauth.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <exception>
#include <map>
#include <set>
#include <utility>

namespace agentflow {
namespace {
using Json=nlohmann::json;
void session(const std::string& value) {
    if(value.empty() || value.size()>4096)throw McpProtocolError("Invalid MCP HTTP session identity");
    for(unsigned char c:value)if(c<33 || c>126)throw McpProtocolError("Invalid MCP HTTP session identity");
}
std::string binding(const McpToolDescription& tool) {
    return Json::array({tool.name,tool.description,tool.input_schema_json,tool.annotations_json,tool.output_schema_json.value_or("")}).dump();
}
void cursor(const std::optional<std::string>& value){if(value&&(value->empty()||value->size()>4096||value->find('\0')!=std::string::npos))throw std::invalid_argument("Invalid MCP metadata cursor");}
void identity(const std::string& value,const char* label,std::size_t limit){if(value.empty()||value.size()>limit||value.find('\0')!=std::string::npos)throw std::invalid_argument(std::string("Invalid MCP ")+label);}
void capability(const McpServerDescription& server,const char* name){if(!Json::parse(server.capabilities_json).contains(name))throw McpProtocolError(std::string("MCP server did not advertise ")+name);}
}
struct McpHttpClient::Impl {
    std::string endpoint,legacy_protocol="2025-11-25";
    std::optional<SecretBytes> bearer;
    std::optional<McpBearerValidity> validity;
    std::function<bool()> still_authorized;
    void authorize_send() const {
        if(still_authorized&&!still_authorized())throw McpOAuthAuthorizationRequired({});
    }
    std::optional<std::string> legacy_session;
    McpRequestTracker requests;
    McpHandshake handshake;
    bool started=false,live=false,closed=false;
    std::size_t rejected=0;
    struct Tool {std::string schema,binding;};
    std::map<std::string,Tool> tools;
    Impl(std::string url,std::optional<SecretBytes> secret,std::optional<McpBearerValidity> lifetime):endpoint(std::move(url)),bearer(std::move(secret)),validity(lifetime),handshake(requests,McpClientIdentity{"xMind","0.1.0",R"({"roots":{"listChanged":false},"elicitation":{"form":{}}})"}) {
        validate_mcp_http_endpoint(endpoint);
        if(validity&&(!bearer||validity->acquired_unix_ms<=0||(validity->expires_unix_ms&&*validity->expires_unix_ms<=validity->acquired_unix_ms)))throw std::invalid_argument("Invalid native MCP bearer lifetime");
    }
    void retire() noexcept {
        live=false;closed=true;tools.clear();legacy_session.reset();bearer.reset();
        try{requests.abandon_all();}catch(...){}
    }
    std::optional<McpCorrelatedReply> exchange(const std::string& frame,McpWireEra era,
        const std::string& expected,Deadline deadline,std::stop_token cancel,bool& attempted,
        const std::optional<std::string>& schema={},bool initializing=false,
        const std::function<void(const McpWireMessage&)>& notification={},bool require_event_stream=false,
        bool allow_legacy_fallback=false,bool* legacy_fallback=nullptr,
        const McpInputFulfillment* fulfill_peer_request=nullptr) {
        if(validity){const auto now=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();if(now<validity->acquired_unix_ms||(validity->expires_unix_ms&&now>=*validity->expires_unix_ms))throw McpOAuthAuthorizationRequired({});}
        const auto remaining=std::chrono::duration_cast<std::chrono::milliseconds>(deadline-std::chrono::steady_clock::now());
        if(remaining.count()<=0)throw McpTransportTimeout("MCP HTTP request deadline exceeded");
        McpHttpPost input;input.url=endpoint;input.body=frame;input.era=era;input.legacy_protocol=legacy_protocol;
        input.input_schema=schema;input.deadline=std::min(remaining,std::chrono::milliseconds(600000));input.idle_timeout=input.deadline;
        if(era==McpWireEra::legacy)input.legacy_session=legacy_session;
        std::optional<McpCorrelatedReply> result;std::unique_ptr<McpHttpMessageStream> decoder;int response_status=0;bool fallback_status=false;std::exception_ptr decode_failure;std::size_t peer_requests=0;
        try {
            post_mcp_http(input,bearer?&*bearer:nullptr,[&](const auto& head){
                response_status=head.status;fallback_status=allow_legacy_fallback&&(head.status==400||head.status==404||head.status==405);
                if(head.status==401 || head.status==403)throw McpOAuthAuthorizationRequired(head.authenticate?mcp_oauth_bearer_challenge(*head.authenticate):std::nullopt);
                if(expected.empty()) {
                    if(head.status!=202)throw McpProtocolError("MCP notification did not receive an empty acknowledgement");
                    return;
                }
                if(head.status!=200 && head.status!=400 && head.status!=404 && head.status!=405)throw McpTransportError("MCP HTTP peer rejected the request (status "+std::to_string(head.status)+")");
                if(fallback_status&&head.media_type!="application/json"&&head.media_type!="text/event-stream")return;
                if(require_event_stream && head.media_type!="text/event-stream")throw McpProtocolError("MCP subscriptions/listen requires a request-scoped SSE response");
                if(era==McpWireEra::legacy && head.legacy_session) {
                    session(*head.legacy_session);
                    if(initializing)legacy_session=head.legacy_session;
                    else if(!legacy_session || head.legacy_session!=legacy_session)throw McpProtocolError("MCP HTTP session identity changed");
                }
                decoder=std::make_unique<McpHttpMessageStream>(head.media_type,[&](const auto& message){
                    if(message.kind==McpMessageKind::notification){if(notification)notification(message);return;}
                    if(message.kind==McpMessageKind::request) {
                        if(era!=McpWireEra::legacy)throw McpProtocolError("Modern MCP peers cannot send client requests");
                        if(++peer_requests>256)throw McpProtocolError("MCP HTTP unsolicited request limit exceeded");
                        std::optional<std::string> peer_result;
                        if(fulfill_peer_request && *fulfill_peer_request &&
                            (message.method=="elicitation/create" || message.method=="roots/list")) {
                            const auto raw="{\"method\":"+Json(message.method).dump()+",\"params\":"+message.payload_json+"}";
                            peer_result=(*fulfill_peer_request)("peer:"+message.id_json,raw);
                        }
                        const auto response=peer_result?mcp_peer_reply(message,era,*peer_result):mcp_peer_reply(message,era);
                        if(!legacy_session && input.legacy_session)legacy_session=input.legacy_session;
                        McpHttpPost reply;reply.url=endpoint;reply.body=response;reply.era=McpWireEra::legacy;reply.legacy_protocol=legacy_protocol;reply.legacy_session=legacy_session;
                        const auto left=std::chrono::duration_cast<std::chrono::milliseconds>(deadline-std::chrono::steady_clock::now());
                        if(left.count()<=0)throw McpTransportTimeout("MCP HTTP request deadline exceeded while answering peer request");
                        reply.deadline=std::min(left,std::chrono::milliseconds(600000));reply.idle_timeout=reply.deadline;
                        bool acknowledged=false;
                        post_mcp_http(reply,bearer?&*bearer:nullptr,[&](const auto& peer_head){
                            if(peer_head.status!=202)throw McpProtocolError("MCP HTTP peer response did not receive an empty acknowledgement");acknowledged=true;
                        },[](std::string_view){throw McpProtocolError("MCP HTTP peer response returned a body");},[&]{authorize_send();},cancel);
                        if(!acknowledged)throw McpProtocolError("MCP HTTP peer response was not acknowledged");
                        return;
                    }
                    const auto reply=requests.receive(message);
                    if(!reply || reply->request.id!=expected || result)throw McpProtocolError("MCP HTTP response identity changed");
                    result=*reply;
                });
            },[&](std::string_view bytes){if(!decoder){if(fallback_status)return;throw McpProtocolError("MCP notification returned response bytes");}if(decode_failure)return;try{decoder->feed(bytes);}catch(...){decode_failure=std::current_exception();}},[&]{authorize_send();attempted=true;},cancel);
            if(fallback_status){
                if(decode_failure){if(legacy_fallback)*legacy_fallback=true;return std::nullopt;}
                if(!decoder){if(legacy_fallback)*legacy_fallback=true;return std::nullopt;}
                try{decoder->finish();}catch(...){if(legacy_fallback)*legacy_fallback=true;return std::nullopt;}
                if(!result||result->response.kind!=McpMessageKind::error){if(legacy_fallback)*legacy_fallback=true;return std::nullopt;}
                // A 404 carrying JSON-RPC method-not-found is an explicit modern
                // discovery rejection. The same code over stdio is ambiguous and
                // remains eligible for legacy fallback.
                if(response_status==404) {
                    const auto error=Json::parse(result->response.payload_json);
                    if(error.contains("code") && error["code"].is_number_integer() && !error["code"].is_number_unsigned() && error["code"]==-32601)
                        throw McpProtocolError("MCP discovery endpoint explicitly rejected server/discover");
                }
                return result;
            }
            if(decode_failure)std::rethrow_exception(decode_failure);
            if(decoder)decoder->finish();
            if(allow_legacy_fallback&&response_status==200&&result&&result->response.kind==McpMessageKind::error)throw McpProtocolError("MCP discovery returned a JSON-RPC error with HTTP 200");
            if(!expected.empty() && !result)throw McpProtocolError("MCP HTTP response ended without its correlated result");
            return result;
        }catch(const TransportCancelled&){throw McpTransportCancelled("MCP HTTP request cancelled");}
        catch(const TransportTimeout&){throw McpTransportTimeout("MCP HTTP request deadline exceeded");}
        catch(const TransportError&){throw McpTransportError("Native MCP HTTP transport failed");}
    }
};
McpHttpClient::McpHttpClient(std::string endpoint,std::optional<SecretBytes> bearer,std::optional<McpBearerValidity> validity,
                             std::function<bool()> still_authorized)
    :impl_(std::make_unique<Impl>(std::move(endpoint),std::move(bearer),validity)) {
    impl_->still_authorized=std::move(still_authorized);
}
McpHttpClient::~McpHttpClient(){shutdown();}
void McpHttpClient::connect(Deadline deadline,std::stop_token cancel) {
    auto& state=*impl_;if(state.started || state.closed)throw McpProtocolError("MCP HTTP owner cannot reconnect or replay negotiation");state.started=true;
    try {
        auto request=state.handshake.begin();auto era=McpWireEra::modern;
        while(!state.handshake.ready()) {
            bool attempted=false,legacy_fallback=false;const auto reply=state.exchange(request.frame,era,request.request.id,deadline,cancel,attempted,{},request.request.method=="initialize",{},false,request.request.method=="server/discover",&legacy_fallback);
            if(legacy_fallback){request=state.handshake.probe_unrecognized_response();era=McpWireEra::legacy;continue;}
            if(!reply)throw McpProtocolError("MCP discovery ended without a correlated response");
            const auto action=state.handshake.accept(*reply);
            if(action.request){request=*action.request;era=McpWireEra::legacy;continue;}
            if(!action.notification.empty()) {
                state.legacy_protocol=Json::parse(reply->response.payload_json)["protocolVersion"].get<std::string>();
                if(state.legacy_protocol!="2025-11-25" && state.legacy_protocol!="2025-06-18")throw McpProtocolError("Deprecated MCP HTTP+SSE transport is not implemented");
                state.exchange(action.notification,McpWireEra::legacy,"",deadline,cancel,attempted);state.handshake.initialized_sent();
            }
        }
        state.live=true;
    }catch(...){state.retire();throw;}
}
McpToolPage McpHttpClient::list_tools(std::optional<std::string> cursor,Deadline deadline,std::stop_token cancel) {
    auto& state=*impl_;if(!ready())throw McpProtocolError("MCP HTTP client is not ready");
    if(cursor && (cursor->empty() || cursor->size()>4096 || cursor->find('\0')!=std::string::npos))throw std::invalid_argument("Invalid MCP tool cursor");
    if(!Json::parse(state.handshake.server().capabilities_json).contains("tools"))throw McpProtocolError("MCP server did not advertise tools");
    try {
        Json params=Json::object();if(cursor)params["cursor"]=*cursor;
        const auto request=state.requests.prepare("tools/list",params.dump(),state.handshake.server().era);bool attempted=false;
        auto page=mcp_decode_tool_page(state.exchange(request.frame,state.handshake.server().era,request.request.id,deadline,cancel,attempted)->response);
        std::vector<McpToolDescription> accepted;
        for(auto& tool:page.tools) {
            const auto found=state.tools.find(tool.name);
            try{McpHttpToolHeaders declarations(tool.input_schema_json);}
            catch(const McpProtocolError&){if(found!=state.tools.end())throw McpProtocolError("MCP HTTP catalogue changed after discovery");++state.rejected;continue;}
            const auto identity=binding(tool);
            if(found!=state.tools.end() && found->second.binding!=identity)throw McpProtocolError("MCP HTTP catalogue changed after discovery");
            if(found==state.tools.end()){if(state.tools.size()>=512)throw McpProtocolError("MCP HTTP catalogue exceeds owner limits");state.tools.emplace(tool.name,Impl::Tool{tool.input_schema_json,identity});}
            accepted.push_back(std::move(tool));
        }
        page.tools=std::move(accepted);return page;
    }catch(...){state.retire();throw;}
}
McpMetadataPage McpHttpClient::list_resources(std::optional<std::string> next,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready())throw McpProtocolError("MCP HTTP client is not ready");cursor(next);capability(state.handshake.server(),"resources");
    try{Json params=Json::object();if(next)params["cursor"]=*next;const auto request=state.requests.prepare("resources/list",params.dump(),state.handshake.server().era);bool attempted=false;return mcp_decode_resource_page(state.exchange(request.frame,state.handshake.server().era,request.request.id,deadline,cancel,attempted)->response);}
    catch(...){state.retire();throw;}
}
McpMetadataPage McpHttpClient::list_resource_templates(std::optional<std::string> next,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready())throw McpProtocolError("MCP HTTP client is not ready");cursor(next);capability(state.handshake.server(),"resources");
    try{Json params=Json::object();if(next)params["cursor"]=*next;const auto request=state.requests.prepare("resources/templates/list",params.dump(),state.handshake.server().era);bool attempted=false;return mcp_decode_resource_template_page(state.exchange(request.frame,state.handshake.server().era,request.request.id,deadline,cancel,attempted)->response);}
    catch(...){state.retire();throw;}
}
McpReadOnlyReply McpHttpClient::read_resource(const std::string& uri,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready())throw McpProtocolError("MCP HTTP client is not ready");identity(uri,"resource URI",8192);capability(state.handshake.server(),"resources");
    try{const auto request=state.requests.prepare("resources/read",Json{{"uri",uri}}.dump(),state.handshake.server().era);bool attempted=false;const auto reply=state.exchange(request.frame,state.handshake.server().era,request.request.id,deadline,cancel,attempted);if(!reply)throw McpProtocolError("MCP resource read ended without a correlated result");return mcp_decode_resource_reply(reply->request.id,reply->response);}
    catch(...){state.retire();throw;}
}
McpMetadataPage McpHttpClient::list_prompts(std::optional<std::string> next,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready())throw McpProtocolError("MCP HTTP client is not ready");cursor(next);capability(state.handshake.server(),"prompts");
    try{Json params=Json::object();if(next)params["cursor"]=*next;const auto request=state.requests.prepare("prompts/list",params.dump(),state.handshake.server().era);bool attempted=false;return mcp_decode_prompt_page(state.exchange(request.frame,state.handshake.server().era,request.request.id,deadline,cancel,attempted)->response);}
    catch(...){state.retire();throw;}
}
McpReadOnlyReply McpHttpClient::get_prompt(const std::string& name,std::string_view arguments,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready())throw McpProtocolError("MCP HTTP client is not ready");identity(name,"prompt name",128);capability(state.handshake.server(),"prompts");if(arguments.size()>65536)throw std::invalid_argument("MCP prompt arguments exceed limits");const auto compact=mcp_compact_object(arguments);
    try{const auto request=state.requests.prepare("prompts/get",Json{{"name",name},{"arguments",Json::parse(compact)}}.dump(),state.handshake.server().era);bool attempted=false;const auto reply=state.exchange(request.frame,state.handshake.server().era,request.request.id,deadline,cancel,attempted);if(!reply)throw McpProtocolError("MCP prompt retrieval ended without a correlated result");return mcp_decode_prompt_reply(reply->request.id,reply->response);}
    catch(...){state.retire();throw;}
}
McpSubscriptionAcknowledgement McpHttpClient::listen_subscriptions(const McpSubscriptionFilter& requested,
    const std::function<void(const McpWireMessage&)>& on_notification,Deadline deadline,std::stop_token cancel,
    const std::function<void(const McpSubscriptionAcknowledgement&)>& on_acknowledgement) {
    auto& state=*impl_;if(!ready())throw McpProtocolError("MCP HTTP client is not ready");
    try {
        const auto params=mcp_subscription_request_params(requested);
        const auto request=state.requests.prepare("subscriptions/listen",params,McpWireEra::modern);
        McpSubscriptionTracker tracker(requested,state.handshake.server(),request.request.id);
        bool attempted=false;const auto reply=state.exchange(request.frame,McpWireEra::modern,request.request.id,deadline,cancel,attempted,{},false,[&](const McpWireMessage& message){
            tracker.notification(message);
            if(message.method=="notifications/subscriptions/acknowledged") {
                if(on_acknowledgement)on_acknowledgement(*tracker.acknowledgement());
            } else if(on_notification)on_notification(message);
        },true);
        if(!reply)throw McpProtocolError("MCP subscription stream closed without a completion response");
        tracker.complete(reply->response);
        if(!tracker.acknowledgement())throw McpProtocolError("MCP subscription stream closed before acknowledgement");
        return *tracker.acknowledgement();
    }catch(...){state.retire();throw;}
}
McpToolReply McpHttpClient::call_tool(const std::string& name,std::string_view arguments,Deadline deadline,std::stop_token cancel,const McpInputFulfillment& fulfill_input) {
    auto& state=*impl_;bool attempted=false;std::string request_id;
    try {
        if(!ready() || cancel.stop_requested() || std::chrono::steady_clock::now()>=deadline)throw McpTransportError("MCP HTTP tool stopped before dispatch");
        const auto found=state.tools.find(name);if(found==state.tools.end() || arguments.size()>65536)throw McpProtocolError("MCP HTTP tool was not discovered");
        // Validate/project before request admission and before the send boundary.
        (void)McpHttpToolHeaders(found->second.schema).project(arguments);
        auto params=mcp_tool_call_params(name,arguments);
        for(std::size_t round=0;round<10;++round) {
            const auto request=state.requests.prepare("tools/call",params,state.handshake.server().era);request_id=request.request.id;
            const auto reply=state.exchange(request.frame,state.handshake.server().era,request_id,deadline,cancel,attempted,found->second.schema,false,{},false,false,nullptr,&fulfill_input);
            if(!reply)throw McpProtocolError("MCP HTTP tool call ended without a correlated reply");
            auto result=mcp_decode_tool_reply(request_id,reply->response,state.handshake.server().era);
            if(!result.input_required)return result;
            if(round==9)return result;
            std::map<std::string,std::string> responses;
            for(const auto& [identity,raw]:result.input_required->input_requests_json){
                if(!fulfill_input)return result;const auto input=fulfill_input(identity,raw);if(!input)return result;
                responses.emplace(identity,*input);
            }
            params=mcp_tool_call_params(name,arguments,responses,result.input_required->request_state);
        }
        throw McpProtocolError("MCP input-required round limit was exceeded");
    }catch(...){state.retire();throw McpDispatchFailure(attempted,std::move(request_id));}
}
bool McpHttpClient::ready() const {return impl_->live && !impl_->closed;}
const McpServerDescription& McpHttpClient::server() const {if(!ready())throw McpProtocolError("MCP HTTP client is not ready");return impl_->handshake.server();}
std::size_t McpHttpClient::rejected_tools() const {return impl_->rejected;}
void McpHttpClient::shutdown() noexcept {if(impl_ && !impl_->closed)impl_->retire();}
}

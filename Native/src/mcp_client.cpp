#include "agentflow/mcp_client.hpp"
#include "agentflow/mcp_subscriptions.hpp"
#include "agentflow/mcp_tool_codec.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <set>
#include <deque>

namespace agentflow {
namespace {
using Json=nlohmann::json;
}
struct McpStdioClient::Impl {
    McpStdioProcess process;
    McpRequestTracker requests;
    McpHandshake handshake;
    std::deque<McpWireMessage> incoming;
    std::size_t queued_bytes=0,unsolicited=0;
    McpLineStream wire;
    bool tools_changed=false;
    bool started=false,live=false,closed=false;
    explicit Impl(const McpStdioConfiguration& configuration):process(configuration),handshake(requests,McpClientIdentity{"xMind","0.1.0",R"({"roots":{"listChanged":false},"elicitation":{"form":{}}})"}),wire([this](const auto& message){
        const auto size=message.raw_json.size()+message.payload_json.size();
        if(incoming.size()>=128 || size>4*1024*1024-queued_bytes)throw McpProtocolError("MCP incoming messages exceed owner limits");
        if(message.kind==McpMessageKind::notification&&message.method=="notifications/tools/list_changed")
            tools_changed=true;
        incoming.push_back(message);queued_bytes+=size;
    }) {}
    void read(Deadline deadline,std::stop_token cancel) {
        const auto bytes=process.read(deadline,cancel);
        if(!bytes){wire.finish();throw McpTransportError("MCP peer closed its output");}
        wire.feed(*bytes);
    }
    McpWireMessage pop() {
        auto message=std::move(incoming.front());incoming.pop_front();queued_bytes-=message.raw_json.size()+message.payload_json.size();return message;
    }
    McpCorrelatedReply exchange(const std::string& method,const std::string& params_json,Deadline deadline,std::stop_token cancel) {
        const auto request=requests.prepare(method,params_json,handshake.server().era);process.write(request.frame,deadline,cancel);unsolicited=0;
        for(;;){
            if(incoming.empty())read(deadline,cancel);
            while(!incoming.empty()){
                const auto message=pop();if(peer_message(message,deadline,cancel))continue;
                const auto reply=requests.receive(message);if(!reply)continue;
                if(reply->request.id!=request.request.id)throw McpProtocolError("MCP read-only response identity changed");return *reply;
            }
        }
    }
    bool peer_message(const McpWireMessage& message,Deadline deadline,std::stop_token cancel,const McpInputFulfillment& fulfill_input={}) {
        if(message.kind==McpMessageKind::notification || message.kind==McpMessageKind::request) {
            if(++unsolicited>256)throw McpProtocolError("MCP unsolicited message limit exceeded");
            if(message.kind==McpMessageKind::request) {
                if(!handshake.ready())throw McpProtocolError("MCP client request arrived before negotiation");
                std::optional<std::string> result;
                if(handshake.server().era==McpWireEra::legacy && fulfill_input &&
                    (message.method=="elicitation/create" || message.method=="roots/list")) {
                    const auto request=std::string("{\"method\":")+Json(message.method).dump()+",\"params\":"+message.payload_json+"}";
                    result=fulfill_input("peer:"+message.id_json,request);
                }
                process.write(result?mcp_peer_reply(message,handshake.server().era,*result):mcp_peer_reply(message,handshake.server().era),deadline,cancel);
            }
            // Notifications are not persisted, exposed to a model or treated as
            // effects. Subscription/progress routing requires separate owners.
            return true;
        }
        return false;
    }
    void retire() noexcept {
        live=false;closed=true;
        try {
            // Best effort cancellation does not establish an effect outcome.
            // Never replay. Initialization is deliberately not wire-cancelled.
            const auto pending=requests.abandon_all();
            for(const auto& request:pending)if(request.method!="initialize") {
                try {process.write(mcp_notification("notifications/cancelled",Json{{"requestId",request.id}}.dump()),std::chrono::steady_clock::now()+std::chrono::milliseconds(100));}catch(...) {break;}
            }
        }catch(...) {}
        incoming.clear();queued_bytes=0;process.shutdown();
    }
};
McpStdioClient::McpStdioClient(const McpStdioConfiguration& configuration):impl_(std::make_unique<Impl>(configuration)) {}
McpStdioClient::~McpStdioClient(){shutdown();}
void McpStdioClient::connect(Deadline deadline,std::stop_token cancel,std::chrono::milliseconds probe_window) {
    auto& state=*impl_;
    if(state.started || state.closed)throw McpProtocolError("MCP owner cannot reconnect or replay negotiation");
    if(probe_window<=std::chrono::milliseconds::zero() || probe_window>std::chrono::seconds(30))throw std::invalid_argument("Invalid MCP probe window");
    state.started=true;state.unsolicited=0;bool probing=true;
    const auto probe_deadline=std::min(deadline,std::chrono::steady_clock::now()+probe_window);
    try {
        state.process.write(state.handshake.begin().frame,deadline,cancel);
        while(!state.handshake.ready()) {
            if(state.incoming.empty()) {
                try {state.read(probing?probe_deadline:deadline,cancel);}
                catch(const McpTransportTimeout&) {
                    if(!probing || std::chrono::steady_clock::now()>=deadline)throw;
                    probing=false;state.process.write(state.handshake.probe_timeout().frame,deadline,cancel);continue;
                }
            }
            while(!state.incoming.empty()) {
                const auto message=state.pop();if(state.peer_message(message,deadline,cancel))continue;
                const auto reply=state.requests.receive(message);if(!reply)continue;
                const auto action=state.handshake.accept(*reply);
                if(action.request){probing=false;state.process.write(action.request->frame,deadline,cancel);}
                if(!action.notification.empty()){state.process.write(action.notification,deadline,cancel);state.handshake.initialized_sent();}
            }
        }
        state.live=true;
    }catch(...) {state.retire();throw;}
}
bool McpStdioClient::tool_current(const McpToolDescription& approved,Deadline deadline,std::stop_token cancel) {
    auto& state=*impl_;
    if(state.tools_changed)return false;
    const auto capabilities=Json::parse(server().capabilities_json);
    if(!capabilities.at("tools").value("listChanged",false))return true;
    // No background reader owns this pipe. A fresh list also consumes any
    // notification queued while the controller was considering approval.
    std::optional<std::string> cursor;
    std::set<std::string> cursors,names;
    std::size_t bytes=0;
    for(unsigned i=0;i<32;++i){
        const auto page=list_tools(cursor,deadline,cancel);
        if(state.tools_changed)return false;
        for(const auto& tool:page.tools){
            bytes+=tool.name.size()+tool.description.size()+tool.input_schema_json.size()+
                tool.annotations_json.size()+(tool.output_schema_json?tool.output_schema_json->size():0);
            if(bytes>4*1024*1024||names.size()>=256||!names.insert(tool.name).second)return false;
            if(tool.name==approved.name&&(tool.description!=approved.description||
                tool.input_schema_json!=approved.input_schema_json||tool.annotations_json!=approved.annotations_json||
                tool.output_schema_json!=approved.output_schema_json))return false;
        }
        if(!page.next_cursor)return names.contains(approved.name);
        if(!cursors.insert(*page.next_cursor).second)return false;
        cursor=page.next_cursor;
    }
    return false;
}
McpToolPage McpStdioClient::list_tools(std::optional<std::string> cursor,Deadline deadline,std::stop_token cancel) {
    auto& state=*impl_;if(!ready()){if(state.live)state.retire();throw McpProtocolError("MCP client is not ready");}
    if(cursor && (cursor->empty() || cursor->size()>4096 || cursor->find('\0')!=std::string::npos))throw std::invalid_argument("Invalid MCP tool cursor");
    if(!Json::parse(state.handshake.server().capabilities_json).contains("tools"))throw McpProtocolError("MCP server did not advertise tools");
    state.unsolicited=0;Json params=Json::object();if(cursor)params["cursor"]=*cursor;
    try {
        const auto request=state.requests.prepare("tools/list",params.dump(),state.handshake.server().era);
        state.process.write(request.frame,deadline,cancel);std::optional<McpToolPage> page;
        while(!page) {
            if(state.incoming.empty())state.read(deadline,cancel);
            while(!state.incoming.empty()) {
                const auto message=state.pop();if(state.peer_message(message,deadline,cancel))continue;
                const auto reply=state.requests.receive(message);if(!reply)continue;
                if(reply->request.id!=request.request.id)throw McpProtocolError("MCP discovery response identity changed");
                page=mcp_decode_tool_page(reply->response);
            }
        }
        return std::move(*page);
    }catch(...) {state.retire();throw;}
}
McpMetadataPage McpStdioClient::list_resources(std::optional<std::string> cursor,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready()){if(state.live)state.retire();throw McpProtocolError("MCP client is not ready");}
    if(cursor&&(cursor->empty()||cursor->size()>4096||cursor->find('\0')!=std::string::npos))throw std::invalid_argument("Invalid MCP resource cursor");
    if(!Json::parse(state.handshake.server().capabilities_json).contains("resources"))throw McpProtocolError("MCP server did not advertise resources");
    Json params=Json::object();if(cursor)params["cursor"]=*cursor;
    try{return mcp_decode_resource_page(state.exchange("resources/list",params.dump(),deadline,cancel).response);}
    catch(...){state.retire();throw;}
}
McpMetadataPage McpStdioClient::list_resource_templates(std::optional<std::string> cursor,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready()){if(state.live)state.retire();throw McpProtocolError("MCP client is not ready");}
    if(cursor&&(cursor->empty()||cursor->size()>4096||cursor->find('\0')!=std::string::npos))throw std::invalid_argument("Invalid MCP resource-template cursor");
    if(!Json::parse(state.handshake.server().capabilities_json).contains("resources"))throw McpProtocolError("MCP server did not advertise resources");
    Json params=Json::object();if(cursor)params["cursor"]=*cursor;
    try{return mcp_decode_resource_template_page(state.exchange("resources/templates/list",params.dump(),deadline,cancel).response);}
    catch(...){state.retire();throw;}
}
McpReadOnlyReply McpStdioClient::read_resource(const std::string& uri,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready()){if(state.live)state.retire();throw McpProtocolError("MCP client is not ready");}
    if(uri.empty()||uri.size()>8192||uri.find('\0')!=std::string::npos)throw std::invalid_argument("Invalid MCP resource URI");
    if(!Json::parse(state.handshake.server().capabilities_json).contains("resources"))throw McpProtocolError("MCP server did not advertise resources");
    try{const auto reply=state.exchange("resources/read",Json{{"uri",uri}}.dump(),deadline,cancel);return mcp_decode_resource_reply(reply.request.id,reply.response);}
    catch(...){state.retire();throw;}
}
McpMetadataPage McpStdioClient::list_prompts(std::optional<std::string> cursor,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready()){if(state.live)state.retire();throw McpProtocolError("MCP client is not ready");}
    if(cursor&&(cursor->empty()||cursor->size()>4096||cursor->find('\0')!=std::string::npos))throw std::invalid_argument("Invalid MCP prompt cursor");
    if(!Json::parse(state.handshake.server().capabilities_json).contains("prompts"))throw McpProtocolError("MCP server did not advertise prompts");
    Json params=Json::object();if(cursor)params["cursor"]=*cursor;
    try{return mcp_decode_prompt_page(state.exchange("prompts/list",params.dump(),deadline,cancel).response);}
    catch(...){state.retire();throw;}
}
McpReadOnlyReply McpStdioClient::get_prompt(const std::string& name,std::string_view arguments,Deadline deadline,std::stop_token cancel){
    auto& state=*impl_;if(!ready()){if(state.live)state.retire();throw McpProtocolError("MCP client is not ready");}
    if(name.empty()||name.size()>128||name.find('\0')!=std::string::npos||arguments.size()>65536)throw std::invalid_argument("Invalid MCP prompt request");
    if(!Json::parse(state.handshake.server().capabilities_json).contains("prompts"))throw McpProtocolError("MCP server did not advertise prompts");
    try{const auto request=Json{{"name",name},{"arguments",Json::parse(mcp_compact_object(arguments))}}.dump();const auto reply=state.exchange("prompts/get",request,deadline,cancel);return mcp_decode_prompt_reply(reply.request.id,reply.response);}
    catch(...){state.retire();throw;}
}
McpSubscriptionAcknowledgement McpStdioClient::listen_subscriptions(const McpSubscriptionFilter& requested,
    const std::function<void(const McpWireMessage&)>& on_notification,Deadline deadline,std::stop_token cancel,
    const std::function<void(const McpSubscriptionAcknowledgement&)>& on_acknowledgement) {
    auto& state=*impl_;if(!ready()){if(state.live)state.retire();throw McpProtocolError("MCP client is not ready");}
    try {
        const auto params=mcp_subscription_request_params(requested);
        const auto request=state.requests.prepare("subscriptions/listen",params,McpWireEra::modern);
        McpSubscriptionTracker tracker(requested,state.handshake.server(),request.request.id);
        state.unsolicited=0;state.process.write(request.frame,deadline,cancel);
        std::optional<McpCorrelatedReply> completion;
        while(!completion) {
            if(state.incoming.empty())state.read(deadline,cancel);
            while(!state.incoming.empty()) {
                const auto message=state.pop();
                if(message.kind==McpMessageKind::notification) {
                    tracker.notification(message);
                    if(message.method=="notifications/subscriptions/acknowledged") {
                        if(on_acknowledgement)on_acknowledgement(*tracker.acknowledgement());
                    } else if(on_notification)on_notification(message);
                    continue;
                }
                if(state.peer_message(message,deadline,cancel))continue;
                const auto reply=state.requests.receive(message);if(!reply)continue;
                if(reply->request.id!=request.request.id)throw McpProtocolError("MCP subscription completion identity changed");
                completion=*reply;
            }
        }
        tracker.complete(completion->response);
        if(!tracker.acknowledgement())throw McpProtocolError("MCP subscription stream closed before acknowledgement");
        return *tracker.acknowledgement();
    }catch(...) {state.retire();throw;}
}
bool McpStdioClient::ready() const {
    if(!impl_->live || impl_->closed)return false;
    const auto observed=impl_->process.status();
    return !observed.closed && !observed.faulted && !observed.exit_code;
}
McpToolReply McpStdioClient::call_tool(const std::string& name,std::string_view arguments,Deadline deadline,std::stop_token cancel,const McpInputFulfillment& fulfill_input) {
    auto& state=*impl_;bool attempted=false;std::string request_id;
    try {
        if(!ready() || cancel.stop_requested() || std::chrono::steady_clock::now()>=deadline)throw McpTransportError("MCP tool stopped before dispatch");
        if(name.empty() || name.size()>128 || name.find('\0')!=std::string::npos || arguments.size()>65536)throw McpProtocolError("Invalid MCP tool call");
        auto params=mcp_tool_call_params(name,arguments);
        for(std::size_t round=0;round<10;++round) {
            if(cancel.stop_requested() || std::chrono::steady_clock::now()>=deadline)throw McpTransportError("MCP tool stopped before dispatch");
            const auto request=state.requests.prepare("tools/call",params,state.handshake.server().era);request_id=request.request.id;
            state.unsolicited=0;attempted=true;state.process.write(request.frame,deadline,cancel);
            std::optional<McpCorrelatedReply> correlated;
            while(!correlated) {
                if(state.incoming.empty())state.read(deadline,cancel);
                while(!state.incoming.empty()) {
                    const auto message=state.pop();if(state.peer_message(message,deadline,cancel,fulfill_input))continue;
                    const auto reply=state.requests.receive(message);if(!reply)continue;
                    if(reply->request.id!=request_id)throw McpProtocolError("MCP tool response identity changed");correlated=*reply;
                }
            }
            auto result=mcp_decode_tool_reply(request_id,correlated->response,state.handshake.server().era);
            if(!result.input_required)return result;
            if(round==9)return result;
            std::map<std::string,std::string> responses;
            for(const auto& [identity,raw]:result.input_required->input_requests_json){
                if(!fulfill_input)return result;const auto response=fulfill_input(identity,raw);if(!response)return result;
                responses.emplace(identity,*response);
            }
            if(cancel.stop_requested())throw McpTransportError("MCP input continuation was cancelled before dispatch");
            if(std::chrono::steady_clock::now()>=deadline)return result;
            params=mcp_tool_call_params(name,arguments,responses,result.input_required->request_state);
        }
        throw McpProtocolError("MCP input-required round limit was exceeded");
    }catch(...) {state.retire();throw McpDispatchFailure(attempted,std::move(request_id));}
}
const McpServerDescription& McpStdioClient::server() const {if(!ready())throw McpProtocolError("MCP client is not ready");return impl_->handshake.server();}
McpStdioStatus McpStdioClient::status() const {return impl_->process.status();}
void McpStdioClient::shutdown() noexcept {if(impl_ && !impl_->closed)impl_->retire();}
}

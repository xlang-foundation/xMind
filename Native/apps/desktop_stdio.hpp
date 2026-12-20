#pragma once
#include "agentflow/mcp_wire.hpp"
#include "../src/desktop_control.hpp"
#include <iostream>
#include <unistd.h>

namespace agentflow::desktop {
inline void serve(Session& session){
    enum {initial,negotiated,ready} state=initial;
    McpLineStream stream([&](const McpWireMessage& message){
#ifdef __OBJC__
        @autoreleasepool
#endif
        {
            const auto& method=message.method;
            if(message.kind==McpMessageKind::notification){
                if(method=="notifications/initialized"&&state==negotiated)state=ready;
                if(method=="notifications/cancelled")session.release();
                return;
            }
            if(message.kind!=McpMessageKind::request)throw McpProtocolError("Unexpected response");
            Json params=Json::parse(message.payload_json);
            Json reply={{"jsonrpc","2.0"},{"id",Json::parse(message.id_json)}};
            if(method=="initialize"&&state==initial&&params.contains("protocolVersion")){
                reply["result"]={{"protocolVersion","2025-11-25"},{"capabilities",{{"tools",Json::object()}}},
                                 {"serverInfo",{{"name","xmind-desktop"},{"version","0.1.0"}}}};
                state=negotiated;
            }else if(method=="ping")reply["result"]=Json::object();
            else if(method=="tools/list"&&state==ready)
                reply["result"]={{"tools",Json::array({session.tool()})}};
            else if(method=="tools/call"&&state==ready&&params.contains("name")&&
                    params["name"]=="desktop_use"&&params.contains("arguments")){
                auto result=session.invoke(params["arguments"]);
                reply["result"]={{"isError",result.contains("error")},
                    {"content",Json::array({Json{{"type","text"},{"text",result.dump()}}})}};
            }else reply["error"]={{"code",-32601},{"message","Method unavailable"}};
            std::cout<<reply.dump()<<std::endl;
            if(!std::cout)throw McpProtocolError("Disconnected");
        }
    });
    char ch;
    // Avoid stdio read-ahead so the final cancellation check sees queued data.
    for(;;){
        auto n=read(STDIN_FILENO,&ch,1);
        if(n==0)break;
        if(n<0)throw McpProtocolError("Disconnected");
        stream.feed(std::string_view(&ch,1));
    }
    stream.finish();
}
} // namespace agentflow::desktop

#pragma once
#include "agentflow/model_stream.hpp"

namespace agentflow {
// Only an explicitly truncated, non-action completion is eligible. Never
// infer that a transport failure or an interrupted effect is safe to retry.
// A complete tool proposal ends the previous generation sequence. Each
// independent truncation still costs an ordinary model reservation.
inline void rearm_after_complete_turn(const ModelCompletion& response,bool& retried){
    if(response.finish_reason=="tool_calls"&&!response.tool_calls.empty()&&response.refusal.empty())
        retried=false;
}
// An extension-only stop has no public answer. Refusals, opaque provider
// continuations and any proposed action must retain their normal semantics.
inline bool blank_model_stop(const ModelCompletion& response){
    return response.finish_reason=="stop"&&response.refusal.empty()&&response.tool_calls.empty()&&
        response.provider_items_json=="[]"&&response.content.find_first_not_of(" \t\r\n")==std::string::npos;
}
inline bool retry_truncated_turn(const ModelCompletion& response,bool already_retried){
    return !already_retried&&response.finish_reason=="length"&&response.refusal.empty()&&
        response.tool_calls.empty()&&response.provider_items_json=="[]";
}
// A short first-person announcement of an inspection is progress, not a
// final answer. Limit this to one sentence after work has already started.
inline bool inspection_announcement(const ModelCompletion& reply){
    if(reply.finish_reason!="stop"||!reply.tool_calls.empty()||!reply.refusal.empty()||
       reply.provider_items_json!="[]"||reply.content.size()>300)return false;
    auto s=reply.content;
    const auto first=s.find_first_not_of(" \r\n\t");
    if(first==std::string::npos)return false;
    s.erase(0,first);s.erase(s.find_last_not_of(" \r\n\t")+1);
    if(s.ends_with('.'))s.pop_back();
    if(s.find_first_of("?!;:\n\r")!=std::string::npos||s.find(". ")!=std::string::npos)return false;
    for(auto& c:s)if(c>='A'&&c<='Z')c+=32;
    for(auto prefix:{"let me ","now let me ","i'll ","i will ","next i'll "})
        if(s.starts_with(prefix)){
            const auto rest=std::string_view(s).substr(std::string_view(prefix).size());
            for(auto verb:{"inspect ","check ","look at ","look for ","read ","examine ","search ","trace ","investigate ","verify "})
                if(rest.starts_with(verb)&&rest.find("if you ")==rest.npos&&rest.find(" when you ")==rest.npos)return true;
        }
    return false;
}
// Count only settled, non-action responses. A truncated generation gets
// one retry. A blank stop can use a final, more constrained request.
inline bool recover_incomplete_reply(const ModelCompletion& reply,unsigned& failures,bool started=false){
    if(reply.finish_reason=="tool_calls"&&!reply.tool_calls.empty()&&reply.refusal.empty()){
        failures=0;
        return false;
    }
    if(!failures&&started&&inspection_announcement(reply)){++failures;return true;}
    if(!retry_truncated_turn(reply,failures!=0)&&!(failures<2&&blank_model_stop(reply)))return false;
    ++failures;
    return true;
}
}

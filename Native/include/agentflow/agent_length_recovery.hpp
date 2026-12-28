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
// Count only settled, non-action responses. A truncated generation gets
// one retry. A blank stop can use a final, more constrained request.
inline bool recover_incomplete_reply(const ModelCompletion& reply,unsigned& failures){
    if(reply.finish_reason=="tool_calls"&&!reply.tool_calls.empty()&&reply.refusal.empty()){
        failures=0;
        return false;
    }
    if(!retry_truncated_turn(reply,failures!=0)&&!(failures<2&&blank_model_stop(reply)))return false;
    ++failures;
    return true;
}
}

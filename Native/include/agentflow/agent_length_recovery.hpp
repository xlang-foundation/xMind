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
inline bool retry_truncated_turn(const ModelCompletion& response,bool already_retried){
    return !already_retried&&response.finish_reason=="length"&&response.refusal.empty()&&
        response.tool_calls.empty()&&response.provider_items_json=="[]";
}
}

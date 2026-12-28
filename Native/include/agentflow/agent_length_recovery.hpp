#pragma once
#include "agentflow/model_stream.hpp"

namespace agentflow {
// Only an explicitly truncated, non-action completion is eligible. Never
// infer that a transport failure or an interrupted effect is safe to retry.
inline bool retry_truncated_turn(const ModelCompletion& response,bool already_retried){
    return !already_retried&&response.finish_reason=="length"&&response.refusal.empty()&&
        response.tool_calls.empty()&&response.provider_items_json=="[]";
}
}

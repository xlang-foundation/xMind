#pragma once
#include "agentflow/http_stream_transport.hpp"
#include <algorithm>
#include <chrono>

namespace agentflow {
inline std::chrono::milliseconds provider_call_budget(std::chrono::milliseconds configured,
        std::chrono::steady_clock::time_point deadline, std::chrono::steady_clock::time_point now) {
    using namespace std::chrono;
    return std::clamp(duration_cast<milliseconds>(deadline-now),milliseconds::zero(),
        std::max(milliseconds::zero(),configured));
}
inline const char* provider_timeout_phase(TransportTimeoutPhase phase) {
    switch(phase){
        case TransportTimeoutPhase::request_send: return "request_send";
        case TransportTimeoutPhase::response_headers: return "response_headers";
        case TransportTimeoutPhase::response_body: return "response_body";
        default: return nullptr;
    }
}
}

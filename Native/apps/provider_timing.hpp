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
// CantorServe's single JSON fallback may send no bytes while generating
// the whole answer. It still shares the clipped call and run deadlines.
inline std::chrono::milliseconds provider_idle_budget(std::chrono::milliseconds configured,
        std::chrono::milliseconds call_limit,bool document) {
    using namespace std::chrono;
    if(!document)return configured;
    return std::min(call_limit,std::max(configured,milliseconds{180000}));
}
// Per-attempt sampling runs only on actual body delivery, never on a timer.
// Suppress redundant notifications while normal model events are arriving.
struct ProviderActivity {
    using Clock=std::chrono::steady_clock;
    Clock::time_point last;
    bool sample(Clock::time_point now) {
        if(now-last<std::chrono::seconds(10))return false;
        last=now;
        return true;
    }
};
inline const char* provider_timeout_phase(TransportTimeoutPhase phase) {
    switch(phase){
        case TransportTimeoutPhase::request_send: return "request_send";
        case TransportTimeoutPhase::response_headers: return "response_headers";
        case TransportTimeoutPhase::response_body: return "response_body";
        default: return nullptr;
    }
}
}

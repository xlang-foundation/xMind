#pragma once
#include "agentflow/http_stream_transport.hpp"
#include "agentflow/model_provider.hpp"
#include "agentflow/draft_progress.hpp"
#include <algorithm>
#include <chrono>

namespace agentflow {
inline constexpr char cantorserve_chat_endpoint[]="https://serve.cantorai.com/v1/chat/completions";
// Both the built-in route and a saved compatible route can reach this service.
// The worker still caps each call by the remaining run time and enforces idle timeout.
inline void apply_server_provider_timing(ChatProviderConfig& provider) {
    if(provider.wire==ProviderWire::chat_completions && provider.endpoint==cantorserve_chat_endpoint)
        provider.deadline=std::chrono::seconds(360);
}

inline std::chrono::milliseconds provider_call_budget(std::chrono::milliseconds configured,
        std::chrono::steady_clock::time_point deadline, std::chrono::steady_clock::time_point now) {
    using namespace std::chrono;
    return std::clamp(duration_cast<milliseconds>(deadline-now),milliseconds::zero(),
        std::max(milliseconds::zero(),configured));
}
// A non-streaming response may withhold headers until generation ends.
// Silence is expected for the whole (already clipped) call in this mode.
// Streaming calls still use their independent inactivity timer.
inline std::chrono::milliseconds provider_idle_budget(std::chrono::milliseconds configured,
        std::chrono::milliseconds call_limit,bool document) {
    return document ? call_limit : configured;
}
// Allow one bounded attempt after a silent response body. Keep the root
// deadline unchanged and leave enough time for a normal provider response.
inline bool retry_silent_read(const TransportTimeoutDetails& details,bool output,bool retried,
        bool cancelled,std::chrono::milliseconds remaining){
    return !output && !retried && !cancelled && remaining>=std::chrono::minutes(1) &&
        details.phase==TransportTimeoutPhase::response_body &&
        (details.source==TransportTimeoutSource::deadline || details.source==TransportTimeoutSource::native_operation);
}
// Per-attempt sampling runs only on actual body delivery, never on a timer.
// Suppress redundant notifications while normal model events are arriving.
struct ProviderActivity {
    using Clock=std::chrono::steady_clock;
    Clock::time_point last;
    std::optional<Clock::time_point> last_pending;
    bool classified=false;
    // Withheld action bytes carry no public text. Persist the first marker
    // for TTFT, then refresh progress without a DB round trip for every token.
    bool publish(std::string_view kind,std::string_view json,Clock::time_point now){
        last=now;
        if(kind!="model.text"||!draft_progress::known(json))return true;
        const bool identified=!classified&&json!=draft_progress::generic;
        if(!identified&&last_pending&&now-*last_pending<std::chrono::seconds(2))return false;
        classified|=identified;
        last_pending=now;
        return true;
    }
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

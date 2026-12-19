// Test-only translation unit prefix for posix_agent.cpp. Never install this
// binary. The real executor, workspace reads, admission and journal run as usual.
#include "agentflow/model_provider.hpp"
#include <algorithm>
namespace agentflow {
inline ModelCompletion timeout_peer(const ChatProviderConfig& config,const ModelRequest& request,
        const SecretBytes* key,ChatCompletionStream::Sink sink,std::stop_token stop){
    const auto& last=request.messages.back();
#if defined(XMIND_LIVE_READ_TIMEOUT)
    // Inject only the boundary between a real read and the next dispatch.
    if(last.role==MessageRole::tool && !request.answer_only)
        throw TransportTimeout("Injected first output timeout",
            {TransportTimeoutSource::deadline,TransportTimeoutPhase::response_body});
    return complete_model(config,request,key,std::move(sink),stop);
#else
    if(last.role==MessageRole::user){
        ModelCompletion result;
        result.finish_reason="tool_calls";
        result.tool_calls.push_back({"fixture_read","read_file",R"({"path":"CMakeLists.txt","offset":1,"limit":30})"});
        return result;
    }
    if(last.role!=MessageRole::tool || last.content.find("project(xlang3")==std::string::npos)
        throw ModelProtocolError("Expected an observed CMake project");
    if(!request.answer_only){
        if(config.model=="partial")sink({"model.text",R"({"text":"partial"})"});
        throw TransportTimeout("Injected first output timeout",
            {TransportTimeoutSource::deadline,TransportTimeoutPhase::response_body});
    }
    if(!request.tools.empty() || stop.stop_requested())
        throw ModelProtocolError("Answer must have no tools");
    if(config.model=="twice")throw TransportTimeout("Injected repeat timeout",
        {TransportTimeoutSource::deadline,TransportTimeoutPhase::response_body});
    if(config.model=="action"){
        ModelCompletion bad;
        bad.finish_reason="tool_calls";
        bad.tool_calls.push_back({"second_read","read_file",R"({"path":"README.md"})"});
        return bad;
    }
    ModelCompletion answer;
    answer.content="The observed project is xlang3.";
    answer.finish_reason="stop";
    return answer;
#endif
}
}
#define complete_model timeout_peer

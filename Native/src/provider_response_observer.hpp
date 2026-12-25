#pragma once
#include "agentflow/model_provider.hpp"
#include "nlohmann/json.hpp"
#include <utility>

namespace agentflow {
// A delivery can split a line anywhere. Retain only its kind, never its text.
// Mixed, blank-only and partial non-comment deliveries stay generic.
class StreamCommentTracker {
    enum class Line { start, comment, field };
    Line line=Line::start;
public:
    bool comments_only(std::string_view bytes) {
        bool comment=false,field=false;
        for(char c:bytes){
            if(c=='\r'||c=='\n'){
                line=Line::start;
                continue;
            }
            if(line==Line::start)line=c==':'?Line::comment:Line::field;
            if(line==Line::comment)comment=true;
            else field=true;
        }
        return comment&&!field;
    }
};
inline HttpStreamRequest observed_provider_request(HttpStreamRequest request,ChatCompletionStream::Sink sink,
        std::function<void()> body_activity={}){
    request.model_response=true;
    request.observe_body_activity=std::move(body_activity);
    request.observe_uncorrelated_error=[sink](int status){
        sink({"model.http_response",nlohmann::json{{"status",status}}.dump()});
    };
    request.observe_provider_request=[sink=std::move(sink)](int status,std::string_view id){
        sink({"model.http_response",nlohmann::json{{"status",status},{"request_id",std::string(id)}}.dump()});
    };
    return request;
}
}

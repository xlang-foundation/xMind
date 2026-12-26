#include "agentflow/model_stream.hpp"
#include "agentflow/invalid_tool_arguments.hpp"
#include "nlohmann/json.hpp"
#include <iostream>

using namespace agentflow;
namespace {
void require(bool value,const char* message) {if(!value) throw std::runtime_error(message);}
template<class Function> void rejects(Function action) {
    try {action();} catch(const ModelProtocolError&) {return;} throw std::runtime_error("Expected protocol rejection did not occur");
}
// Synthetic protocol fixtures. These are not model/provider execution evidence.
const std::string tools=
    "\xef\xbb\xbf: heartbeat\r\n\r\n"
    "data: {\"id\":\"response\",\"model\":\"fixture\",\"choices\":[{\"index\":0,\"delta\":{\"role\":\"assistant\",\"content\":\"Hi \"}}]}\r\n\r\n"
    "data: {\"id\":\"response\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"\xe4\xb8\xad\",\"reasoning_content\":\"extension\",\"tool_calls\":[{\"index\":1,\"id\":\"call-b\",\"type\":\"function\",\"function\":{\"name\":\"read\",\"arguments\":\"{\\\"path\\\":\"}},{\"index\":0,\"id\":\"call-a\",\"type\":\"function\",\"function\":{\"name\":\"search\",\"arguments\":\"{\\\"query\\\":\\\"x\\\"\"}}]}}]}\n\n"
    "data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"}\"}},{\"index\":1,\"function\":{\"arguments\":\"\\\"README\\\"}\"}}]},\"finish_reason\":\"tool_calls\"}]}\n\n"
    "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":4,\"completion_tokens\":8,\"total_tokens\":12}}\n\n"
    "data: [DONE]\n\n";
std::string stop_chunk=R"({"choices":[{"index":0,"delta":{"content":"answer"},"finish_reason":"stop"}]})";
std::string framed(const std::string& chunk) {return "data: "+chunk+"\n\ndata: [DONE]\n\n";}
void check_tools(const ModelCompletion& result) {
    require(result.content=="Hi \xe4\xb8\xad","UTF-8 bytes must survive arbitrary boundaries");
    require(result.finish_reason=="tool_calls" && result.tool_calls.size()==2,"Parallel tool calls must remain distinct");
    require(result.tool_calls[0].id=="call-a" && result.tool_calls[0].name=="search" && result.tool_calls[0].arguments_json==R"({"query":"x"})","First indexed tool reconstruction");
    require(result.tool_calls[1].id=="call-b" && result.tool_calls[1].arguments_json==R"({"path":"README"})","Second indexed tool reconstruction");
    require(result.usage_json==R"({"completion_tokens":8,"prompt_tokens":4,"total_tokens":12})","Final usage chunk must survive empty choices");
}
}
int main() {
    try {
        require(model_protocol_diagnostic(ModelProtocolError("Model output token limit reached before completing the agent turn"))=="model_output_limit","A truncated agent turn must have a clear, provider-safe diagnostic");
        require(model_protocol_diagnostic(ModelProtocolError("Invalid or unavailable text action"))=="chat_action_unavailable","Missing text action diagnostic");
        for(const auto* message:{"Provider requested a tool outside this request","Model requested an unavailable tool"})
            require(model_protocol_diagnostic(ModelProtocolError(message))=="chat_action_unavailable","Missing denied tool diagnostic");
        require(model_protocol_diagnostic(ModelProtocolError("Provider requested a tool outside this request: private detail"))=="model_response_invalid","Tool errors must match exactly");
        require(model_protocol_diagnostic(ModelProtocolError("Unexpected action fields"))=="chat_action_fields_invalid","Missing text action diagnostic");
        require(model_protocol_diagnostic(ModelProtocolError("Unknown or ambiguous action field"))=="chat_action_field_ambiguous","Missing text action diagnostic");
        require(model_protocol_diagnostic(ModelProtocolError("Unexpected argument vector"))=="chat_action_arguments_invalid","Missing text action diagnostic");
        {
            using Json=nlohmann::json;
            const auto parse_usage=[](const Json& details){
                Json chunk=Json::parse(R"({"id":"fixture","object":"chat.completion.chunk","model":"test","choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":20,"completion_tokens":7,"total_tokens":27}})");
                chunk["usage"]["completion_tokens_details"]=details;
                ChatCompletionStream stream([](const auto&){},ChatDialect::deepseek,"test");
                stream.feed(framed(chunk.dump()));
                return Json::parse(stream.finish().usage_json);
            };
            for(int safety:{0,2}){
                Json details={{"reasoning_tokens",3},{"safety_tokens",safety}};
                require(parse_usage(details).at("completion_tokens_details")==details,"DeepSeek token details must survive");
            }
            for(const auto& invalid:Json::array({-1,8,0.5,"private",nullptr}))
                rejects([&]{parse_usage({{"safety_tokens",invalid}});});
            rejects([&]{parse_usage({{"unknown_private_field",0}});});
        }
        {
            const ModelToolCall call{"id","lookup",R"({"wrong":"private"})"};
            const auto reported=invalid_tool_arguments(call,{{"lookup","",R"({"required":["query"]})"}});
            require(reported.at("error").at("missing_required")==nlohmann::json::array({"query"}),"Recoverable missing field");
            require(reported.dump().find("private")==std::string::npos,"Do not echo private arguments");
        }
        require(model_protocol_diagnostic(ModelProtocolError("Invalid DeepSeek usage"))=="deepseek_usage_invalid","Missing DeepSeek usage diagnostic");
        require(model_protocol_diagnostic(ModelProtocolError("private fixture validation detail"))=="model_response_invalid","Unclassified response failures must use a stable content-free diagnostic");
        {
            bool completed=false,rejected=false;
            ChatCompletionStream stream([&](const ModelEvent& event){if(event.kind=="model.done")completed=true;});
            try{stream.feed(framed(R"({"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"c","function":{"name":"read_file","arguments":"{}"}}]},"finish_reason":"stop"}]})"));stream.finish();}
            catch(const ModelProtocolError& error){rejected=true;require(model_protocol_diagnostic(error)=="chat_tool_finish_reason_mismatch","A tool/finish mismatch must expose a fixed diagnostic without provider content");}
            require(rejected&&!completed,"An inconsistent tool finish must never become executable completion");
        }
        for(const auto& [body,expected]:std::initializer_list<std::pair<std::string,std::string>>{
            {"[]","chat_event_invalid"},
            {R"({"error":{"code":"tool_call_truncated","message":"private"}})","chat_tool_truncated"},
            {R"({"error":{"code":"invalid_tool_call"}})","chat_tool_invalid"},
            {R"({"error":{"code":"request_timeout","message":"private"}})","chat_upstream_timeout"},
            {R"({"error":{"code":"service_unavailable","message":"private"}})","chat_service_unavailable"},
            {R"({"error":{"code":"provider_error","message":"private"}})","chat_upstream_failure"},
            {R"({"error":{"code":"output_length_exceeded","message":"private"}})","chat_output_limit"},
            {R"({"error":{"code":"provider_protocol_error"}})","chat_upstream_protocol_error"},
            {R"({"error":{"code":"rate_limit_exceeded"}})","chat_rate_limit"},
            {R"({"error":{"code":"private","message":"private"},"choices":[]})","chat_stream_error"},
            {R"({"error":{"code":"insufficient_quota","message":"private"}})","chat_quota_exhausted"},
            {R"({"error":{"code":"concurrency_limit_exceeded","message":"private"}})","chat_concurrency_limit"},
            {R"({"error":{"code":"invalid_api_key","message":"private"}})","chat_authentication"},
            {R"({"error":{"code":"model_unavailable","message":"private"}})","chat_model_unavailable"},
            {R"({"error":{"code":"context_length_exceeded","message":"private"}})","chat_context_limit"},
            {R"({"error":{"code":"insufficient_quota_extra"}})","chat_stream_error"},
            {R"({"error":{"code":["invalid_api_key"]}})","chat_stream_error"},
            {R"({"error":{"code":42}})","chat_stream_error"},
            {R"({"error":null})","chat_stream_error"}}){
            bool completed=false,rejected=false;
            ChatCompletionStream stream([&](const ModelEvent& event){if(event.kind=="model.done")completed=true;});
            stream.feed(R"(data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"c","function":{"name":"read_file","arguments":"{}"}}]}}]})" "\n\n");
            try{stream.feed(framed(body));}
            catch(const ModelProtocolError& error){
                rejected=true;
                require(model_protocol_diagnostic(error)==expected,"Wrong stream error diagnostic");
                require(std::string(error.what()).find("private")==std::string::npos,"Provider data escaped");
            }
            require(rejected&&!completed,"An error event cannot complete a tool call");
            rejects([&]{stream.finish();});
        }
        {
            std::string summary;
            ChatCompletionStream stream([&](const ModelEvent& e){if(e.kind=="model.finish")summary=e.json;});
            stream.feed(framed(R"({"choices":[{"index":0,"delta":{"content":null,"reasoning_content":"private"},"finish_reason":"stop"}]})"));
            require(stream.finish().content.empty()&&summary.find("private")==std::string::npos,"private stream data surfaced");
            const auto fields=nlohmann::json::parse(summary).at("empty_reply");
            require(fields.size()==4&&fields["content_state"]=="null"&&fields["auxiliary_output"]==true&&fields["content_field"]==false&&
                fields["message_field"]==false,"empty stream shape was lost");
        }
        for(const auto& [delta,state]:{std::pair{R"({})","missing"},std::pair{R"({"content":""})","empty"},
                                      std::pair{R"({"content":"  \n"})","whitespace"}}){
            std::string summary;
            ChatCompletionStream stream([&](const ModelEvent& e){if(e.kind=="model.finish")summary=e.json;});
            stream.feed(framed(std::string(R"({"choices":[{"index":0,"delta":)")+delta+R"(,"finish_reason":"stop"}]})"));
            stream.finish();
            require(nlohmann::json::parse(summary).at("empty_reply").at("content_state")==state,"empty stream content state");
        }
        for(std::size_t boundary=0;boundary<=tools.size();++boundary) {
            std::vector<ModelEvent> events;ChatCompletionStream stream([&](const ModelEvent& event){events.push_back(event);});
            stream.feed(std::string_view(tools).substr(0,boundary));stream.feed(std::string_view(tools).substr(boundary));
            check_tools(stream.finish());
            bool extension=false;for(const auto& event:events) if(event.kind=="model.extension") extension=true;
            require(extension,"Provider extensions must be preserved");require(events.back().kind=="model.done","Done event ordering");
        }
        {
            ChatCompletionStream stream([](const ModelEvent&){});
            for(char byte:tools) stream.feed(std::string_view(&byte,1));check_tools(stream.finish());
        }
        for(const auto& malformed:{
            std::string("data: [DONE]\n\n"),
            framed(R"({"error":{"message":"untrusted provider error"}})"),
            framed(R"({"choices":[{"index":1,"delta":{},"finish_reason":"stop"}]})"),
            framed(R"({"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]})"),
            framed(R"({"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"c","function":{"name":"f","arguments":"{"}}]},"finish_reason":"tool_calls"}]})"),
            framed(R"({"choices":[{"index":0,"delta":{"tool_calls":[{"index":64}]},"finish_reason":"tool_calls"}]})"),
            framed(R"({"choices":[{"index":0,"delta":{"content":12},"finish_reason":"stop"}]})"),
            framed(R"({"choices":[{"index":0,"delta":{},"finish_reason":"unknown"}]})"),
            framed(R"({"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":-1}})"),
            std::string("data: not json\n\n"),
            framed(stop_chunk)+"data: {}\n\n"}) {
            ChatCompletionStream stream([](const ModelEvent&){});
            rejects([&]{stream.feed(malformed);stream.finish();});
            rejects([&]{stream.finish();});
        }
        {
            ChatCompletionStream stream([](const ModelEvent&){});
            stream.feed("data: "+stop_chunk+"\n\n");rejects([&]{stream.finish();});
        }
        {
            ChatCompletionStream stream([](const ModelEvent&){});
            stream.feed("data: {\n");stream.feed("data: \"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n");
            require(stream.finish().finish_reason=="stop","SSE multiline data must join with newlines");
        }
        {
            ChatCompletionStream stream([](const ModelEvent&){});
            stream.feed(framed(R"({"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"c","function":{"name":"f","arguments":"{"}}]},"finish_reason":"length"}]})"));
            require(stream.finish().tool_calls.empty(),"Truncated tool fragments must never be executable calls");
        }
        {
            ChatCompletionStream stream([](const ModelEvent&){});
            rejects([&]{stream.feed(std::string(1024*1024+1,'x'));});
        }
        {
            // Reject before model.done can make any call executable. Exercise
            // both the outer SSE JSON and the separately encoded arguments.
            const auto nested=std::string(10000,'[')+"0"+std::string(10000,']');
            const auto tool_frame=[](const std::string& arguments) {
                using Json=nlohmann::json;
                const Json call={{"index",0},{"id","malformed-call"},
                    {"function",{{"name","edit_file"},{"arguments",arguments}}}};
                const Json choice={{"index",0},{"delta",{{"tool_calls",Json::array({call})}}},
                    {"finish_reason","tool_calls"}};
                return framed(Json{{"choices",Json::array({choice})}}.dump());
            };
            for(const auto& malformed:{
                framed("{\"choices\":[],\"extension\":"+nested+"}"),
                framed(R"({"choices":[],"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]})"),
                tool_frame("{\"path\":"+nested+"}"),
                tool_frame(R"({"path":"first","path":"second","old_text":"x","new_text":"y"})")}) {
                bool done=false;
                ChatCompletionStream stream([&](const ModelEvent& event){if(event.kind=="model.done") done=true;});
                rejects([&]{stream.feed(malformed);stream.finish();});
                require(!done,"Malformed arguments must not reach executable completion");
                rejects([&]{stream.finish();});
            }
        }
        {
            ChatCompletionStream stream([](const ModelEvent&){throw std::runtime_error("Consumer stopped");});
            bool propagated=false;
            try {stream.feed(framed(stop_chunk));} catch(const std::runtime_error&) {propagated=true;}
            require(propagated,"Consumer errors must abort the stream");rejects([&]{stream.finish();});
        }
        std::cout<<"Synthetic model-stream protocol contracts passed; no live provider was called\n";return 0;
    } catch(const std::exception& error) {std::cerr<<error.what()<<'\n';return 1;}
}

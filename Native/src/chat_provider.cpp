#include "agentflow/agent_coding_workflow.hpp"
#include "agentflow/model_provider.hpp"
#include "agentflow/responses_stream.hpp"
#include "agentflow/anthropic_stream.hpp"
#include "agentflow/gemini_provider.hpp"
#include "agentflow/gemini_history.hpp"
#include "agentflow/deepseek_provider.hpp"
#include "provider_response_observer.hpp"
#include "conversation_wire.hpp"
#include "nlohmann/json.hpp"
#include <random>
#include <sstream>
#include <iomanip>
#include <set>

namespace agentflow {
namespace {
std::string anthropic_model_usage(const std::string& source){
    using Json=nlohmann::json;
    if(source.size()>1024)throw ModelProtocolError("Claude usage exceeds limits");
    try{
        auto usage=Json::parse(source);
        if(!usage.is_object())throw ModelProtocolError("Invalid Claude usage");
        for(const auto& [key,value]:usage.items()){
            if(key!="input_tokens"&&key!="output_tokens"&&key!="cache_creation_input_tokens"&&key!="cache_read_input_tokens")throw ModelProtocolError("Invalid Claude usage field");
            if(!value.is_number_integer()||value<0||value>9007199254740991)throw ModelProtocolError("Invalid Claude usage count");
        }
        if(usage.contains("input_tokens")){
            usage["prompt_tokens"]=usage["input_tokens"];
            // Claude reports uncached input separately from cache reads/writes.
            usage["input_tokens_scope"]="uncached";
        }
        if(usage.contains("output_tokens"))usage["completion_tokens"]=usage["output_tokens"];
        if(usage.contains("cache_read_input_tokens"))usage["prompt_tokens_details"]={{"cached_tokens",usage["cache_read_input_tokens"]}};
        return usage.dump();
    }catch(const Json::exception&){throw ModelProtocolError("Invalid Claude usage JSON");}
}
}
static ModelCompletion chat_request(const ChatProviderConfig& config,const ModelRequest& request,
    const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel,std::optional<cantorserve::detail::Exchange> document) {
    const bool text_mode=cantorserve::text_action_route(config,request);
    if(document&&!cantorserve::document_retry_supported(config,request))
        throw std::invalid_argument("Document retry requires CantorServe text actions");
    using cantorserve::detail::Exchange;
    const auto mode=document.value_or(text_mode?Exchange::text_stream:Exchange::native_stream);
    return cantorserve::detail::exchange(config,request,bearer,std::move(sink),cancel,mode);
}
ModelCompletion cantorserve::detail::exchange(const ChatProviderConfig& config,const ModelRequest& original,
    const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel,Exchange mode){
    const bool text_mode=mode!=Exchange::native_stream;
    const auto& request=original;
    std::optional<ModelRequest> wire;
    const bool named_action=mode==Exchange::text_document&&config.retry_named_action&&
        !request.answer_only&&!request.recovery_read&&request.unfinished_file.empty()&&
        request.browser_result_indices.empty()&&!request.tools.empty()&&shared_browser_alias(request).empty();
    if(text_mode){
        wire=conversation_wire(request,config.omit_plan_revision,mode==Exchange::text_document,named_action,
                               config.retry_after_tool,config.review_after_tool);
    }
    const auto body=config.chat_dialect==ChatDialect::deepseek?serialize_deepseek_request(config,request):
        config.chat_dialect==ChatDialect::mistral?serialize_mistral_request(config,request):serialize_chat_request(config,wire ? *wire : request);
    if(!sink) throw std::invalid_argument("Model event sink is required");
    if(config.chat_dialect==ChatDialect::deepseek&&!bearer)throw std::invalid_argument("DeepSeek requires a backend credential");
    cantorserve::PublicText display(!request.unfinished_file.empty(),
        text_mode && guard_build_proposal(request));
    ModelCompletion result;
    if(mode==Exchange::text_document||mode==Exchange::text_followup||
       (mode==Exchange::text_stream&&config.complete_verification_reply&&document_retry_supported(config,original))){
        auto document=nlohmann::json::parse(body);
        document["stream"]=false;
        document.erase("stream_options");
        const auto reply=post_json(observed_provider_request({config.endpoint,document.dump(),config.deadline,config.idle_timeout},sink,config.observe_body_activity),
            bearer,8*1024*1024,cancel);
        sink({"model.http_first_body","{}"});
        result=cantorserve::document_reply(reply,sink);
        if(!result.refusal.empty())sink({"model.refusal",nlohmann::json{{"text",result.refusal}}.dump()});
    }else{
        std::string empty_shape,usage_json="null";
        ChatCompletionStream stream([&](const ModelEvent& event){
            if(text_mode&&event.kind=="model.usage"){
                const auto usage=cantorserve::usage_receipt(nlohmann::json::parse(event.json));
                if(!usage.empty()){
                    usage_json=usage.dump();
                    sink({"model.usage",usage_json});
                }
                return;
            }
            if(text_mode&&event.kind=="model.finish"){
                const auto finish=nlohmann::json::parse(event.json);
                if(finish.contains("empty_reply"))empty_shape=finish.at("empty_reply").dump();
            }
            if(text_mode)display.observe(event,sink);
            else if(event.kind!="model.done")sink(event);
        },config.chat_dialect,config.model);
        bool received_body=false;
        StreamCommentTracker comments;
        auto transport=observed_provider_request({config.endpoint,body,config.deadline,config.idle_timeout},sink);
        transport.first_output_expired=config.first_output_expired;
        try {
            post_event_stream(transport,bearer,
                [&](std::string_view bytes){
                    if(!bytes.empty()){
                        if(config.observe_stream_comment&&comments.comments_only(bytes))config.observe_stream_comment();
                        else if(config.observe_body_activity)config.observe_body_activity();
                    }
                    if(!received_body&&!bytes.empty()){
                        received_body=true;
                        // Mark native body delivery before parsing any SSE frame.
                        sink({"model.http_first_body","{}"});
                    }
                    stream.feed(bytes);
                },cancel);
        } catch(const TransportTimeout& error) {
            if(text_mode)cantorserve::check_interrupted_create(error,request,stream,cancel);
            throw;
        }
        result=stream.finish();
        if(text_mode)result.usage_json=std::move(usage_json);
        if(!empty_shape.empty())sink({"agent.empty_stream",empty_shape});
    }
    if(config.chat_dialect==ChatDialect::deepseek&&!request.tools.empty()&&
        (!config.reasoning_effort||*config.reasoning_effort!=ReasoningEffort::none)){
        // A tool-bearing thinking response must remain replayable on its next
        // request, including an answer which made no actual function call.
        const auto receipt=nlohmann::json::parse(result.provider_items_json);
        if(!receipt.at(0).at("message").contains("reasoning_content"))
            throw ModelProtocolError("DeepSeek thinking continuation is missing");
    }
    if(text_mode){
        std::random_device source;
        std::ostringstream id;
        id<<std::hex<<std::setfill('0');
        for(int i=0;i<4;++i)id<<std::setw(8)<<static_cast<std::uint32_t>(source());
        try{
            if(named_action)cantorserve::decode_named_action(result,request,id.str(),config.omit_plan_revision);
            else cantorserve::decode_action(result,request,id.str(),config.omit_plan_revision);
            cantorserve::check_execution_limit(request,result);
            cantorserve::check_entry_edits(request,result);
            cantorserve::restore_observed_paths(request,result);
        }catch(const cantorserve::RejectedEdit& error){
            sink(error.diagnostic(mode==Exchange::text_document||mode==Exchange::text_followup));
            throw;
        }catch(const cantorserve::InvalidProposal& error){
            sink(error.diagnostic(mode==Exchange::text_document||mode==Exchange::text_followup));
            throw;
        }
    }
    validate_model_recovery_read(request,result);
    if(!request.recovery_read){
        std::set<std::string> names;for(const auto& tool:request.tools) names.insert(tool.name);
        for(const auto& call:result.tool_calls) if(!names.contains(call.name)) throw ModelProtocolError("Provider requested a tool outside this request");
    }
    if(text_mode)display.finish(result,sink);
    sink({"model.done","{}"});
    // The agent/tool layer must validate each argument against its schema and
    // authorize execution. This provider adapter never invokes a tool.
    return result;
}
// A failed verification needs an atomic next action. Avoid token-by-token
// forwarding on this step, without retrying an uncertain request or effect.
bool prefer_complete_verification_reply(const ChatProviderConfig& config,const ModelRequest& request){
    if(config.document_after_empty_stream||!cantorserve::document_retry_supported(config,request)||
       request.answer_only||request.recovery_read||!request.unfinished_file.empty())return false;
    const auto& messages=request.messages;
    for(auto i=messages.size();i>=2;i-=2){
        const auto& result=messages[i-1];
        const auto& prompt=messages[i-2];
        if(result.role!=MessageRole::tool||prompt.role!=MessageRole::assistant||prompt.tool_calls.size()!=1)return false;
        const auto& call=prompt.tool_calls.front();
        if(call.id.empty()||call.id!=result.tool_call_id)return false;
        if(i==messages.size()){
            if(call.name!="run_process")return false;
            const auto data=nlohmann::json::parse(result.content,nullptr,false);
            if(!data.contains("termination")||data["termination"]!="exited"||!data.contains("exit_code")||
               !data["exit_code"].is_number_integer()||data["exit_code"]==0||data.contains("error"))return false;
        }else if(call.name=="edit_file"){
            return cantorserve::confirmed_write(call.arguments_json,result.content);
        }
    }
    return false;
}
bool supports_empty_stream_recovery(const ChatProviderConfig& config,const ModelRequest& request){
    return cantorserve::document_retry_supported(config,request);
}
ModelCompletion complete_chat(const ChatProviderConfig& config,const ModelRequest& request,
    const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel){
    if(config.document_after_empty_stream)
        return chat_request(config,request,bearer,std::move(sink),cancel,cantorserve::detail::Exchange::text_document);
    return chat_request(config,request,bearer,std::move(sink),cancel,std::nullopt);
}
ModelCompletion cantorserve::follow_recovered_tool(const ChatProviderConfig& config,const ModelRequest& request,
    const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel){
    return chat_request(config,project_provider_history(config,request),bearer,std::move(sink),cancel,detail::Exchange::text_followup);
}
ModelCompletion cantorserve::retry_empty_stream(const ChatProviderConfig& config,const ModelRequest& request,
    const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel){
    return chat_request(config,project_provider_history(config,request),bearer,std::move(sink),cancel,detail::Exchange::text_document);
}

ModelCompletion complete_model(const ChatProviderConfig& config,const ModelRequest& request,const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel){
    if(config.chat_dialect!=ChatDialect::openai&&
        ((config.chat_dialect!=ChatDialect::deepseek&&config.chat_dialect!=ChatDialect::mistral)||config.wire!=ProviderWire::chat_completions))
        throw std::invalid_argument("Invalid provider chat dialect binding");
    const auto projected=project_provider_history(config,request);const auto& history=projected;
    if(config.wire==ProviderWire::chat_completions)return complete_chat(config,history,bearer,std::move(sink),cancel);
    if(config.wire==ProviderWire::gemini_generate_content){
        if(!sink)throw std::invalid_argument("Model event sink is required");
        if(config.reasoning_effort)throw std::invalid_argument("Gemini reasoning controls are not implemented");
        if(request.include_usage&&config.stream_usage!=Capability::supported)throw std::invalid_argument("Gemini usage capability is unknown or unsupported");
        if(request.max_output_tokens&&config.output_limit!=Capability::supported)throw std::invalid_argument("Gemini output capability is unknown or unsupported");
        const auto adapted=gemini_model_request(history,config.tools);
        const auto wire=complete_gemini({config.endpoint,config.model,config.deadline,config.idle_timeout},adapted,bearer,[&](const ModelEvent& event){
            if(event.kind=="model.finish"||event.kind=="model.done")return;
            if(event.kind=="model.usage")sink({event.kind,gemini_model_usage(event.json)});else sink(event);
        },cancel);
        const auto result=gemini_model_completion(wire,[]{std::random_device random;std::ostringstream id;id<<"gm_"<<std::hex<<std::setfill('0');for(int index=0;index<4;++index)id<<std::setw(8)<<random();return id.str();});
        for(std::size_t index=0;index<result.tool_calls.size();++index){const auto& call=result.tool_calls[index];sink({"model.tool_delta",nlohmann::json{{"index",index},{"id",call.id},{"name",call.name},{"arguments",call.arguments_json}}.dump()});}
        sink({"model.finish",nlohmann::json{{"reason",result.finish_reason},{"provider_reason",wire.provider_finish_reason}}.dump()});sink({"model.done","{}"});return result;
    }
    if(config.wire==ProviderWire::anthropic_messages){
        const auto body=serialize_anthropic_request(config,history);
        if(!sink)throw std::invalid_argument("Model event sink is required");
        if(!bearer)throw std::invalid_argument("Claude requires a backend credential");
        AnthropicStream stream([&](const ModelEvent& event){
            if(event.kind=="model.done")return;
            if(event.kind=="model.usage")sink({event.kind,anthropic_model_usage(event.json)});else sink(event);
        });
        post_event_stream(observed_provider_request({config.endpoint,body,config.deadline,config.idle_timeout,CredentialHeader::x_api_key,ProviderHttpProtocol::anthropic},sink),bearer,[&](std::string_view bytes){stream.feed(bytes);},cancel);
        auto result=stream.finish();
        result.usage_json=anthropic_model_usage(result.usage_json);
        std::set<std::string> names;for(const auto& tool:history.tools)names.insert(tool.name);
        for(const auto& call:result.tool_calls)if(!names.contains(call.name))throw ModelProtocolError("Provider requested a tool outside this request");
        sink({"model.done","{}"});return result;
    }
    if(config.wire!=ProviderWire::responses)throw std::invalid_argument("Unsupported provider wire");
    const auto body=serialize_responses_request(config,history);if(!sink)throw std::invalid_argument("Model event sink is required");
    ResponsesStream stream([&](const ModelEvent& event){if(event.kind!="model.done")sink(event);});
    post_event_stream(observed_provider_request({config.endpoint,body,config.deadline,config.idle_timeout},sink),bearer,[&](std::string_view bytes){stream.feed(bytes);},cancel);
    auto result=stream.finish();std::set<std::string> names;for(const auto& tool:history.tools)names.insert(tool.name);for(const auto& call:result.tool_calls)if(!names.contains(call.name))throw ModelProtocolError("Provider requested a tool outside this request");sink({"model.done","{}"});return result;
}
}

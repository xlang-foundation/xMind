#include "agentflow/model_stream.hpp"
#include "nlohmann/json.hpp"
#include <map>
#include <set>
#include <initializer_list>
#include <utility>

namespace agentflow {
std::string_view model_protocol_diagnostic(const ModelProtocolError& error) {
    const std::string_view message=error.what();
    for(const auto& [text,code]:std::initializer_list<std::pair<std::string_view,std::string_view>>{
        {"Responses final function differs from stream","responses_function_final_mismatch"},
        {"Responses final arguments differ from deltas","responses_arguments_mismatch"},
        {"Responses terminal output differs from completed items","responses_terminal_mismatch"},
        {"Unsupported Responses event","responses_event_unsupported"},
        {"Unsupported Responses output item","responses_item_unsupported"},
        {"Responses reasoning lacks stateless continuation","responses_reasoning_continuation_missing"},
        {"Unsupported or incomplete Responses reasoning","responses_reasoning_incomplete"},
        {"Responses item did not complete","responses_item_incomplete"},
        {"Responses turn did not complete","responses_turn_incomplete"},
        {"Responses event has no active item","responses_item_lifecycle_invalid"},
        {"Invalid Responses function lifecycle","responses_function_lifecycle_invalid"},
        {"Responses function starts with unexpected arguments","responses_function_start_invalid"},
        {"Invalid provider JSON event","provider_json_invalid"},
        {"Invalid Responses JSON event","responses_json_invalid"},
        {"Incomplete Responses stream","responses_stream_incomplete"},
        {"Provider response failed or was incomplete","responses_provider_incomplete"},
        {"Responses output token limit reached","responses_output_token_limit"},
        {"Responses provider content filter stopped output","responses_content_filter"},
        {"Responses provider server error","responses_server_error"},
        {"Responses provider rate limit reached","responses_rate_limit"},
        {"Invalid Responses failure event","responses_failure_event_invalid"},
        {"Invalid Responses event sequence","responses_sequence_invalid"},
        {"Responses SSE event type differs from payload","responses_event_type_mismatch"},
        {"Responses item identity changed","responses_item_identity_mismatch"},
        {"Responses response identity changed","responses_identity_mismatch"},
        {"Responses model identity changed","responses_model_identity_mismatch"},
        {"Responses final item identity changed","responses_final_identity_mismatch"},
        {"Responses final message differs from stream","responses_message_mismatch"},
        {"Responses final text differs from stream","responses_text_mismatch"},
        {"Responses summary differs from stream","responses_summary_mismatch"},
        {"Invalid Responses usage","responses_usage_invalid"},
        {"Invalid Responses token count","responses_usage_invalid"},
        {"Invalid Responses token details","responses_usage_invalid"},
        {"Responses stream exceeds limits","responses_limit_exceeded"},
        {"Responses continuation exceeds limits","responses_limit_exceeded"},
        {"Claude provider overloaded","anthropic_overloaded_error"},
        {"Claude provider rate limited","anthropic_rate_limit_error"},
        {"Claude provider server error","anthropic_server_error"},
        {"Claude provider stream failed","anthropic_stream_error"},
        {"Claude stream exceeds limits","anthropic_stream_limit_exceeded"},
        {"Claude JSON nesting exceeds limits","anthropic_json_nesting_exceeded"},
        {"Duplicate Claude JSON field","anthropic_json_duplicate_field"},
        {"Invalid Claude string field","anthropic_string_field_invalid"},
        {"Invalid Claude identity","anthropic_identity_invalid"},
        {"Invalid Claude block object","anthropic_block_invalid"},
        {"Unsupported Claude block field","anthropic_block_field_unsupported"},
        {"Invalid Claude opaque content","anthropic_opaque_content_invalid"},
        {"Invalid Claude token boundary","anthropic_token_boundary_invalid"},
        {"Claude tool input exceeds limits","anthropic_tool_input_limit_exceeded"},
        {"Claude tool input is not an object","anthropic_tool_input_not_object"},
        {"Invalid Claude usage","anthropic_usage_invalid"},
        {"Invalid Claude cumulative usage","anthropic_usage_counter_invalid"},
        {"Invalid Claude block index","anthropic_block_index_invalid"},
        {"Claude block is not active","anthropic_block_inactive"},
        {"Claude SSE type differs from payload","anthropic_event_type_mismatch"},
        {"Claude data follows terminal event","anthropic_data_after_terminal"},
        {"Invalid Claude message start","anthropic_message_start_invalid"},
        {"Claude initial usage is missing","anthropic_initial_usage_missing"},
        {"Claude message has not started","anthropic_message_not_started"},
        {"Claude terminal update repeated","anthropic_terminal_update_repeated"},
        {"Claude message update is invalid","anthropic_message_update_invalid"},
        {"Claude terminal update has active text block","anthropic_terminal_text_block_active"},
        {"Claude terminal update has active tool block","anthropic_terminal_tool_block_active"},
        {"Claude terminal update has active thinking block","anthropic_terminal_thinking_block_active"},
        {"Claude terminal update has active redacted block","anthropic_terminal_redacted_block_active"},
        {"Claude terminal update has active unknown block","anthropic_terminal_unknown_block_active"},
        {"Model output token limit reached before completing the agent turn","model_output_limit"},
        {"Unsupported Claude stop reason","anthropic_stop_reason_unsupported"},
        {"Incomplete Claude message lifecycle","anthropic_message_lifecycle_incomplete"},
        {"Claude tool stop has no calls","anthropic_tool_stop_without_calls"},
        {"Claude tool calls have incompatible stop reason","anthropic_tool_stop_reason_mismatch"},
        {"Claude receipt exceeds limits","anthropic_receipt_limit_exceeded"},
        {"Claude content follows terminal update","anthropic_content_after_terminal"},
        {"Claude block sequence is invalid","anthropic_block_sequence_invalid"},
        {"Claude content exceeds limits","anthropic_content_limit_exceeded"},
        {"Unsupported Claude tool caller","anthropic_tool_caller_unsupported"},
        {"Invalid Claude tool block","anthropic_tool_block_invalid"},
        {"Claude thinking exceeds limits","anthropic_thinking_limit_exceeded"},
        {"Unsupported Claude content block","anthropic_content_block_unsupported"},
        {"Claude tool input has conflicting initial content","anthropic_tool_input_conflict"},
        {"Claude thinking follows signature","anthropic_thinking_signature_order_invalid"},
        {"Invalid Claude signature delta","anthropic_signature_delta_invalid"},
        {"Unsupported Claude block delta","anthropic_block_delta_unsupported"},
        {"Unsupported Claude stream event","anthropic_stream_event_unsupported"},
        {"Claude SSE event name exceeds limits","anthropic_event_name_too_long"},
        {"Claude stream is invalid","anthropic_stream_invalid"},
        {"Invalid Claude JSON event","anthropic_json_event_invalid"},
        {"Incomplete Claude stream","anthropic_stream_incomplete"},
        {"Incomplete or invalid model stream","chat_stream_incomplete"},
        {"Tool finish without tool calls","chat_tool_finish_without_calls"},
        {"Incomplete or duplicate model tool identity","chat_tool_identity_invalid"},
        {"Tool arguments must be a JSON object","chat_tool_arguments_not_object"},
        {"Tool calls with an inconsistent finish reason","chat_tool_finish_reason_mismatch"},
        {"Model data after end marker","chat_data_after_end"},
        {"Model end marker without a finish reason","chat_finish_reason_missing"},
        {"Provider returned an invalid or error event","chat_provider_error_event"},
        {"Chat event is not an object","chat_event_invalid"},
        {"Chat stream reported an error","chat_stream_error"},
        {"Chat provider truncated a tool call","chat_tool_truncated"},
        {"Chat provider rejected a tool call","chat_tool_invalid"},
        {"Chat provider reported a request timeout","chat_upstream_timeout"},
        {"Chat provider reported an unavailable service","chat_service_unavailable"},
        {"Chat provider reported an upstream failure","chat_upstream_failure"},
        {"Chat provider reported an output limit","chat_output_limit"},
        {"Chat provider reported a protocol error","chat_upstream_protocol_error"},
        {"Chat provider reported a rate limit","chat_rate_limit"},
        {"Chat provider reported insufficient quota","chat_quota_exhausted"},
        {"Chat provider reported a concurrency limit","chat_concurrency_limit"},
        {"Chat provider rejected the API key","chat_authentication"},
        {"Chat provider reported an unavailable model","chat_model_unavailable"},
        {"Chat provider reported a context limit","chat_context_limit"},
        {"Invalid or unavailable text action","chat_action_unavailable"},
        {"Provider requested a tool outside this request","chat_action_unavailable"},
        {"Model requested an unavailable tool","chat_action_unavailable"},
        {"Unexpected action fields","chat_action_fields_invalid"},
        {"Invalid action line","chat_action_fields_invalid"},
        {"Malformed text action","chat_action_fields_invalid"},
        {"Empty text action response","chat_content_missing"},
        {"Unknown or ambiguous action field","chat_action_field_ambiguous"},
        {"Unexpected argument vector","chat_action_arguments_invalid"},
        {"Invalid DeepSeek usage","deepseek_usage_invalid"},
        {"Invalid DeepSeek terminal usage lifecycle","deepseek_usage_lifecycle"},
        {"DeepSeek terminal usage is missing","deepseek_usage_missing"},
        {"Invalid DeepSeek chunk identity","deepseek_chunk_identity"},
        {"Unsupported DeepSeek delta","deepseek_delta_unsupported"},
        {"DeepSeek thinking continuation is missing","deepseek_continuation_missing"},
        {"DeepSeek continuation exceeds limits","deepseek_continuation_limit"},
        {"Invalid model usage","chat_usage_invalid"},
        {"Invalid review choice","chat_review_choice_invalid"},
        {"Invalid model token count","chat_usage_invalid"},
        {"Choice data after its finish reason","chat_data_after_finish"},
        {"Tool identity changed","chat_tool_identity_changed"},
        {"Unsupported model finish reason","chat_finish_reason_unsupported"},
        {"Model did not produce a complete supported turn","model_turn_incomplete"}})
        if(message==text)return code;
    // Never persist provider exception text as a UI diagnostic. Preserve the
    // detailed allowlist above, but make unknown validation failures visible
    // as a stable, content-free category instead of an unclassified run error.
    return "model_response_invalid";
}
namespace {
using Json=nlohmann::json;
constexpr std::size_t max_line=1024*1024,max_event=4*1024*1024,max_stream=64*1024*1024,max_value=4*1024*1024;
Json protocol_json(const std::string& source) {
    std::vector<std::set<std::string>> fields;
    return Json::parse(source,[&](int depth,Json::parse_event_t event,Json& value) {
        if(depth>64) throw ModelProtocolError("Model JSON nesting exceeds configured limits");
        if(event==Json::parse_event_t::object_start) fields.emplace_back();
        else if(event==Json::parse_event_t::object_end) fields.pop_back();
        else if(event==Json::parse_event_t::key && !fields.back().insert(value.get<std::string>()).second)
            throw ModelProtocolError("Duplicate model JSON field");
        return true;
    });
}
void bounded_append(std::string& target,std::string_view value,std::size_t limit) {
    if(value.size()>limit-target.size()) throw ModelProtocolError("Model stream exceeds configured limits");
    target.append(value);
}
Json deepseek_usage(const Json& value){
    if(!value.is_object()||value.dump().size()>4096)throw ModelProtocolError("Invalid DeepSeek usage");
    const std::set<std::string> scalar={"prompt_tokens","completion_tokens","total_tokens","prompt_cache_hit_tokens","prompt_cache_miss_tokens"};
    const auto count=[](const Json& number){
        if(!number.is_number_integer()||number<0||number>9007199254740991LL)
            throw ModelProtocolError("Invalid DeepSeek usage");
    };
    for(const auto& [key,number]:value.items()){
        if(scalar.contains(key)){count(number);continue;}
        const bool completion_detail=key=="completion_tokens_details";
        if((!completion_detail&&key!="prompt_tokens_details")||!number.is_object())
            throw ModelProtocolError("Invalid DeepSeek usage");
        for(const auto& [field,n]:number.items()){
            if(completion_detail ? (field!="reasoning_tokens"&&field!="safety_tokens") : field!="cached_tokens")
                throw ModelProtocolError("Invalid DeepSeek usage");
            count(n);
        }
    }
    for(const auto* key:{"prompt_tokens","completion_tokens","total_tokens"})if(!value.contains(key))throw ModelProtocolError("Invalid DeepSeek usage");
    const auto prompt=value.at("prompt_tokens").get<std::int64_t>(),completion=value.at("completion_tokens").get<std::int64_t>();
    if(value.at("total_tokens").get<std::int64_t>()!=prompt+completion)throw ModelProtocolError("Invalid DeepSeek usage");
    for(const auto* key:{"prompt_cache_hit_tokens","prompt_cache_miss_tokens"})
        if(value.contains(key)&&value.at(key).get<std::int64_t>()>prompt)throw ModelProtocolError("Invalid DeepSeek usage");
    if(value.contains("prompt_cache_hit_tokens")&&value.contains("prompt_cache_miss_tokens")&&
        value.at("prompt_cache_hit_tokens").get<std::int64_t>()+value.at("prompt_cache_miss_tokens").get<std::int64_t>()!=prompt)
        throw ModelProtocolError("Invalid DeepSeek usage");
    if(value.contains("prompt_tokens_details")&&value.at("prompt_tokens_details").contains("cached_tokens")){
        const auto cached=value.at("prompt_tokens_details").at("cached_tokens").get<std::int64_t>();
        if(cached>prompt||(value.contains("prompt_cache_hit_tokens")&&value.at("prompt_cache_hit_tokens")!=cached))throw ModelProtocolError("Invalid DeepSeek usage");
    }
    if(value.contains("completion_tokens_details")){
        for(const auto& detail:value.at("completion_tokens_details"))
            if(detail.get<std::int64_t>()>completion)throw ModelProtocolError("Invalid DeepSeek usage");
    }
    return value;
}
std::string optional_string(const Json& object,const char* key) {
    if(!object.contains(key) || object[key].is_null()) return {};
    if(!object[key].is_string()) throw ModelProtocolError("Invalid model string field");
    return object[key].get<std::string>();
}
}
struct ChatCompletionStream::Impl {
    Sink sink;
    ChatDialect dialect;
    std::string expected_model,reasoning;
    bool has_reasoning=false,reasoning_seen=false,has_usage=false;
    bool content_field=false, null_content=false, auxiliary_output=false, message_field=false;
    ModelCompletion completion;
    std::map<int,ModelToolCall> calls;
    std::string line,data,response_id,model;
    std::size_t total=0;
    bool skip_lf=false,first_line=true,has_data=false,done=false,finished=false,failed=false;
    explicit Impl(Sink callback,ChatDialect selected,std::string expected):sink(std::move(callback)),dialect(selected),expected_model(std::move(expected)) {
        if(!sink) throw std::invalid_argument("Model event sink is required");
        if(dialect!=ChatDialect::openai&&dialect!=ChatDialect::deepseek&&dialect!=ChatDialect::mistral)throw std::invalid_argument("Invalid chat dialect");
        if(dialect==ChatDialect::deepseek&&(expected_model.empty()||expected_model.size()>512||expected_model.find('\0')!=std::string::npos))
            throw std::invalid_argument("DeepSeek stream requires an exact model binding");
    }
    void emit(const std::string& kind,const Json& value) {sink({kind,value.dump()});}
    void validate_calls() {
        std::set<std::string> identities;
        if(completion.finish_reason=="tool_calls" && calls.empty()) throw ModelProtocolError("Tool finish without tool calls");
        for(const auto& [index,call]:calls) {
            (void)index;
            if(call.id.empty() || call.id.size()>256 || call.name.empty() || call.name.size()>256 || !identities.insert(call.id).second)
                throw ModelProtocolError("Incomplete or duplicate model tool identity");
            if(completion.finish_reason=="tool_calls") {
                const auto arguments=protocol_json(call.arguments_json);
                if(!arguments.is_object()) throw ModelProtocolError("Tool arguments must be a JSON object");
            }
        }
        if(!calls.empty() && completion.finish_reason=="stop") throw ModelProtocolError("Tool calls with an inconsistent finish reason");
    }
    void chunk(const std::string& value) {
        if(done) throw ModelProtocolError("Model data after end marker");
        if(value=="[DONE]") {
            if(!finished) throw ModelProtocolError("Model end marker without a finish reason");
            validate_calls();
            if(dialect==ChatDialect::deepseek){
                if(!has_usage)throw ModelProtocolError("DeepSeek terminal usage is missing");
                Json message={{"role","assistant"},{"content",completion.content}};
                if(reasoning_seen)message["reasoning_content"]=has_reasoning?Json(reasoning):Json(nullptr);
                if(completion.finish_reason=="tool_calls"){
                    message["tool_calls"]=Json::array();
                    for(const auto& [index,call]:calls){(void)index;message["tool_calls"].push_back({{"id",call.id},{"type","function"},{"function",{{"name",call.name},{"arguments",call.arguments_json}}}});}
                }
                completion.provider_items_json=Json::array({{{"type","deepseek_assistant"},{"model",model},{"message",std::move(message)}}}).dump();
                if(completion.provider_items_json.size()>max_value)throw ModelProtocolError("DeepSeek continuation exceeds limits");
            }
            done=true;emit("model.done",Json::object());return;
        }
        const auto object=protocol_json(value);
        if(!object.is_object()) throw ModelProtocolError("Chat event is not an object");
        if(object.contains("error")){
            // A provider can report failure after sending HTTP 200 and partial
            // tool deltas. Reject the whole turn before processing any choices.
            const auto& error=object.at("error");
            if(error.is_object() && error.contains("code")){
                const auto& code=error.at("code");
                if(code=="tool_call_truncated")throw ModelProtocolError("Chat provider truncated a tool call");
                if(code=="invalid_tool_call")throw ModelProtocolError("Chat provider rejected a tool call");
                if(code=="request_timeout")throw ModelProtocolError("Chat provider reported a request timeout");
                if(code=="service_unavailable")throw ModelProtocolError("Chat provider reported an unavailable service");
                if(code=="provider_error")throw ModelProtocolError("Chat provider reported an upstream failure");
                if(code=="output_length_exceeded")throw ModelProtocolError("Chat provider reported an output limit");
                if(code=="provider_protocol_error")throw ModelProtocolError("Chat provider reported a protocol error");
                if(code=="insufficient_quota")throw ModelProtocolError("Chat provider reported insufficient quota");
                if(code=="concurrency_limit_exceeded")throw ModelProtocolError("Chat provider reported a concurrency limit");
                if(code=="invalid_api_key")throw ModelProtocolError("Chat provider rejected the API key");
                if(code=="model_unavailable")throw ModelProtocolError("Chat provider reported an unavailable model");
                if(code=="context_length_exceeded")throw ModelProtocolError("Chat provider reported a context limit");
                if(code=="rate_limit_exceeded")throw ModelProtocolError("Chat provider reported a rate limit");
            }
            throw ModelProtocolError("Chat stream reported an error");
        }
        if(dialect==ChatDialect::deepseek){
            if(finished||object.value("object",std::string{})!="chat.completion.chunk"||
                optional_string(object,"id").empty()||optional_string(object,"id").size()>256||optional_string(object,"model")!=expected_model)
                throw ModelProtocolError("Invalid DeepSeek chunk identity");
        }
        for(auto pair:{std::pair{"id",&response_id},std::pair{"model",&model}}) {
            const auto current=optional_string(object,pair.first);
            if(!current.empty()) {
                if(!pair.second->empty() && current!=*pair.second) throw ModelProtocolError("Model response identity changed");
                *pair.second=current;
            }
        }
        Json pending_usage=nullptr;
        if(dialect==ChatDialect::deepseek&&object.contains("usage")&&!object["usage"].is_null()){
            pending_usage=deepseek_usage(object["usage"]);
        }else if(object.contains("usage") && !object["usage"].is_null()) {
            if(!object["usage"].is_object()) throw ModelProtocolError("Invalid model usage");
            for(const auto* key:{"prompt_tokens","completion_tokens","total_tokens"}) {
                if(object["usage"].contains(key) && (!object["usage"][key].is_number_integer() || object["usage"][key]<0))
                    throw ModelProtocolError("Invalid model token count");
            }
            completion.usage_json=object["usage"].dump();emit("model.usage",object["usage"]);
        }
        if(!object.contains("choices") || !object["choices"].is_array()) throw ModelProtocolError("Missing model choices");
        if(dialect==ChatDialect::deepseek&&(object["choices"].size()!=1||
            (!pending_usage.is_null()&&optional_string(object["choices"][0],"finish_reason").empty())))
            throw ModelProtocolError("Invalid DeepSeek terminal usage lifecycle");
        for(const auto& choice:object["choices"]) {
            if(!choice.is_object() || !choice.contains("index") || !choice["index"].is_number_integer() || choice["index"]!=0)
                throw ModelProtocolError("This request supports one completion choice");
            if(finished) throw ModelProtocolError("Choice data after its finish reason");
            const auto delta=choice.value("delta",Json::object());
            if(!delta.is_object()) throw ModelProtocolError("Invalid model delta");
            if(dialect==ChatDialect::openai){
                null_content|=delta.contains("content")&&delta.at("content").is_null();
                content_field|=delta.contains("content")&&!delta.at("content").is_null();
                message_field|=choice.contains("message")&&!choice.at("message").is_null();
                for(const char* key:{"reasoning","reasoning_content"}){
                    const auto field=delta.find(key);
                    if(field!=delta.end()&&field->is_string()&&!field->get_ref<const std::string&>().empty())
                        auxiliary_output=true;
                }
            }
            const auto role=optional_string(delta,"role");
            if(!role.empty() && role!="assistant") throw ModelProtocolError("Invalid model response role");
            if(dialect==ChatDialect::deepseek){
                for(const auto& [key,field]:delta.items()){
                    (void)field;if(key!="role"&&key!="content"&&key!="tool_calls"&&key!="reasoning_content")throw ModelProtocolError("Unsupported DeepSeek delta");
                }
                if(delta.contains("reasoning_content"))reasoning_seen=true;
                if(delta.contains("reasoning_content")&&!delta.at("reasoning_content").is_null()){
                    const auto text=optional_string(delta,"reasoning_content");has_reasoning=true;
                    bounded_append(reasoning,text,max_value);if(!text.empty())emit("model.reasoning",{{"text",text}});
                }
            }
            for(auto pair:{std::pair{"content",&completion.content},std::pair{"refusal",&completion.refusal}}) {
                const auto text=optional_string(delta,pair.first);
                if(!text.empty()) {bounded_append(*pair.second,text,max_value);emit(pair.first==std::string_view("content")?"model.text":"model.refusal",{{"text",text}});}
            }
            if(delta.contains("tool_calls") && !delta["tool_calls"].is_null()) {
                if(!delta["tool_calls"].is_array()) throw ModelProtocolError("Invalid model tool delta");
                for(const auto& tool:delta["tool_calls"]) {
                    if(!tool.is_object() || !tool.contains("index") || !tool["index"].is_number_integer()) throw ModelProtocolError("Missing tool index");
                    const auto number=tool["index"].get<std::int64_t>();
                    if(number<0 || number>=64) throw ModelProtocolError("Tool index exceeds configured limits");
                    const auto type=optional_string(tool,"type");
                    if(!type.empty() && type!="function") throw ModelProtocolError("Unsupported tool type");
                    auto& call=calls[static_cast<int>(number)];
                    const auto id=optional_string(tool,"id");
                    if(!id.empty()) {
                        if(!call.id.empty() && call.id!=id) throw ModelProtocolError("Tool identity changed");call.id=id;
                    }
                    const auto function=tool.value("function",Json::object());
                    if(!function.is_object()) throw ModelProtocolError("Invalid tool function");
                    const auto name=optional_string(function,"name"),arguments=optional_string(function,"arguments");
                    bounded_append(call.name,name,256);bounded_append(call.arguments_json,arguments,max_value);
                    emit("model.tool_delta",{{"index",number},{"id",id},{"name",name},{"arguments",arguments}});
                }
            }
            // Preserve extensions such as provider reasoning for provider-specific
            // continuation; never silently turn them into ordinary answer text.
            auto extensions=delta;
            for(const auto* key:{"role","content","refusal","tool_calls"}) extensions.erase(key);
            if(dialect==ChatDialect::deepseek)extensions.erase("reasoning_content");
            if(!extensions.empty()) emit("model.extension",extensions);
            const auto reason=optional_string(choice,"finish_reason");
            if(!reason.empty()) {
                if(reason!="stop" && reason!="tool_calls" && reason!="length" && reason!="content_filter")
                    throw ModelProtocolError("Unsupported model finish reason");
                completion.finish_reason=reason;finished=true;
                Json finish={{"reason",reason}};
                if(dialect==ChatDialect::openai&&reason=="stop"&&calls.empty()&&completion.refusal.empty()&&
                   completion.content.find_first_not_of(" \r\n\t")==std::string::npos)
                    finish["empty_reply"]={{"content_field",content_field},{"auxiliary_output",auxiliary_output},{"message_field",message_field},
                        {"content_state",!completion.content.empty()?"whitespace":content_field?"empty":null_content?"null":"missing"}};
                emit("model.finish",finish);
            }
        }
        if(dialect==ChatDialect::deepseek&&!pending_usage.is_null()){
            if(!finished||has_usage)throw ModelProtocolError("Invalid DeepSeek terminal usage lifecycle");
            completion.usage_json=pending_usage.dump();has_usage=true;emit("model.usage",pending_usage);
        }
    }
    void end_line() {
        if(first_line) {
            if(line.starts_with("\xef\xbb\xbf")) line.erase(0,3);
            first_line=false;
        }
        if(line.empty()) {
            if(has_data) {
                if(!data.empty()) data.pop_back();
                chunk(data);data.clear();has_data=false;
            }
        } else if(line[0]!=':') {
            const auto colon=line.find(':');const auto field=line.substr(0,colon);
            auto value=colon==std::string::npos?std::string_view{}:std::string_view(line).substr(colon+1);
            if(value.starts_with(' ')) value.remove_prefix(1);
            if(field=="data") {bounded_append(data,value,max_event);bounded_append(data,"\n",max_event);has_data=true;}
        }
        line.clear();
    }
    void feed(std::string_view bytes) {
        if(failed) throw ModelProtocolError("Model stream is invalid");
        if(bytes.size()>max_stream-total) throw ModelProtocolError("Model stream exceeds configured limits");
        total+=bytes.size();
        for(char c:bytes) {
            if(skip_lf) {skip_lf=false;if(c=='\n') continue;}
            if(c=='\r') {end_line();skip_lf=true;}
            else if(c=='\n') end_line();
            else bounded_append(line,std::string_view(&c,1),max_line);
        }
    }
};
ChatCompletionStream::ChatCompletionStream(Sink sink,ChatDialect dialect,std::string expected_model):impl_(std::make_unique<Impl>(std::move(sink),dialect,std::move(expected_model))) {}
ChatCompletionStream::~ChatCompletionStream()=default;
void ChatCompletionStream::feed(std::string_view bytes) {
    try {impl_->feed(bytes);}
    catch(const Json::exception&) {impl_->failed=true;throw ModelProtocolError("Invalid provider JSON event");}
    catch(...) {impl_->failed=true;throw;}
}
std::string_view ChatCompletionStream::unfinished_text() const {
    const auto& s=*impl_;
    if(s.failed || s.finished || s.done || !s.calls.empty() || !s.completion.refusal.empty() ||
       s.dialect!=ChatDialect::openai || s.has_usage) return {};
    return s.completion.content;
}
ModelCompletion ChatCompletionStream::finish() {
    if(impl_->failed || !impl_->done || !impl_->line.empty() || impl_->has_data) throw ModelProtocolError("Incomplete or invalid model stream");
    auto result=impl_->completion;
    // Truncated/filtered tool fragments are not executable calls.
    if(result.finish_reason=="tool_calls") for(const auto& [index,call]:impl_->calls) {(void)index;result.tool_calls.push_back(call);}
    return result;
}
}

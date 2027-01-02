#include "session_goal.hpp"
#include "source_review.hpp"
#include "agentflow/agent_length_recovery.hpp"
#include "agentflow/draft_progress.hpp"
#include "agentflow/agent_worker_model_host.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/deepseek_provider.hpp"
#include "agentflow/gemini_history.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <exception>
#include <iterator>

namespace agentflow {
namespace {
using Json=nlohmann::json;
std::string wire_name(ProviderWire wire){switch(wire){case ProviderWire::chat_completions:return "chat-completions";case ProviderWire::responses:return "responses";case ProviderWire::anthropic_messages:return "anthropic-messages";case ProviderWire::gemini_generate_content:return "gemini-generate-content";}throw std::invalid_argument("Unsupported worker model wire");}
// Keep the first inspection available. After an empty answer, the owner must
// still confirm that no plan exists before we omit the same lookup.
std::optional<ModelRequest> after_empty_plan_inspection(const ChatProviderConfig& provider,const ModelRequest& request){
    if(!provider.omit_plan_revision)return {};
    const auto result=std::find_if(request.messages.rbegin(),request.messages.rend(),
        [](const auto& message){return message.role!=MessageRole::system;});
    if(result==request.messages.rend()||result->role!=MessageRole::tool||result->content.size()>128||
       result->provider_items_json!="[]"||!result->refusal.empty())return {};
    const auto assistant=std::next(result);
    if(assistant==request.messages.rend()||assistant->role!=MessageRole::assistant||assistant->tool_calls.size()!=1||
       assistant->provider_items_json!="[]"||!assistant->refusal.empty())return {};
    const auto& call=assistant->tool_calls.front();
    if(call.name!="inspect_plan"||call.id!=result->tool_call_id||
       Json::parse(call.arguments_json,nullptr,false)!=Json::object())return {};
    if(Json::parse(result->content,nullptr,false)!=Json{{"source","native_dynamic_plan"},{"plan",nullptr}})return {};
    const auto tool=std::find_if(request.tools.begin(),request.tools.end(),
        [](const auto& definition){return definition.name=="inspect_plan";});
    if(tool==request.tools.end())return {};
    auto projected=request;
    projected.tools.erase(projected.tools.begin()+std::distance(request.tools.begin(),tool));
    return projected;
}
std::string request_bytes(const ChatProviderConfig& config,const ModelRequest& input){
    const auto request=project_provider_history(config,input);
    if(config.chat_dialect!=ChatDialect::openai&&((config.chat_dialect!=ChatDialect::deepseek&&config.chat_dialect!=ChatDialect::mistral)||config.wire!=ProviderWire::chat_completions))throw std::invalid_argument("Invalid worker model dialect");
    switch(config.wire){
    case ProviderWire::chat_completions:return config.chat_dialect==ChatDialect::deepseek?serialize_deepseek_request(config,request):config.chat_dialect==ChatDialect::mistral?serialize_mistral_request(config,request):serialize_chat_request(config,request);
    case ProviderWire::responses:return serialize_responses_request(config,request);
    case ProviderWire::anthropic_messages:return serialize_anthropic_request(config,request);
    case ProviderWire::gemini_generate_content:
        if(config.reasoning_effort||(request.include_usage&&config.stream_usage!=Capability::supported)||(request.max_output_tokens&&config.output_limit!=Capability::supported))throw std::invalid_argument("Unsupported worker Gemini controls");
        return serialize_gemini_request(gemini_model_request(request,config.tools));
    }throw std::invalid_argument("Unsupported worker model wire");
}

}
AgentWorkerModelHost::AgentWorkerModelHost(PersistenceService& store,AgentWorkerLeaseSpec lease,ChatProviderConfig provider,
    std::vector<ModelToolDefinition> tools,AgentWorkerModelPolicy policy,std::shared_ptr<AgentModelGateway> gateway,std::chrono::steady_clock::time_point deadline,std::stop_token owner_cancel)
    :store_(store),lease_(std::move(lease)),provider_(std::move(provider)),tools_(std::move(tools)),policy_(std::move(policy)),gateway_(std::move(gateway)),deadline_(deadline),owner_cancel_(owner_cancel){
    if(!gateway_)throw std::invalid_argument("Worker model host requires its captured backend gateway");const auto identity=Json::parse(lease_.provider_identity_json);
    if(bool(policy_.request_context)!=bool(policy_.admit_context))throw std::invalid_argument("Worker request context requires paired backend preview and admission");
    if(policy_.try_chat_input_recovery&&(!policy_.request_context||!policy_.rebuild_context||policy_.reject_context))
        throw std::invalid_argument("Chat input recovery requires its own backend request context");
    if(identity.at("model_id")!=provider_.model||identity.at("wire")!=wire_name(provider_.wire))throw Conflict("Worker provider differs from captured admission");
    if(!policy_.assistant_provider_context_json.empty()&&Json::parse(policy_.assistant_provider_context_json)!=identity)throw Conflict("Worker assistant context differs from captured admission");
    const auto saved=store_.agent_worker_lease(lease_.generation).get();if(saved.state!="active"||saved.spec!=lease_)throw Conflict("Worker model host has no exact captured lease");
}
AgentWorkerModelAdmission AgentWorkerModelHost::admission(std::stop_token cancel){
    std::unique_lock lock(invocation_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Worker model owner is busy");
    const auto check=[&]{if(owner_cancel_.stop_requested()||cancel.stop_requested())throw TransportCancelled("Worker model admission cancelled");if(std::chrono::steady_clock::now()>=deadline_)throw TransportTimeout("Worker model admission deadline elapsed");};check();
    (void)store_.read_agent_worker_journal(lease_,{AgentWorkerJournalReadKind::run,lease_.owner_run_id}).get();check();
    AgentWorkerModelAdmission result;result.model_id=provider_.model;result.wire=provider_.wire;result.tools=provider_.tools;result.stream_usage=provider_.stream_usage;result.output_limit=provider_.output_limit;result.reasoning=provider_.reasoning;result.reasoning_effort=provider_.reasoning_effort;result.chat_dialect=provider_.chat_dialect;result.include_usage=policy_.include_usage;result.max_output_tokens=policy_.max_output_tokens;result.owned_request_window=bool(policy_.request_context);return result;
}
ModelRequest AgentWorkerModelHost::prepare_request(std::stop_token cancel){
    std::unique_lock lock(invocation_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Worker model owner is busy");std::stop_source linked;std::stop_callback owner(owner_cancel_,[&]{linked.request_stop();});std::stop_callback caller(cancel,[&]{linked.request_stop();});
    const auto check=[&]{if(linked.stop_requested())throw TransportCancelled("Worker context owner cancelled");if(std::chrono::steady_clock::now()>=deadline_)throw TransportTimeout("Worker context deadline elapsed");};check();
    if(!policy_.request_context)throw Conflict("Worker model owner has no admitted request context");
    (void)store_.read_agent_worker_journal(lease_,{AgentWorkerJournalReadKind::run,lease_.owner_run_id}).get();auto request=policy_.request_context(linked.get_token());check();return request;
}
ModelRequest AgentWorkerModelHost::rebuild_request(const std::string& attempt,const ModelRequest& request,std::stop_token cancel){
    std::unique_lock lock(invocation_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Worker context owner is busy");std::stop_source linked;std::stop_callback owner(owner_cancel_,[&]{linked.request_stop();});std::stop_callback caller(cancel,[&]{linked.request_stop();});
    if(linked.stop_requested())throw TransportCancelled("Worker context rebuild cancelled");if(std::chrono::steady_clock::now()>=deadline_)throw TransportTimeout("Worker context rebuild deadline elapsed");
    if(!policy_.rebuild_context)throw Conflict("Worker context rebuild is unavailable");
    (void)store_.read_agent_worker_journal(lease_,{AgentWorkerJournalReadKind::run,lease_.owner_run_id}).get();
    if(policy_.try_chat_input_recovery){
        const auto prior=store_.agent_worker_model_claim(lease_.root_run_id,attempt).get();
        if(prior.spec.generation!=lease_.generation||prior.spec.owner_run_id!=lease_.owner_run_id||prior.state!="rejected")
            throw Conflict("Chat recovery requires its exact rejected dispatch");
    }
    return policy_.rebuild_context(attempt,request,linked.get_token());
}
ModelCompletion AgentWorkerModelHost::complete(const std::string& attempt,const ModelRequest& request,ChatCompletionStream::Sink sink,std::stop_token cancel){
    std::lock_guard lock(invocation_);std::stop_source linked;std::stop_callback owner(owner_cancel_,[&]{linked.request_stop();});std::stop_callback caller(cancel,[&]{linked.request_stop();});
    auto check=[&]{if(linked.stop_requested())throw TransportCancelled("Worker model owner cancelled");if(std::chrono::steady_clock::now()>=deadline_)throw TransportTimeout("Worker model root deadline elapsed");};check();if(!sink)throw std::invalid_argument("Worker model event sink is required");
    if(request.include_usage!=policy_.include_usage||request.max_output_tokens!=policy_.max_output_tokens)throw Conflict("Worker changed its admitted model controls");
    if(request.recovery_read&&!policy_.request_context)
        throw Conflict("Worker read recovery requires a backend-owned model context");
    if(!policy_.request_context){if(request.tools.size()!=tools_.size())throw Conflict("Worker changed its admitted model tool catalogue");for(std::size_t i=0;i<tools_.size();++i)if(request.tools[i].name!=tools_[i].name||request.tools[i].description!=tools_[i].description||request.tools[i].input_schema_json!=tools_[i].input_schema_json)throw Conflict("Worker changed its admitted model tool catalogue");}
    if(policy_.request_context&&encode_agent_model_request(policy_.request_context(linked.get_token()))!=encode_agent_model_request(request))throw Conflict("Worker request differs from backend guidance or history");
    // Consume read receipts before deciding which tools to offer next.
    if(policy_.request_context&&!request.canonical_window&&!request.recovery_read)
        for(auto it=request.messages.rbegin();it!=request.messages.rend()&&it->role==MessageRole::tool;++it)
            discovery_.delivered_page(it->tool_call_id,it->content);
    auto selected=provider_;
    const auto correction=pending_correction_;
    pending_correction_=Correction::none;
    const bool upstream_retry=correction==Correction::upstream_timeout;
    selected.document_after_empty_stream=correction!=Correction::none&&!upstream_retry;
    selected.retry_after_tool=correction==Correction::invalid_action&&!request.answer_only&&
        !request.recovery_read&&request.unfinished_file.empty()&&request.browser_result_indices.empty()&&
        !request.messages.empty()&&request.messages.back().role==MessageRole::tool&&
        std::any_of(request.tools.begin(),request.tools.end(),[](const auto& t){return t.name=="run_process";});
    selected.omit_plan_revision=policy_.project_plan_revision&&!request.recovery_read&&
        !store_.dynamic_plan_for_owner(lease_.owner_run_id).get();
    auto projected=after_empty_plan_inspection(selected,request);
    if(selected.document_after_empty_stream&&!selected.retry_after_tool){
        if(!projected)projected=request;
        std::string hint=correction==Correction::empty?session_prompts::empty:session_prompts::invalid_action;
        selected.retry_named_action=correction==Correction::trailing_action;
        if(selected.retry_named_action)hint+="\n"+std::string(session_prompts::trailing_action);
        if(correction==Correction::bare_patch)hint+="\n"+std::string(session_prompts::bare_patch);
        if(!projected->messages.empty()&&projected->messages.front().role==MessageRole::system)
            projected->messages.front().content+="\n"+hint;
        else projected->messages.insert(projected->messages.begin(),ModelMessage{MessageRole::system,hint});
    }
    const bool prior_projection=static_cast<bool>(projected)||selected.retry_after_tool;
    bool discovery_paused=false,findings=false;
    selected.review_after_tool=inspection_review_pending_&&supports_empty_stream_recovery(selected,request)&&
        !request.messages.empty()&&request.messages.back().role==MessageRole::tool&&
        !request.answer_only&&!request.recovery_read&&request.unfinished_file.empty()&&
        request.browser_result_indices.empty()&&!request.tools.empty();
    if(length_pending_||inspection_review_pending_||upstream_retry){
        length_pending_=false;
        if(!projected)projected=request;
        const auto hint=inspection_review_pending_?session_prompts::inspection_review:upstream_retry?session_prompts::short_reply:
            incomplete_replies_==2?
            session_prompts::no_progress:
            session_prompts::short_reply;
        if(selected.review_after_tool){
            // Keep the ordinary inspection schema and prefix for the next
            // decision. The adapter appends the hint outside the receipt.
            const auto window=selected.max_input_tokens();
            if(window&&*window>=16384&&*window<=32768)findings=offer_inspection_findings(*projected);
        }else if(!projected->messages.empty()&&projected->messages.front().role==MessageRole::system)
            projected->messages.front().content+="\n"+std::string(hint);
        else projected->messages.insert(projected->messages.begin(),ModelMessage{MessageRole::system,hint});
    }
    // A format correction is still the same decision. Reapply discovery
    // limits to the corrected request without restoring any excluded tools.
    const bool correcting_action=correction==Correction::invalid_action||correction==Correction::trailing_action||
                                 correction==Correction::bare_patch;
    if(policy_.request_context&&(!projected||correcting_action)&&selected.wire==ProviderWire::chat_completions&&
       selected.chat_dialect==ChatDialect::openai&&std::any_of(request.tools.begin(),request.tools.end(),
          [](const auto& t){return t.name=="run_process";})){
        auto candidate=projected?*projected:request;
        discovery_paused=pause_repeated_discovery(candidate,inspection_rounds_);
        // The one-response checkpoint replaces the catalogue and history.
        // Keep that temporary request out of the main conversation cache.
        if(discovery_paused&&inspection_rounds_>=inspection_checkpoint_rounds&&supports_empty_stream_recovery(selected,candidate))
            candidate.preserve_conversation_cache=true;
        if(!discovery_paused&&discovery_.pivot()&&!candidate.canonical_window&&!candidate.recovery_read&&
           !candidate.messages.empty()&&candidate.messages.front().role==MessageRole::system&&
           std::any_of(candidate.tools.begin(),candidate.tools.end(),[](const auto& t){return t.name=="search_files";})&&
           std::erase_if(candidate.tools,[](const auto& t){return t.name=="read_file";})){
            discovery_paused=true;
            candidate.messages.front().content+=session_prompts::overlap;
        }
        if(!discovery_paused&&discovery_.paused()&&!candidate.canonical_window&&!candidate.recovery_read&&
           !candidate.messages.empty()&&candidate.messages.front().role==MessageRole::system&&
           std::any_of(candidate.tools.begin(),candidate.tools.end(),[](const auto& t){return t.name=="read_file";})&&
           std::erase_if(candidate.tools,[](const auto& t){return DiscoveryHistory::broad(t.name);})){
            discovery_paused=true;
            candidate.messages.front().content+=session_prompts::discovery;
        }
        const auto window=selected.max_input_tokens();
        if((!correcting_action||selected.retry_after_tool)&&!discovery_paused&&selected.tools==Capability::supported&&window&&*window>=16384&&*window<=32768)
            findings=offer_inspection_findings(candidate);
        if(discovery_paused||findings)projected=std::move(candidate);
    }
    const bool track_goal=policy_.request_context && lease_.owner_run_id==lease_.root_run_id &&
        session_goal::eligible(request);
    const auto goal=track_goal?session_goal::resolve(request):session_goal::Goal{};
    bool goal_projected=false;
    if(goal.sources.size()>1){
        auto draft=projected?*projected:request;
        if(draft.messages.size()==request.messages.size() &&
           draft.messages[goal.current].role==MessageRole::user &&
           session_goal::project(draft,goal)){
            projected=std::move(draft);
            goal_projected=true;
        }
    }
    const bool reviewing=!pending_source_review_.empty();
    if(reviewing){
        // A separate budgeted model attempt. No tools, no browser action,
        // no untrusted page text or proposed reply in the system message.
        ModelRequest edit;
        edit.include_usage=request.include_usage;
        edit.max_output_tokens=request.max_output_tokens;
        edit.answer_only=true;
        edit.preserve_conversation_cache=true;
        std::string system;
        for(const auto& item:request.messages)
            if(item.role==MessageRole::system)system+=item.content+"\n";
        system+=session_prompts::source_review;
        edit.messages={{MessageRole::system,std::move(system)},{MessageRole::user,pending_source_review_}};
        projected=std::move(edit);
        goal_projected=false;
    }
    const ModelRequest& offered=projected?*projected:request;
    selected.complete_verification_reply=policy_.request_context&&prefer_complete_verification_reply(selected,offered);
    const bool complete_reply=selected.document_after_empty_stream||selected.complete_verification_reply;
    const auto bytes=request_bytes(selected,offered);
    auto binding=selected.retry_after_tool?"tool-correction:"+bytes:complete_reply?"document:"+bytes:bytes;
    if(selected.review_after_tool)binding="inspection-review:"+binding;
    if(offered.preserve_conversation_cache&&!offered.tools.empty())binding="ephemeral:"+binding;
    AgentWorkerModelClaimSpec claim{lease_.generation,lease_.root_run_id,lease_.owner_run_id,attempt,context_digest(binding)};
    check();store_.claim_agent_worker_model(claim).get();
    ModelCompletion response;const auto started=std::chrono::steady_clock::now();std::optional<std::int64_t> first_token;
    std::optional<bool> independent_request_deadline;
    bool visible_output=false;
    bool rejected_proposal=false,explicit_empty=false,provider_rejected_request=false,model_output_seen=false;
    bool trailing_proposal=false,bare_patch=false;
    try{
        check();
        if(policy_.admit_context)policy_.admit_context(attempt,request,linked.get_token());
        check();
        const auto remaining=std::chrono::duration_cast<std::chrono::milliseconds>(deadline_-std::chrono::steady_clock::now());
        if(remaining.count()<1)throw TransportTimeout("Worker model root deadline elapsed");
        selected.deadline=std::min(selected.deadline,remaining);
        selected.idle_timeout=std::min(selected.idle_timeout,selected.deadline);
        // A generic gateway timeout needs a strictly earlier request deadline.
        // A typed WinHTTP operation timeout can also arrive under a root-clipped cap.
        if(policy_.request_context&&lease_.owner_run_id==lease_.root_run_id){
            if(track_goal && !goal.sources.empty()){
                // Persist references only. The session journal owns the actual
                // user text and receipts, including failed or uncertain results.
                Json sources=Json::array();
                for(const auto index:goal.sources)
                    sources.push_back(context_digest(request.messages[index].content));
                store_.append_event(lease_.owner_run_id,"agent.goal_progress",
                    Json{{"attempt_id",attempt},{"resolution","model"},
                         {"user_sources",sources},{"user_message",context_digest(request.messages[goal.current].content)},
                         {"receipt_count",goal.evidence.size()},{"last_call_id",goal.evidence.empty()?"":goal.evidence.back()},
                         {"conversation_guidance",goal_projected}}.dump()).get();
            }
            const auto wall=store_.root_budget(lease_.root_run_id).get().spec.wall_limit_ms;
            store_.append_event(lease_.owner_run_id,"agent.model_call_limits",
                Json{{"attempt_id",attempt},{"remaining_ms",remaining.count()},{"run_ms",wall},
                     {"deadline_ms",selected.deadline.count()},{"idle_ms",selected.idle_timeout.count()},
                     {"response_format",complete_reply?"json":"stream"}}.dump()).get();
            check();
        }
        independent_request_deadline=selected.deadline<remaining;
        response=gateway_->complete(selected,offered,[&](const ModelEvent& event){
            check();
            const bool content=event.kind=="model.text"||event.kind=="model.refusal"||event.kind=="model.tool_delta"||event.kind=="model.reasoning";
            if(content&&!first_token)first_token=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now()-started).count();
            // A withheld draft reports first-token timing but exposes no
            // proposed action. Preserve that timing without treating the
            // exact registered marker as a partial answer.
            visible_output|=content&&!(event.kind=="model.text"&&draft_progress::known(event.json));
            model_output_seen|=content||event.kind=="model.finish"||event.kind=="model.usage"||event.kind=="model.done";
            if(event.kind=="agent.invalid_proposal"){
                const auto info=Json::parse(event.json,nullptr,false);
                rejected_proposal=info.is_object()&&info.size()==2&&info.contains("shape")&&
                    info["shape"].is_string()&&info.contains("transport")&&info["transport"]=="stream";
                trailing_proposal=rejected_proposal&&info["shape"]=="trailing_content";
                bare_patch=rejected_proposal&&info["shape"]=="bare_patch";
            }
            if(event.kind=="agent.empty_stream"){
                explicit_empty=Json::parse(event.json,nullptr,false)==Json{{"content_field",true},{"content_state","empty"},
                    {"message_field",false},{"auxiliary_output",false}};
            }
            if(event.kind=="model.http_response"){
                const auto receipt=Json::parse(event.json,nullptr,false);
                // Status-only diagnostics do not prove a correlated rejection.
                provider_rejected_request=receipt.is_object()&&receipt.contains("status")&&receipt["status"]==400&&
                    receipt.contains("request_id")&&receipt["request_id"].is_string()&&
                    !receipt["request_id"].get_ref<const std::string&>().empty();
            }
            store_.record_agent_worker_model_event(claim,event.kind,event.json).get();
            if(event.kind.starts_with("model."))sink(event);
        },linked.get_token());
        if(reviewing && !response.tool_calls.empty())throw ModelProtocolError("Source review cannot call tools");
        if(findings&&!reviewing)collect_inspection_findings(response);
        if(discovery_paused&&std::any_of(response.tool_calls.begin(),response.tool_calls.end(),[&](const auto& call){
            return std::none_of(offered.tools.begin(),offered.tools.end(),[&](const auto& t){return t.name==call.name;});
        }))throw ModelProtocolError("Model requested a tool not offered on this turn");
        if(prior_projection&&std::any_of(response.tool_calls.begin(),response.tool_calls.end(),
            [](const auto& call){return call.name=="inspect_plan";}))
            throw ModelProtocolError("Model repeated an unavailable empty plan inspection");
        validate_model_recovery_read(request,response);
        if(policy_.validate_completion)policy_.validate_completion(request,response);
    }catch(...){const auto failure=std::current_exception();AgentWorkerModelFailure code=AgentWorkerModelFailure::dispatch_error;
        std::optional<TransportTimeoutDetails> timeout;
        std::optional<ProviderInputLimitDetails> input_limit_details;
        std::optional<ProviderAvailability> availability;
        try{std::rethrow_exception(failure);}
        catch(const TransportCancelled&){code=std::chrono::steady_clock::now()>=deadline_?AgentWorkerModelFailure::deadline:AgentWorkerModelFailure::cancelled;}
        catch(const AgentWorkerAuthorityCancelled&){code=AgentWorkerModelFailure::cancelled;}
        catch(const TransportTimeout& error){
            const bool native_operation=error.details.source==TransportTimeoutSource::native_operation;
            code=AgentWorkerModelFailure::deadline;
            if(independent_request_deadline&&(*independent_request_deadline||native_operation)&&
                !linked.stop_requested()&&std::chrono::steady_clock::now()<deadline_){
                code=AgentWorkerModelFailure::provider_request_timeout;
                if(error.details.source!=TransportTimeoutSource::unspecified&&error.details.phase!=TransportTimeoutPhase::unspecified)
                    timeout=error.details;
                // Never replay a partial response, a tool, or a root-clipped call.
                if(timeout && *independent_request_deadline && policy_.request_context &&
                   timeout->phase==TransportTimeoutPhase::response_headers && !model_output_seen &&
                   !request.canonical_window && !request.recovery_read && !selected.document_after_empty_stream &&
                   deadline_-std::chrono::steady_clock::now()>=std::chrono::minutes(1))
                    code=AgentWorkerModelFailure::recoverable_header_timeout;
            }
        }
        catch(const AgentWorkerAuthorityExpired&){code=AgentWorkerModelFailure::deadline;}
        catch(const ProviderHttpError& error){
            if(error.status==429||error.status==503){
                const bool known=error.status==429?(error.code=="rate_limit_exceeded"||error.code=="concurrency_limit_exceeded"||error.code=="insufficient_quota")
                    :(error.code=="model_unavailable"||error.code=="service_unavailable");
                availability=ProviderAvailability{error.status,known?error.code:std::string{},error.retry_at_ms};
            }
            const bool input_limit=error.status==400&&error.code=="context_length_exceeded";
            code=input_limit?AgentWorkerModelFailure::provider_input_limit:AgentWorkerModelFailure::provider_failure;
            if(error.status==501&&error.code=="unsupported_capability")
                code=AgentWorkerModelFailure::provider_unsupported_capability;
            if(input_limit&&!first_token&&!linked.stop_requested()&&policy_.reject_context){
                try{if(policy_.reject_context(attempt,request,std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now()-started).count(),linked.get_token()))code=AgentWorkerModelFailure::context_overflow;}
                catch(...){throw AgentWorkerModelOutcomeUnrecorded("Context rejection proof could not be recorded");}
            }
            if(code==AgentWorkerModelFailure::provider_input_limit){
                input_limit_details=error.input_limit;
                if(provider_rejected_request&&!model_output_seen&&!linked.stop_requested()&&policy_.try_chat_input_recovery&&
                   input_limit_details&&input_limit_details->valid()&&input_limit_details->max_input_tokens<=4096){
                    try{
                        const auto retry=policy_.try_chat_input_recovery(attempt,request,*input_limit_details,linked.get_token());
                        if(retry&&!linked.stop_requested()&&std::chrono::steady_clock::now()<deadline_){
                            const auto retry_projection=after_empty_plan_inspection(selected,*retry);
                            if(request_bytes(selected,retry_projection?*retry_projection:*retry).size()<bytes.size())
                                code=AgentWorkerModelFailure::recoverable_chat_input_limit;
                        }
                    }catch(const std::exception&){
                        // Projection is optional; preserve the definitive provider error.
                    }
                }
            }
        }
        catch(const ModelProtocolError& error){
            code=AgentWorkerModelFailure::provider_failure;
            // A terminal provider timeout in an otherwise empty HTTP 200
            // stream is distinct from a broken or stalled socket. The store
            // must also prove the exact request, status, body and error.
            if(model_protocol_diagnostic(error)=="chat_upstream_timeout"&&
               !model_output_seen&&independent_request_deadline.value_or(false)&&
               policy_.request_context&&!request.canonical_window&&!request.recovery_read&&
               !selected.document_after_empty_stream&&!reviewing&&!linked.stop_requested()&&
               supports_empty_stream_recovery(selected,offered)&&
               deadline_-std::chrono::steady_clock::now()>=std::chrono::minutes(1))
                code=AgentWorkerModelFailure::recoverable_upstream_timeout;
            if(explicit_empty&&!first_token&&!request.recovery_read&&!selected.document_after_empty_stream&&
               policy_.request_context&&supports_empty_stream_recovery(selected,offered)&&
               model_protocol_diagnostic(error)=="chat_content_missing"&&!linked.stop_requested()&&
               std::chrono::steady_clock::now()<deadline_)
                code=AgentWorkerModelFailure::recoverable_empty_stream;
            if(!visible_output&&!request.recovery_read&&!selected.document_after_empty_stream&&
               policy_.request_context&&supports_empty_stream_recovery(selected,offered)&&
               (rejected_proposal||model_protocol_diagnostic(error)=="chat_review_choice_invalid"||
                model_protocol_diagnostic(error)=="chat_action_arguments_invalid"||
                model_protocol_diagnostic(error)=="chat_action_unavailable")&&!linked.stop_requested()&&
               std::chrono::steady_clock::now()<deadline_)
                code=AgentWorkerModelFailure::recoverable_invalid_action;
            // Preserve
            // only the allowlisted category, never provider text or tool inputs.
            try{store_.record_agent_worker_model_event(claim,"model.provider_error",
                Json{{"code",rejected_proposal&&code==AgentWorkerModelFailure::recoverable_invalid_action?
                    "chat_proposal_rejected":std::string(model_protocol_diagnostic(error))}}.dump()).get();}catch(...){}
        }
        catch(const TransportError&){
            code=AgentWorkerModelFailure::provider_failure;
            try{store_.record_agent_worker_model_event(claim,"model.provider_error",
                Json{{"code","transport_error"}}.dump()).get();}catch(...){}
        }
        catch(...){}
        bool rejected=false;
        try{rejected=store_.interrupt_agent_worker_model(claim,code,timeout,input_limit_details,availability).get().state=="rejected";}
        catch(...){throw AgentWorkerModelOutcomeUnrecorded("Worker model dispatch outcome could not be recorded");}
        if(rejected&&code==AgentWorkerModelFailure::recoverable_header_timeout)throw AgentWorkerTimeoutRetry();
        if(rejected&&code==AgentWorkerModelFailure::recoverable_upstream_timeout){
            pending_correction_=Correction::upstream_timeout;
            throw AgentWorkerTimeoutRetry();
        }
        if(rejected&&(code==AgentWorkerModelFailure::recoverable_empty_stream||
                     code==AgentWorkerModelFailure::recoverable_invalid_action)){
            pending_correction_=code==AgentWorkerModelFailure::recoverable_empty_stream?Correction::empty:
                trailing_proposal?Correction::trailing_action:
                bare_patch?Correction::bare_patch:Correction::invalid_action;
            throw AgentWorkerEmptyRetry();
        }
        if(code==AgentWorkerModelFailure::recoverable_chat_input_limit&&rejected)throw AgentWorkerChatInputRetry();
        std::rethrow_exception(failure);
    }
    const auto actual=encode_agent_model_completion(response);std::string assistant;
    try{assistant=format_agent_model_assistant(response,provider_.model,std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now()-started).count(),first_token,policy_.assistant_provider_context_json);}
    catch(...){const auto failure=std::current_exception();try{store_.record_agent_worker_model_response(claim,actual).get();}catch(...){throw AgentWorkerModelOutcomeUnrecorded("Actual worker model response could not be recorded");}std::rethrow_exception(failure);}
    try{store_.record_agent_worker_model_response(claim,actual,assistant).get();}catch(...){throw AgentWorkerModelOutcomeUnrecorded("Actual worker model response could not be recorded");}
    if(policy_.request_context&&!request.canonical_window&&!request.recovery_read)
    {
        length_pending_=recover_incomplete_reply(response,incomplete_replies_);
        inspection_review_pending_=inspection_review_.observe(request,response);
        if(reviewing){
            source_reviewed_=true;
            if(!length_pending_)pending_source_review_.clear();
        }else if(!source_reviewed_ && !length_pending_ && !inspection_review_pending_){
            pending_source_review_=expanded_source_review(request,response);
        }
    }
    if(policy_.request_context&&!request.canonical_window&&!request.recovery_read)
    {
        discovery_.observe(response);
        inspection_rounds_=inspection_only_round(response)?inspection_rounds_+1:0;
    }
    return response;
}
}

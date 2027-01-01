#include "agentflow/agent_worker_read_context.hpp"
#include "turn_goal.hpp"
#include "agentflow/agent_worker_planning_owner.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/repository_instruction_context.hpp"
#include "agentflow/delegation_executor.hpp"
#include "agentflow/agent_permissions.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <iterator>
#include <set>

namespace agentflow {
using Json=nlohmann::json;
namespace {
constexpr std::string_view paging_progress_note=
    "\n\nYou have followed multiple pages of one file. Use another page only for a specific detail the task still needs. "
    "If the evidence is sufficient, act now on any remaining edit or check the user requested.";
bool projected_read_was_delivered(const ModelRequest& request,std::string_view call_id,std::string_view content){
    if(request.canonical_window)return false;
    const auto user=std::find_if(request.messages.rbegin(),request.messages.rend(),
        [](const auto& message){return message.role==MessageRole::user;});
    if(user==request.messages.rend())return false;
    std::size_t calls=0,results=0;
    bool matched=false;
    for(auto current=user.base();current!=request.messages.end();++current){
        if(current->role==MessageRole::assistant)for(const auto& call:current->tool_calls){
            if(call.id!=call_id)continue;
            if(call.name!="read_file")return false;
            ++calls;
        }
        if(current->role==MessageRole::tool&&current->tool_call_id==call_id){
            ++results;
            matched=current->provider_items_json=="[]"&&current->content==content;
        }
    }
    return calls==1&&results==1&&matched;
}
}
struct AgentWorkerReadContext::Preview {
    ModelRequest request;
    std::vector<std::unique_ptr<RepositoryInstructionContext>> contexts;
    std::optional<ProviderHistoryReplaySpec> replay;
    std::string excerpt_source_binding;
    RepeatedFileReadProjection repeated_reads;
    RecoveredLiteralEditProjection recovered_literal_edits;
    std::vector<NativeModelReadPage> offered_read_pages;
    std::vector<NativeModelTestOutline> offered_test_outlines;
    bool process_failure_feedback=false;
    bool missing_path_feedback=false;
    bool attached_folder_feedback=false;
    bool paging_progress_advisory=false;
};
AgentWorkerReadContext::AgentWorkerReadContext(AgentRunJournal& journal,PersistenceService& store,AgentWorkerLeaseSpec lease,AgentReadToolOwnerContext owner,AgentWorkerReadRequestPolicy policy,std::stop_token cancel)
    :store_(store),lease_(std::move(lease)),owner_(std::move(owner)),policy_(std::move(policy)),owner_cancel_(cancel){
    const bool model_only=lease_.workspace_id=="workspace:none";
    if((model_only?(owner_.primary_workspace||owner_.workspace_members||!policy_.tools.empty()||bool(policy_.delegation)):(!owner_.primary_workspace||!owner_.repository_context||!owner_.offered_tool))||policy_.instructions.size()>65536||policy_.instructions.find('\0')!=std::string::npos||policy_.instruction_suffix.size()>65536||policy_.instruction_suffix.find('\0')!=std::string::npos||policy_.tools.size()>64)throw std::invalid_argument("Invalid backend worker read context");
    if(bool(policy_.history_owner)!=bool(policy_.history_provider))throw std::invalid_argument("Worker session history requires its captured provider route");
    if(policy_.history_owner&&(policy_.history_owner->root_run_id!=lease_.root_run_id||policy_.history_owner->owner_run_id!=lease_.owner_run_id||policy_.history_owner->role!=(lease_.root_run_id==lease_.owner_run_id?ModelCallRole::parent:ModelCallRole::leaf)||policy_.history_owner->scope.kind!=(lease_.root_run_id==lease_.owner_run_id?ContextScopeKind::session:ContextScopeKind::execution)||policy_.history_owner->provider_identity_json!=lease_.provider_identity_json))throw Conflict("Worker history differs from captured model ownership");
    if(policy_.context_budget&&(!policy_.context||lease_.root_run_id==lease_.owner_run_id||(policy_.planning&&policy_.context_budget!=policy_.planning->budget)))throw Conflict("Shared child context budget requires the exact counted planning owner");
    if(policy_.planning){const AgentWorkerScope scope{lease_.root_run_id,lease_.owner_run_id,lease_.workspace_id,lease_.generation,lease_.workspace_revision};const auto& budget=policy_.planning->budget;if(policy_.planning->callbacks.scope!=scope||!budget||budget->root_id()!=lease_.root_run_id||budget->deadline()!=owner_.deadline||!budget->segment_open()||budget->snapshot().spec.policy_id!="native.dynamic-plan"||store_.dynamic_budget_segment(lease_.root_run_id).get().id!=budget->segment_id())throw Conflict("Planning workspace differs from its captured root budget");if(lease_.owner_run_id!=lease_.root_run_id){const auto child=std::get<ChildAdmissionRecord>(store_.read_agent_worker_journal(lease_,{AgentWorkerJournalReadKind::child_admission,lease_.owner_run_id}).get());if(child.kind!=ChildAdmissionKind::dynamic_agent||child.root_run_id!=lease_.root_run_id)throw Conflict("Planning child context requires its exact dynamic admission");}}
    std::set<std::string> names;for(const auto& tool:policy_.tools)if((!is_agent_read_tool(tool.name)&&!is_agent_guidance_tool(tool.name)&&!(policy_.planning&&(tool.name=="plan_tasks"||tool.name=="revise_plan"||tool.name=="inspect_plan"))&&!(tool.name=="delegate_tasks"&&policy_.delegation&&lease_.root_run_id==lease_.owner_run_id))||!owner_.offered_tool(tool.name)||!names.insert(tool.name).second)throw std::invalid_argument("Read context catalogue differs from its captured owner");
    const auto count=model_only?0:owner_.workspace_members?owner_.workspace_members->folders().size():1;
    for(std::size_t index=0;index<count;++index){auto* context=owner_.repository_context(index);if(!context)throw std::invalid_argument("Worker read context requires actual native guidance");contexts_.push_back(std::make_unique<RepositoryInstructionContext>(*context));}
    auto read_owner=owner_;read_owner.guidance_instruction_bytes=policy_.instructions.size()+policy_.instruction_suffix.size();read_owner.repository_context=[this](std::size_t index){return contexts_.at(index).get();};read_owner.offered_tool=[this](const std::string& name){return std::any_of(policy_.tools.begin(),policy_.tools.end(),[&](const auto& tool){return tool.name==name;});};
    if(!model_only)native_=std::make_unique<AgentWorkerReadHost>(journal,store_,lease_,std::move(read_owner),owner_cancel_);
}
AgentWorkerReadContext::~AgentWorkerReadContext()=default;
InstructionPrecondition AgentWorkerReadContext::planning_guidance(const std::string& directory,std::stop_token stop){
    std::lock_guard lock(mutex_);check(stop);if(contexts_.empty()||!contexts_.front()->ready(directory,stop))return {};return contexts_.front()->precondition(directory);
}
void AgentWorkerReadContext::check(std::stop_token cancel){
    if(cancel.stop_requested()||owner_cancel_.stop_requested())throw AgentWorkerAuthorityCancelled("Worker read context cancelled");if(std::chrono::steady_clock::now()>=owner_.deadline)throw AgentWorkerAuthorityExpired("Worker read context deadline elapsed");
    const auto run=std::get<Run>(store_.read_agent_worker_journal(lease_,{AgentWorkerJournalReadKind::run,lease_.owner_run_id}).get());if(run.state!=RunState::running)throw Conflict("Worker read context requires its running owner");
    if(lease_.root_run_id!=lease_.owner_run_id)(void)store_.read_agent_worker_journal(lease_,{AgentWorkerJournalReadKind::child_admission,lease_.owner_run_id}).get();
}
AgentWorkerReadContext::Preview AgentWorkerReadContext::preview(std::stop_token cancel,
        std::optional<std::uint32_t> proposed_chat_limit,bool propose_compact){
    check(cancel);Preview result;
    const bool compact=propose_compact||compact_chat_input_recovered_;
    auto instructions=compact?policy_.compact_input_recovery.value().instructions:policy_.instructions;
    const auto selected=contexts_.empty()?SkillSelections{}:store_.initialize_run_skills(lease_.owner_run_id,lease_.workspace_id).get();
    for(std::size_t index=0;index<contexts_.size();++index){auto copy=std::make_unique<RepositoryInstructionContext>(*contexts_[index]);if(!index)copy->skills().restore(selected,cancel);if(index)instructions+="\n\nRepository guidance for registered workspace folder "+owner_.workspace_members->folders().at(index).folder_id+" (paths relative to this folder):\n";instructions+=copy->prepare(cancel);result.contexts.push_back(std::move(copy));}
    instructions+=policy_.instruction_suffix;
    if(policy_.show_execution_budget&&instructions.size()+prepared_budget_advisory_.size()<=65536)instructions+=prepared_budget_advisory_;
    if(instructions.size()>65536)throw ToolFileError("Combined backend worker instructions exceed limits");
    const bool has_trusted_instructions=!instructions.empty();
    if(has_trusted_instructions)result.request.messages.push_back({MessageRole::system,std::move(instructions)});
    result.request.tools=policy_.tools;result.request.include_usage=policy_.include_usage;result.request.max_output_tokens=policy_.max_output_tokens;
    if(policy_.history_owner){
        const auto history=store_.provider_history(*policy_.history_owner).get();std::vector<std::size_t> projected;
        TurnGoalProjection turn;
        for(const auto& payload:history.groups)for(const auto& original:payload.source.originals){
            turn.capture(original,result.request.messages.size());
            auto decoded=model_message_from_history(original);
            if(payload.reproject_provider_items&&decoded.role==MessageRole::assistant&&decoded.provider_items_json!="[]")
                projected.push_back(result.request.messages.size());
            result.request.messages.push_back(std::move(decoded));
        }
        turn.apply(result.request);
        const bool native_read_offered=std::any_of(policy_.tools.begin(),policy_.tools.end(),
            [](const auto& tool){return tool.name=="read_file";});
        const auto primary_folder=owner_.workspace_members?
            std::string_view(owner_.workspace_members->folders().front().folder_id):std::string_view(lease_.workspace_id);
        const auto provider_limit=proposed_chat_limit?proposed_chat_limit:recovered_chat_input_limit_;
        const SmallChatHistoryScope scope{lease_.workspace_id,lease_.workspace_revision,
            native_read_offered?primary_folder:std::string_view{},policy_.native_process_failure_feedback,
            &continued_read_pages_,&delivered_read_pages_,&result.offered_read_pages,
            policy_.observed_line_edits&&!paging_progress_advised_,provider_limit.has_value(),
            &delivered_test_outlines_,&result.offered_test_outlines};
        auto input_limit=policy_.history_provider->max_input_tokens();
        if(provider_limit&&(!input_limit||*provider_limit<*input_limit))input_limit=provider_limit;
        const bool small_chat=native_&&!policy_.context&&policy_.history_provider->wire==ProviderWire::chat_completions&&
            input_limit&&*input_limit<=4096;
        const bool bounded_coding_history=native_&&!policy_.context&&native_read_offered&&
            policy_.native_process_failure_feedback&&input_limit&&*input_limit>4096&&*input_limit<=32768;
        const bool bounded=bound_historical_file_reads(result.request,&projected,&result.repeated_reads,
            compact||policy_.compact_process_tool.has_value(),small_chat?&scope:nullptr,bounded_coding_history);
        if(result.repeated_reads.paging_progress_ready&&has_trusted_instructions){
            auto& trusted=result.request.messages.front();
            if(trusted.role==MessageRole::system&&trusted.content.size()<=65536-paging_progress_note.size()){
                trusted.content+=paging_progress_note;
                result.paging_progress_advisory=true;
            }
        }
        result.recovered_literal_edits=reference_recovered_literal_edits(result.request,recovered_literal_read_call_id_,&projected);
        if(policy_.native_process_failure_feedback)result.process_failure_feedback=add_native_process_failure_feedback(result.request,projected);
        if(policy_.native_missing_path_feedback&&!compact)result.missing_path_feedback=add_native_missing_path_feedback(
            result.request,lease_.workspace_id,lease_.workspace_revision,projected);
        if(!policy_.context&&owner_.workspace_members)result.attached_folder_feedback=add_native_attached_folder_feedback(
            result.request,owner_.workspace_members->folders(),projected);
        if(!projected.empty())result.request=reproject_checked_provider_history(*policy_.history_provider,result.request,projected);
        if(!projected.empty())result.replay=ProviderHistoryReplaySpec{*policy_.history_owner,{},history.source_binding,context_digest(serialize_provider_history_projection(*policy_.history_provider,result.request))};
        if(bounded||result.recovered_literal_edits)result.excerpt_source_binding=history.source_binding;
    }else{
        const auto history=std::get<std::vector<Message>>(store_.read_agent_worker_journal(lease_,{AgentWorkerJournalReadKind::history,lease_.owner_run_id}).get());
        TurnGoalProjection turn;
        for(const auto& message:history){
            turn.capture(message,result.request.messages.size());
            result.request.messages.push_back(model_message_from_history(message));
        }
        turn.apply(result.request);
        bound_historical_file_reads(result.request,nullptr,&result.repeated_reads,policy_.compact_process_tool.has_value());
        result.recovered_literal_edits=reference_recovered_literal_edits(result.request,recovered_literal_read_call_id_);
        if(policy_.native_process_failure_feedback)result.process_failure_feedback=add_native_process_failure_feedback(result.request);
        if(policy_.native_missing_path_feedback)result.missing_path_feedback=add_native_missing_path_feedback(
            result.request,lease_.workspace_id,lease_.workspace_revision);
        if(!policy_.context&&owner_.workspace_members)result.attached_folder_feedback=add_native_attached_folder_feedback(
            result.request,owner_.workspace_members->folders());
    }
    check(cancel);return result;
}
ModelRequest AgentWorkerReadContext::prepare(std::stop_token cancel){
    return prepare(cancel,{});
}
ModelRequest AgentWorkerReadContext::prepare(std::stop_token cancel,std::optional<std::uint32_t> proposed_chat_limit,bool propose_compact){
    std::unique_lock lock(mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Worker read context is busy");
    if(policy_.show_execution_budget&&prepared_budget_advisory_.empty())prepared_budget_advisory_=execution_budget_advisory(std::chrono::duration_cast<std::chrono::milliseconds>(owner_.deadline-std::chrono::steady_clock::now()).count(),inspection_calls_completed_);
    return preview(cancel,proposed_chat_limit,propose_compact).request;
}
void AgentWorkerReadContext::admit(const std::string& attempt,const ModelRequest& request,std::stop_token cancel,const ModelRequest* full_window){
    std::unique_lock lock(mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Worker read context is busy");store_.validate_agent_worker_model_window(lease_,owner_.deadline,owner_cancel_,cancel).get();auto candidate=preview(cancel);
    if(encode_agent_model_request(candidate.request)!=encode_agent_model_request(request))throw Conflict("Worker model request changed backend instructions or history");
    const auto claim=store_.agent_worker_model_claim(lease_.root_run_id,attempt).get();if(claim.spec.generation!=lease_.generation||claim.spec.owner_run_id!=lease_.owner_run_id||claim.state!="dispatching")throw Conflict("Worker guidance has no captured live model dispatch");
    const auto projection_binding=[&]{
        // The uncounted coding dispatch already hashes the provider's exact wire projection.
        if(full_window&&!policy_.context)return claim.spec.request_binding;
        return context_digest(serialize_provider_history_projection(*policy_.history_provider,full_window?*full_window:request));
    };
    if(candidate.replay){
        if(full_window)candidate.replay->projection_binding=projection_binding();
        store_.record_provider_history_replay(*candidate.replay).get();
    }
    if(!candidate.excerpt_source_binding.empty())store_.append_event(lease_.owner_run_id,"agent.read_history_excerpted",Json{{"policy","native.tool-history-excerpt.v6"},{"source_binding",candidate.excerpt_source_binding},{"projection_binding",projection_binding()}}.dump()).get();
    Json metadata=Json::array();for(std::size_t index=0;index<candidate.contexts.size();++index)metadata.push_back({{"folder_id",owner_.workspace_members?owner_.workspace_members->folders().at(index).folder_id:lease_.workspace_id},{"guidance",Json::parse(candidate.contexts[index]->metadata())}});
    Json scope{{"snapshot","worker_before_model_dispatch"},{"attempt_id",attempt},{"contexts",std::move(metadata)}};
    if(candidate.repeated_reads.omitted_pairs)scope["repeated_file_reads_omitted"]=candidate.repeated_reads.omitted_pairs;
    if(candidate.repeated_reads.feedback_observations)scope["file_read_feedback_observations"]=candidate.repeated_reads.feedback_observations;
    if(candidate.repeated_reads.earlier_pages_bounded)scope["earlier_read_pages_bounded"]=candidate.repeated_reads.earlier_pages_bounded;
    if(candidate.repeated_reads.empty_read_references)scope["empty_read_references"]=candidate.repeated_reads.empty_read_references;
    if(candidate.repeated_reads.continued_read_pairs_omitted)
        scope["continued_read_pairs_omitted"]=candidate.repeated_reads.continued_read_pairs_omitted;
    if(candidate.repeated_reads.omitted_directory_listings)
        scope["repeated_directory_listings_omitted"]=candidate.repeated_reads.omitted_directory_listings;
    if(candidate.recovered_literal_edits)scope["recovered_literal_edit_failures"]={
        {"prior_omitted_pairs",candidate.recovered_literal_edits.prior_omitted_pairs},
        {"current_omitted_pairs",candidate.recovered_literal_edits.current_omitted_pairs}};
    if(candidate.process_failure_feedback)scope["process_failure_feedback"]=true;
    if(candidate.missing_path_feedback)scope["missing_path_feedback"]=true;
    if(candidate.attached_folder_feedback)scope["attached_folder_feedback"]=true;
    if(candidate.paging_progress_advisory)scope["paging_progress_advisory"]=true;
    if(candidate.repeated_reads.earlier_test_outlines_retained)
        scope["earlier_test_outlines_retained"]=candidate.repeated_reads.earlier_test_outlines_retained;
    if(full_window&&full_window->recovery_read)scope["literal_edit_recovery_read"]=true;
    auto& pages=candidate.offered_read_pages;
    const auto& delivered=full_window?*full_window:request;
    std::erase_if(pages,[&](const auto& page){
        return !projected_read_was_delivered(delivered,page.call_id,page.projected_result);
    });
    auto& outlines=candidate.offered_test_outlines;
    std::erase_if(outlines,[&](const auto& outline){
        return !projected_read_was_delivered(delivered,outline.call_id,outline.projected_result);
    });
    if(!outlines.empty())scope["test_outline"]=true;
    store_.append_event(lease_.owner_run_id,"agent.repository_scope",scope.dump()).get();check(cancel);
    contexts_=std::move(candidate.contexts);admitted_attempt_=attempt;
    if(candidate.paging_progress_advisory)paging_progress_advised_=true;
    for(const auto& page:pages){
        if(delivered_read_pages_.size()>=64)break;
        if(std::none_of(delivered_read_pages_.begin(),delivered_read_pages_.end(),
            [&](const auto& previous){return previous.call_id==page.call_id;}))
            delivered_read_pages_.push_back(page);
    }
    for(auto& outline:outlines){
        if(delivered_test_outlines_.size()>=64)break;
        if(std::none_of(delivered_test_outlines_.begin(),delivered_test_outlines_.end(),
            [&](const auto& previous){return previous.call_id==outline.call_id;}))
            delivered_test_outlines_.push_back(std::move(outline));
    }
    admitted_read_pages_=std::move(pages);prepared_budget_advisory_.clear();
}
void AgentWorkerReadContext::remember_continued_read(const AgentWorkspaceInvocation& call,const AgentReadToolResult& result){
    if(call.tool_name!="read_file"||!result.success||admitted_read_pages_.empty()||
        continued_read_pages_.size()>=64)return;
    const auto arguments=Json::parse(call.arguments_json,nullptr,false);
    if(!arguments.is_object()||!arguments.contains("path")||!arguments["path"].is_string()||
        !arguments.contains("offset")||!arguments["offset"].is_number_unsigned())return;

    const auto matches=[&](const NativeModelReadPage& page){
        return page.next_offset&&page.call_id!=call.call_id&&page.folder_id==call.folder_id&&
            arguments["path"]==page.path&&arguments["offset"]==page.next_offset;
    };
    const auto page=std::find_if(admitted_read_pages_.begin(),admitted_read_pages_.end(),matches);
    if(page==admitted_read_pages_.end()||std::any_of(std::next(page),admitted_read_pages_.end(),matches))return;
    if(std::any_of(continued_read_pages_.begin(),continued_read_pages_.end(),
        [&](const auto& proof){return proof.page.call_id==page->call_id;}))return;

    // Only a successful native result from the admitted attempt can consume
    // the advertised cursor. Preview must also see both exact durable results.
    const auto value=Json::parse(result.output_json,nullptr,false);
    if(!value.is_object()||value.contains("error")||!value.contains("path")||value["path"]!=page->path||
        !value.contains("folder_id")||value["folder_id"]!=page->folder_id||
        !value.contains("workspace_id")||value["workspace_id"]!=lease_.workspace_id||
        !value.contains("workspace_revision")||value["workspace_revision"]!=lease_.workspace_revision||
        !value.contains("offset")||value["offset"]!=page->next_offset||
        !value.contains("lines_read")||!value["lines_read"].is_number_unsigned()||value["lines_read"]==0||
        !value.contains("content")||!value["content"].is_string()||value["content"]=="")return;
    continued_read_pages_.push_back({*page,call.call_id,context_digest(result.output_json)});
}
AgentReadToolResult AgentWorkerReadContext::invoke(const AgentWorkspaceInvocation& call,std::stop_token cancel){
    std::unique_lock lock(mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Worker read context is busy");check(cancel);if(!native_)throw Conflict("Model-only worker has no workspace tool authority");if(call.attempt_id!=admitted_attempt_)throw Conflict("Worker read has no actually admitted guidance window");
    if(call.tool_name!="delegate_tasks"){
        auto result=native_->invoke(call,cancel);
        ++inspection_calls_completed_;
        remember_continued_read(call,result);
        return result;
    }
    if(!policy_.delegation||lease_.root_run_id!=lease_.owner_run_id||!owner_.offered_tool(call.tool_name)||std::none_of(policy_.tools.begin(),policy_.tools.end(),[&](const auto& tool){return tool.name==call.tool_name;}))throw Conflict("Worker has no captured delegation capability");
    const auto claimed=store_.claim_agent_worker_read(lease_,call,owner_.deadline,owner_cancel_,cancel).get();
    AgentReadToolResult result;bool denied=agent_permission_denies(owner_.permission_rules,call.tool_name,"*");for(const auto& layer:owner_.inherited_permission_layers)denied=denied||agent_permission_denies(layer,call.tool_name,"*");
    if(denied)result={false,R"({"error":{"code":"agent_permission_denied","message":"The selected agent policy denied delegation before dispatch"}})"};
    else if(!contexts_.front()->skills().ready(cancel))result={false,R"({"error":{"code":"repository_instructions_required","message":"Updated repository or skill guidance must be delivered before delegation"}})"};
    else{
        store_.start_agent_worker_read(lease_,call,owner_.deadline,owner_cancel_,cancel).get();
        try{const auto actual=store_.agent_worker_model_claim(claimed.model.root_run_id,claimed.model.attempt_id).get();result=policy_.delegation(call,actual.actual_assistant_json,cancel);}
        catch(const RootBudgetExhausted&){result={false,R"({"error":{"code":"delegation_budget_exhausted","message":"No additional children were admitted within the shared root budget"}})"};}
        catch(const DelegationCapacityUnavailable&){result={false,R"({"error":{"code":"delegation_capacity_unavailable","message":"The bounded delegation queue has no available capacity"}})"};}
        catch(const std::invalid_argument&){result={false,R"({"error":{"code":"invalid_delegation_request","message":"The delegation request did not match its registered preset"}})"};}
        catch(...){throw AgentWorkerReadOutcomeUnrecorded("Delegation outcome requires ownership recovery; no replay is authorized");}
    }
    try{store_.record_agent_worker_read_result(lease_,call,result.success,result.output_json).get();}catch(...){throw AgentWorkerReadOutcomeUnrecorded("Delegation result could not be recorded before delivery");}
    check(cancel);return result;
}
}

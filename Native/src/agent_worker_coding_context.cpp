#include "agentflow/agent_worker_coding_context.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/patch_tool.hpp"
#include "agentflow/persistence_service.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <set>

namespace agentflow {
namespace {
using Json=nlohmann::json;
constexpr std::size_t max_observed_reads=16;
constexpr std::string_view folder_description=" Optional folder_id selects a registered workspace folder; without it, the primary folder is used.";

bool includes_observed_read(const std::string& delivered,const std::string& original){
    if(delivered==original)return true;
    // A repeated-read advisory may annotate an otherwise exact observation.
    auto projected=Json::parse(delivered,nullptr,false);
    return projected.is_object()&&projected.erase("native_read_feedback")==1&&projected.dump()==original;
}

void project_observed_edit_read(ModelToolDefinition& tool,bool single_primary){
    tool.description="Read bounded UTF-8 at path. For edit_file with observed_lines, omit offset and limit. The default returns up to 200 lines and can include all bytes of a short file. Paging or truncation fields (offset, lines_read, has_more, next_offset, truncated, truncated_lines) disqualify the result for observed_lines. For focused reads, use offset (1-based) and limit (1 to 2000). Responses are capped at 20 KiB. Reads scan at most 64 MiB and clip lines after 2000 Unicode characters.";
    if(!single_primary)tool.description+=folder_description;
}

void project_observed_line_edit(ModelToolDefinition& tool){
    auto schema=Json::parse(tool.input_schema_json);
    schema.at("properties")["observed_lines"]=Json::parse(R"({
        "type":"object",
        "description":"Select whole lines in the same file's complete read_file result delivered in this user turn.",
        "properties":{"start":{"type":"integer","minimum":1},"end":{"type":"integer","minimum":1}},
        "required":["start","end"],
        "additionalProperties":false
    })");
    schema.at("required")=Json::array({"path","new_text"});
    schema["oneOf"]=Json::parse(R"([
        {"required":["old_text"],"not":{"required":["observed_lines"]}},
        {"required":["observed_lines"],"not":{"anyOf":[{"required":["old_text"]},{"required":["expected_occurrences"]}]}}
    ])");
    tool.input_schema_json=schema.dump();
    tool.description="Prefer observed_lines with the path from a complete read_file result shown in this turn. Omit offset and limit when reading for this edit. Use 1-based inclusive observed_lines.start and observed_lines.end. Selected lines include their original terminators. Include in new_text any line break needed before unchanged following lines. "+tool.description;
}

void project_primary_file_tool(ModelToolDefinition& tool){
    if(tool.name=="apply_patch"){
        tool=PatchTool::single_primary_definition();
        return;
    }
    auto schema=nlohmann::json::parse(tool.input_schema_json);
    auto& properties=schema.at("properties");
    properties.erase("folder_id");
    while(tool.description.ends_with(folder_description))
        tool.description.resize(tool.description.size()-folder_description.size());
    tool.input_schema_json=schema.dump();
}
AgentWorkerReadRequestPolicy read_policy(AgentWorkerReadRequestPolicy policy,const std::optional<AgentCallableToolOwnerContext>& callables){
    // Explicit context management owns its counted/canonical request window.
    // Do not inject changing advisory text into that separately pinned window.
    policy.show_execution_budget=!policy.context;
    std::set<std::string> names,callable_names;if(callables)for(const auto& binding:callables->bindings)if(!callable_names.insert(binding.definition.name).second)throw std::invalid_argument("Duplicate worker callable binding");
    for(const auto& tool:policy.tools)if((!is_agent_read_tool(tool.name)&&!is_agent_file_tool(tool.name)&&!is_agent_process_tool(tool.name)&&!is_agent_remote_tool(tool.name)&&!is_agent_guidance_tool(tool.name)&&!(policy.planning&&(tool.name=="plan_tasks"||tool.name=="revise_plan"||tool.name=="inspect_plan"))&&!(tool.name=="delegate_tasks"&&policy.delegation)&&!callable_names.contains(tool.name))||!names.insert(tool.name).second)throw std::invalid_argument("Coding workspace contains an unsupported capability");
    policy.observed_line_edits=policy.observed_line_edits&&!policy.context&&
        names.contains("read_file")&&names.contains("edit_file")&&
        !callable_names.contains("read_file")&&!callable_names.contains("edit_file");
    // A bound callable with the same name cannot receive native process guidance.
    // An uncounted planning session still projects an ordinary model window.
    policy.native_process_failure_feedback=!policy.context&&!callable_names.contains("run_process")&&
        std::any_of(policy.tools.begin(),policy.tools.end(),[](const auto& tool){return tool.name=="run_process";});
    std::erase_if(policy.tools,[&](const auto& tool){return callable_names.contains(tool.name)||(!is_agent_read_tool(tool.name)&&!is_agent_guidance_tool(tool.name)&&!(policy.planning&&(tool.name=="plan_tasks"||tool.name=="revise_plan"||tool.name=="inspect_plan"))&&!(tool.name=="delegate_tasks"&&policy.delegation));});return policy;
}
}
AgentWorkerCodingContext::AgentWorkerCodingContext(PersistenceService& store,AgentWorkerLeaseSpec lease,
    AgentReadToolOwnerContext owner,AgentWorkerReadRequestPolicy policy,AgentWorkerChannel::Deadline deadline,std::stop_token cancel,std::shared_ptr<AgentProcessToolHost> process_owner,std::optional<AgentRemoteToolOwnerContext> remote_owner,std::optional<AgentCallableToolOwnerContext> callable_owner)
    :reads_(store,store,lease,owner,read_policy(policy,callable_owner),cancel),tools_(std::move(policy.tools)){
    if(owner.deadline!=deadline)throw std::invalid_argument("Coding model and tools require the same captured deadline");
    if(callable_owner)for(const auto& binding:callable_owner->bindings)callable_names_.insert(binding.definition.name);
    AgentFileToolOwnerContext files;files.run_id=owner.run_id;files.primary_workspace=owner.primary_workspace;
    files.workspace_members=owner.workspace_members;files.approval_timeout=owner.approval_timeout;
    files.permission_layers=owner.inherited_permission_layers;if(!owner.permission_rules.empty())files.permission_layers.push_back(owner.permission_rules);
    files.repository_context=[this](std::size_t index){return index<reads_.contexts_.size()?reads_.contexts_[index].get():nullptr;};
    if(reads_.policy_.observed_line_edits)
        files.observed_edit_content=[this](const AgentFileToolInvocation& call){return observed_edit_content(call);};
    for(const auto& tool:tools_)if(is_agent_file_tool(tool.name)&&!callable_names_.contains(tool.name)){if(!owner.offered_tool(tool.name))throw Conflict("Coding file catalogue differs from its captured owner");files.allowed_tools.push_back(tool.name);}
    files_=std::make_unique<AgentWorkerFileHost>(store,std::move(lease),std::move(files),deadline,cancel);
    if(std::any_of(tools_.begin(),tools_.end(),[this](const auto& tool){return !callable_names_.contains(tool.name)&&is_agent_process_tool(tool.name);})){
        if(!process_owner)throw Conflict("Coding command catalogue lacks its native profile owner");
        process_=std::move(process_owner);
        AgentProcessToolOwnerContext context;context.run_id=owner.run_id;context.process=process_.get();context.primary_workspace=owner.primary_workspace;context.workspace_members=owner.workspace_members;context.repository_context=[this](std::size_t i){return i<reads_.contexts_.size()?reads_.contexts_[i].get():nullptr;};context.offered_tool=owner.offered_tool;context.permission_layers=owner.inherited_permission_layers;if(!owner.permission_rules.empty())context.permission_layers.push_back(owner.permission_rules);context.deadline=deadline;context.approval_timeout=owner.approval_timeout;context.allow_background=true;
        processes_=std::make_unique<AgentWorkerProcessHost>(store,files_->lease(),std::move(context),deadline,cancel);
    }
    if(std::any_of(tools_.begin(),tools_.end(),[this](const auto& tool){return !callable_names_.contains(tool.name)&&is_agent_remote_tool(tool.name);})){
        if(!remote_owner||remote_owner->run_id!=owner.run_id||remote_owner->primary_workspace!=owner.primary_workspace||remote_owner->workspace_members!=owner.workspace_members||remote_owner->deadline!=deadline)throw Conflict("Coding remote catalogue lacks its captured native registry owner");
        auto context=std::move(*remote_owner);refresh_catalogue_=std::move(context.refresh_catalogue);context.repository_context=nullptr;context.repository_context_for_call=[this]{return reads_.contexts_.front().get();};context.offered_tool=[this](const std::string& name){return std::any_of(tools_.begin(),tools_.end(),[&](const auto& tool){return tool.name==name;});};context.permission_layers=owner.inherited_permission_layers;if(!owner.permission_rules.empty())context.permission_layers.push_back(owner.permission_rules);
        remotes_=std::make_unique<AgentWorkerRemoteHost>(store,files_->lease(),std::move(context),deadline,cancel);
    }
    if(callable_owner&&!callable_owner->bindings.empty()){
        if(callable_owner->run_id!=owner.run_id||callable_owner->workspace_id!=files_->lease().workspace_id||callable_owner->workspace_revision!=files_->lease().workspace_revision||callable_owner->deadline!=deadline)throw Conflict("Callable owner differs from captured coding workspace");
        auto context=std::move(*callable_owner);context.repository_context=nullptr;context.repository_context_for_call=[this]{return reads_.contexts_.front().get();};context.offered_tool=[this](const std::string& name){return callable_names_.contains(name)&&std::any_of(tools_.begin(),tools_.end(),[&](const auto& tool){return tool.name==name;});};context.permission_layers=owner.inherited_permission_layers;if(!owner.permission_rules.empty())context.permission_layers.push_back(owner.permission_rules);callables_=std::make_unique<AgentWorkerCallableHost>(store,files_->lease(),std::move(context),deadline,cancel);
    }
}
ModelRequest AgentWorkerCodingContext::prepare(std::stop_token cancel){
    {std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");reads_.check(cancel);
    if(remote_catalogue_invalidated_){
        if(!refresh_catalogue_)throw Conflict("Invalidated worker remote catalogue has no native discovery owner");
        auto definitions=refresh_catalogue_(cancel);auto next=tools_;std::erase_if(next,[this](const auto& tool){return !callable_names_.contains(tool.name)&&is_agent_remote_tool(tool.name);});
        for(auto& tool:definitions){if(!is_agent_remote_tool(tool.name)||next.size()>=64||std::any_of(next.begin(),next.end(),[&](const auto& existing){return existing.name==tool.name;}))throw Conflict("Invalid refreshed worker remote catalogue");next.push_back(std::move(tool));}
        tools_=std::move(next);remote_catalogue_invalidated_=false;
    }}
    auto request=reads_.prepare(cancel);
    request.tools=tools_;
    // Keep the native catalogue available to dispatch and approvals. Admission
    // rebuilds this same model view before matching the request bytes.
    if(!request.canonical_window)for(auto& tool:request.tools){
        if(callable_names_.contains(tool.name))continue;
        if(reads_.policy_.single_primary_file_tools&&is_agent_worker_primary_file_tool(tool.name))
            project_primary_file_tool(tool);
        if(reads_.policy_.observed_line_edits){
            if(tool.name=="read_file")project_observed_edit_read(tool,reads_.policy_.single_primary_file_tools);
            else if(tool.name=="edit_file")project_observed_line_edit(tool);
        }
    }
    for(const auto& note:joined_process_notes_)request.messages.push_back({MessageRole::system,note});
    return request;
}
void AgentWorkerCodingContext::admit(const std::string& attempt,const ModelRequest& request,std::stop_token cancel){
    if(encode_agent_model_request(prepare(cancel))!=encode_agent_model_request(request))throw Conflict("Coding request changed backend history, guidance or catalogue");
    auto read_request=request;read_request.messages.resize(read_request.messages.size()-joined_process_notes_.size());read_request.tools=reads_.policy_.tools;reads_.admit(attempt,read_request,cancel,&request);
    if(reads_.policy_.observed_line_edits)bind_observed_edits(attempt,request);
}
AgentReadToolResult AgentWorkerCodingContext::invoke(const AgentWorkspaceInvocation& call,std::stop_token cancel){
    auto result=reads_.invoke(call,cancel);
    if(!reads_.policy_.observed_line_edits||call.tool_name!="read_file"||!result.success)return result;

    const auto arguments=Json::parse(call.arguments_json,nullptr,false);
    if(!arguments.is_object()||!arguments.contains("path")||!arguments["path"].is_string()||
       arguments.size()!=(arguments.contains("folder_id")?2:1)||
       (arguments.contains("folder_id")&&arguments["folder_id"]!=call.folder_id))
        return result;

    const auto value=Json::parse(result.output_json,nullptr,false);
    if(!value.is_object()||value.size()!=5||!value.contains("content")||!value["content"].is_string()||
       !value.contains("path")||!value["path"].is_string()||value["path"]==""||
       !value.contains("workspace_id")||value["workspace_id"]!=call.workspace_id||
       !value.contains("folder_id")||value["folder_id"]!=call.folder_id||
       !value.contains("workspace_revision")||!value["workspace_revision"].is_number_integer()||
       value["workspace_revision"]!=call.workspace_revision)
        return result;

    std::lock_guard lock(reads_.mutex_);
    if(call.attempt_id!=reads_.admitted_attempt_)return result;
    if(observed_reads_.size()==max_observed_reads)observed_reads_.pop_front();
    observed_reads_.push_back({call.call_id,call.arguments_json,result.output_json,call.folder_id,value["path"].get<std::string>()});
    return result;
}
void AgentWorkerCodingContext::bind_observed_edits(const std::string& attempt,const ModelRequest& request){
    std::lock_guard lock(reads_.mutex_);
    if(reads_.admitted_attempt_!=attempt)throw Conflict("Observed line edits require the current admitted model attempt");
    observed_edit_attempt_.clear();
    delivered_edit_content_.clear();
    if(request.canonical_window)return;

    const auto latest_user=std::find_if(request.messages.rbegin(),request.messages.rend(),
        [](const auto& message){return message.role==MessageRole::user;});
    if(latest_user==request.messages.rend())return;

    const ModelMessage* assistant=nullptr;
    for(auto current=latest_user.base();current!=request.messages.end();++current){
        if(current->role!=MessageRole::tool){
            assistant=current->role==MessageRole::assistant&&current->provider_items_json=="[]"&&current->refusal.empty()
                ?&*current:nullptr;
            continue;
        }
        if(!assistant||current->provider_items_json!="[]"||!current->refusal.empty()||!current->tool_calls.empty())continue;
        const auto call=std::find_if(assistant->tool_calls.begin(),assistant->tool_calls.end(),[&](const auto& tool){
            return tool.name=="read_file"&&tool.id==current->tool_call_id;
        });
        if(call==assistant->tool_calls.end())continue;
        const auto observed=std::find_if(observed_reads_.rbegin(),observed_reads_.rend(),[&](const auto& read){
            return read.call_id==call->id&&read.arguments_json==call->arguments_json&&
                includes_observed_read(current->content,read.output_json);
        });
        if(observed==observed_reads_.rend())continue;
        auto content=Json::parse(observed->output_json).at("content").get<std::string>();
        delivered_edit_content_.insert_or_assign(std::pair{observed->folder_id,observed->path},std::move(content));
    }
    observed_edit_attempt_=attempt;
}
std::optional<std::string> AgentWorkerCodingContext::observed_edit_content(const AgentFileToolInvocation& call)const{
    // The coding file invocation already holds reads_.mutex_.
    const auto& lease=reads_.lease_;
    if(call.attempt_id!=observed_edit_attempt_||call.run_id!=lease.owner_run_id||
       call.workspace_id!=lease.workspace_id||call.workspace_revision!=lease.workspace_revision)
        return {};
    const auto args=Json::parse(call.arguments_json,nullptr,false);
    if(!args.is_object()||!args.contains("path")||!args["path"].is_string())return {};
    const auto found=delivered_edit_content_.find({call.folder_id,args["path"].get<std::string>()});
    if(found==delivered_edit_content_.end())return {};
    return found->second;
}
AgentFileToolResult AgentWorkerCodingContext::invoke(const AgentFileToolInvocation& call,std::stop_token cancel){
    std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");
    reads_.check(cancel);if(call.attempt_id!=reads_.admitted_attempt_)throw Conflict("File call lacks its actually admitted guidance window");
    return files_->invoke(call,cancel);
}
AgentProcessToolResult AgentWorkerCodingContext::invoke(const AgentProcessToolInvocation& call,std::stop_token cancel){
    std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");
    reads_.check(cancel);if(call.attempt_id!=reads_.admitted_attempt_)throw Conflict("Process call lacks its actually admitted guidance window");
    if(!processes_)throw Conflict("Coding process capability unavailable");return processes_->invoke(call,cancel);
}
bool AgentWorkerCodingContext::join_processes(const std::string& attempt,std::stop_token cancel){
    std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");
    if(join_outcome_unrecorded_)throw ProcessOutcomeUnrecorded("Background join observation was not recorded; no retry is authorized");
    reads_.check(cancel);if(attempt!=reads_.admitted_attempt_)throw Conflict("Process join lacks its current admitted model attempt");
    const auto claim=reads_.store_.agent_worker_model_claim(reads_.lease_.root_run_id,attempt).get();
    if(claim.spec.generation!=reads_.lease_.generation||claim.spec.owner_run_id!=reads_.lease_.owner_run_id||claim.state!="responded"||decode_agent_model_completion(claim.actual_response_json).finish_reason!="stop")throw Conflict("Process join requires its actual final model response");
    if(const auto prior=joined_attempts_.find(attempt);prior!=joined_attempts_.end())return prior->second;
    std::stop_source stop;std::stop_callback owner_stop(reads_.owner_cancel_,[&]{stop.request_stop();});std::stop_callback caller_stop(cancel,[&]{stop.request_stop();});
    const auto joined=process_?process_->join_run(reads_.lease_.owner_run_id,stop.get_token()):std::vector<std::string>{};reads_.check(cancel);
    if(!joined.empty()){
        join_outcome_unrecorded_=true;
        try{const auto note=format_joined_process_observation(joined);reads_.store_.append_event(reads_.lease_.owner_run_id,"agent.background_processes_joined",nlohmann::json{{"generation",reads_.lease_.generation},{"attempt_id",attempt},{"results",joined},{"observation",note}}.dump()).get();joined_process_notes_.push_back(note);}
        catch(...){throw ProcessOutcomeUnrecorded("Background join observation could not be recorded; no retry is authorized");}
        join_outcome_unrecorded_=false;
    }
    joined_attempts_.emplace(attempt,!joined.empty());return !joined.empty();
}
AgentRemoteToolResult AgentWorkerCodingContext::invoke(const AgentRemoteToolInvocation& call,std::stop_token cancel){
    std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");reads_.check(cancel);
    if(call.attempt_id!=reads_.admitted_attempt_)throw Conflict("Remote call lacks its actually admitted guidance window");if(!remotes_)throw Conflict("Coding remote capability unavailable");
    const auto result=remotes_->invoke(call,cancel);if(!result.success){const auto output=nlohmann::json::parse(result.output_json);if(output.contains("error")&&output.at("error").value("code",std::string{})=="remote_catalogue_changed")remote_catalogue_invalidated_=true;}return result;
}
AgentCallableToolResult AgentWorkerCodingContext::invoke(const AgentCallableInvocation& call,std::stop_token cancel){
    std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");reads_.check(cancel);
    if(call.attempt_id!=reads_.admitted_attempt_)throw Conflict("Callable lacks its actually admitted guidance window");if(!callables_)throw Conflict("Coding callable capability unavailable");return callables_->invoke(call,cancel);
}
std::vector<std::string> AgentWorkerCodingContext::tool_names(std::stop_token cancel){
    std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");reads_.check(cancel);return callables_?callables_->tool_names(cancel):std::vector<std::string>{};
}

}

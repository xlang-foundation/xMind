#include "agentflow/agent_worker_coding_context.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/edit_executor.hpp"
#include "agentflow/patch_tool.hpp"
#include "agentflow/persistence_service.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <iterator>
#include <set>

namespace agentflow {
namespace {
using Json=nlohmann::json;
constexpr std::size_t max_observed_reads=16;
constexpr std::size_t max_recovery_anchor_bytes=4096;
constexpr std::size_t max_recovery_replacement_json_bytes=2048;
constexpr std::size_t max_recovery_addition_bytes=4096;
// Exact generic result recorded by AgentWorkerFileHost for invalid arguments.
constexpr std::string_view invalid_native_file_arguments=
    R"({"error":{"code":"invalid_tool_arguments","message":"The native file call rejected its argument schema"}})";
constexpr std::string_view folder_description=" Optional folder_id selects a registered workspace folder; without it, the primary folder is used.";

auto active_user_window(const ModelRequest& request){
    const auto user=std::find_if(request.messages.rbegin(),request.messages.rend(),
        [](const auto& message){return message.role==MessageRole::user;});
    return user==request.messages.rend()?request.messages.end():user.base();
}

const ModelToolCall* matching_tool_call(const ModelMessage* assistant,const ModelMessage& result,std::string_view name){
    if(!assistant||assistant->role!=MessageRole::assistant||assistant->provider_items_json!="[]"||!assistant->refusal.empty()||
       result.role!=MessageRole::tool||result.provider_items_json!="[]"||!result.refusal.empty()||!result.tool_calls.empty())
        return nullptr;
    const auto call=std::find_if(assistant->tool_calls.begin(),assistant->tool_calls.end(),[&](const auto& tool){
        return tool.name==name&&tool.id==result.tool_call_id;
    });
    return call==assistant->tool_calls.end()?nullptr:&*call;
}

struct HorizontalLine {
    std::string body;
    std::string_view terminator;
    std::size_t begin,end;
};
std::vector<HorizontalLine> horizontal_lines(std::string_view bytes){
    std::vector<HorizontalLine> lines;
    for(std::size_t offset=0;!bytes.empty();){
        const auto newline=bytes.find('\n');
        const auto length=newline==std::string_view::npos?bytes.size():newline+1;
        const auto crlf=newline!=std::string_view::npos&&newline>0&&bytes[newline-1]=='\r';
        const auto body=bytes.substr(0,crlf?newline-1:newline);
        const auto terminator=newline==std::string_view::npos?std::string_view{}:bytes.substr(body.size(),crlf?2:1);
        std::string normalized;
        bool horizontal_run=false;
        for(const auto byte:body){
            const bool horizontal=byte==' '||byte=='\t';
            if(!horizontal||!horizontal_run)normalized.push_back(horizontal?' ':byte);
            horizontal_run=horizontal;
        }
        lines.push_back({std::move(normalized),terminator,offset,offset+length});
        bytes.remove_prefix(length);
        offset+=length;
    }
    return lines;
}

struct LiteralRecoveryRange {
    std::size_t start,end;
    std::string_view retained_terminator,selected_bytes;
};
std::optional<LiteralRecoveryRange> literal_recovery_range(std::string_view observed,std::string_view old_text){
    if(old_text.empty()||old_text.size()>max_recovery_anchor_bytes||observed.find(old_text)!=std::string_view::npos)
        return {};
    const auto anchor=horizontal_lines(old_text),lines=horizontal_lines(observed);
    if(anchor.size()>lines.size())return {};

    std::optional<LiteralRecoveryRange> unique;
    for(std::size_t first=0;first+anchor.size()<=lines.size();++first){
        const auto exact_line=[](const HorizontalLine& a,const HorizontalLine& b){
            return a.body==b.body&&a.terminator==b.terminator;
        };
        if(!std::equal(anchor.begin(),anchor.end()-1,lines.begin()+first,exact_line))continue;
        const auto& last=lines[first+anchor.size()-1];
        if(anchor.back().body!=last.body||(!anchor.back().terminator.empty()&&anchor.back().terminator!=last.terminator))
            continue;
        if(unique)return {};
        const auto retained=anchor.back().terminator.empty()?last.terminator:std::string_view{};
        const auto begin=lines[first].begin;
        unique=LiteralRecoveryRange{first+1,first+anchor.size(),retained,observed.substr(begin,last.end-begin)};
    }
    if(unique&&unique->start==1&&unique->end==lines.size()&&observed.size()>edit_file_full_replacement_limit)
        return {};
    return unique;
}

bool includes_observed_read(const std::string& delivered,const std::string& original){
    if(delivered==original)return true;
    // A repeated-read advisory may annotate an otherwise exact observation.
    auto projected=Json::parse(delivered,nullptr,false);
    return projected.is_object()&&projected.erase("native_read_feedback")==1&&projected.dump()==original;
}

void project_observed_edit_read(ModelToolDefinition& tool,bool single_primary,bool compact){
    tool.description=compact?
        "Read up to 20 KiB of UTF-8 by relative path. For observed_lines in edit_file, omit offset and limit and use a complete result from this turn. Use offset (1-based) and limit (1 to 2000) for focused pages.":
        "Read bounded UTF-8 at path. For edit_file with observed_lines, omit offset and limit. The default returns up to 200 lines and can include all bytes of a short file. Paging or truncation fields (offset, lines_read, has_more, next_offset, truncated, truncated_lines) disqualify the result for observed_lines. For focused reads, use offset (1-based) and limit (1 to 2000). Responses are capped at 20 KiB. Reads scan at most 64 MiB and clip lines after 2000 Unicode characters.";
    if(!single_primary)tool.description+=folder_description;
}

void project_observed_line_edit(ModelToolDefinition& tool,bool single_primary,bool compact){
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
    if(compact)for(auto& property:schema.at("properties"))property.erase("description");
    tool.input_schema_json=schema.dump();
    if(compact){
        tool.description="Replace whole lines from a complete read_file in this turn with new_text. observed_lines start/end are 1-based and inclusive. Include needed line endings. Or use a short unique exact old_text anchor; expected_occurrences defaults to 1. Respect edit approval.";
        if(!single_primary)tool.description+=folder_description;
    }else tool.description="Prefer observed_lines with the path from a complete read_file result shown in this turn. Omit offset and limit when reading for this edit. Use 1-based inclusive observed_lines.start and observed_lines.end. Selected lines include their original terminators. Include in new_text any line break needed before unchanged following lines. "+tool.description;
}

void project_primary_folder_tool(ModelToolDefinition& tool){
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
    policy.native_missing_path_feedback=!policy.context&&names.contains("read_file")&&names.contains("list_files")&&
        !callable_names.contains("read_file")&&!callable_names.contains("list_files");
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
    return prepare_request(cancel,nullptr);
}
ModelRequest AgentWorkerCodingContext::prepare_request(std::stop_token cancel,ModelRequest* read_window,
        std::optional<std::uint32_t> proposed_chat_limit,bool propose_compact){
    bool compact=propose_compact;
    {std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");reads_.check(cancel);
    compact|=reads_.compact_chat_input_recovered_;
    if(remote_catalogue_invalidated_){
        if(!refresh_catalogue_)throw Conflict("Invalidated worker remote catalogue has no native discovery owner");
        auto definitions=refresh_catalogue_(cancel);auto next=tools_;std::erase_if(next,[this](const auto& tool){return !callable_names_.contains(tool.name)&&is_agent_remote_tool(tool.name);});
        for(auto& tool:definitions){if(!is_agent_remote_tool(tool.name)||next.size()>=64||std::any_of(next.begin(),next.end(),[&](const auto& existing){return existing.name==tool.name;}))throw Conflict("Invalid refreshed worker remote catalogue");next.push_back(std::move(tool));}
        tools_=std::move(next);remote_catalogue_invalidated_=false;
    }}
    auto request=reads_.prepare(cancel,proposed_chat_limit,propose_compact);
    if(read_window)*read_window=request;
    request.tools=tools_;
    const auto& compact_process=reads_.policy_.compact_process_tool;
    if(compact&&!project_compact_native_coding_palette(request,reads_.policy_.compact_input_recovery.value().process_tool))
        throw Conflict("Compact input recovery differs from the admitted native catalogue");
    // Keep the native catalogue available to dispatch and approvals. Admission
    // rebuilds this same model view before matching the request bytes.
    if(!request.canonical_window)for(auto& tool:request.tools){
        if(callable_names_.contains(tool.name))continue;
        if(compact_process&&tool.name=="run_process")tool=*compact_process;
        if(reads_.policy_.single_primary_workspace_tools&&
            (is_agent_worker_primary_file_tool(tool.name)||tool.name=="run_process"))
            project_primary_folder_tool(tool);
        if(reads_.policy_.observed_line_edits){
            if(tool.name=="read_file")project_observed_edit_read(tool,reads_.policy_.single_primary_workspace_tools,compact||compact_process.has_value());
            else if(tool.name=="edit_file")project_observed_line_edit(tool,reads_.policy_.single_primary_workspace_tools,compact||compact_process.has_value());
        }
    }
    if(!reads_.policy_.context&&!request.canonical_window)project_literal_edit_recovery(request);
    for(const auto& note:joined_process_notes_)request.messages.push_back({MessageRole::system,note});
    return request;
}
bool AgentWorkerCodingContext::has_native_history_read()const{
    return reads_.native_&&reads_.policy_.history_owner&&
        std::any_of(reads_.policy_.tools.begin(),reads_.policy_.tools.end(),
            [](const auto& tool){return tool.name=="read_file";});
}
std::optional<ModelRequest> AgentWorkerCodingContext::try_chat_input_recovery(const std::string& attempt,
        const ModelRequest& rejected,const ProviderInputLimitDetails& limit,std::stop_token cancel){
    if(!limit.valid()||limit.max_input_tokens>4096||rejected.canonical_window||rejected.recovery_read)return {};
    bool compact=false;
    {
        std::lock_guard lock(reads_.mutex_);
        reads_.check(cancel);
        if(reads_.admitted_attempt_!=attempt||chat_input_recovery_||reads_.recovered_chat_input_limit_)return {};
        // Only the first funded dispatch may narrow a default native palette.
        compact=reads_.policy_.compact_input_recovery&&rejected.tools.size()>3&&
            std::any_of(rejected.messages.begin(),rejected.messages.end(),[](const auto& message){return message.role==MessageRole::user;})&&
            std::none_of(active_user_window(rejected),rejected.messages.end(),[](const auto& message){
                return message.role==MessageRole::assistant||message.role==MessageRole::tool;
            })&&reads_.store_.root_budget(reads_.lease_.root_run_id).get().model_calls_reserved==1;
    }
    auto candidate=prepare_request(cancel,nullptr,limit.max_input_tokens,compact);
    const auto same_tool=[](const ModelToolDefinition& left,const ModelToolDefinition& right){
        return left.name==right.name&&left.description==right.description&&left.input_schema_json==right.input_schema_json;
    };
    const auto tool_content_bytes=[](const ModelRequest& request){
        std::size_t bytes=0;
        for(const auto& message:request.messages)if(message.role==MessageRole::tool)bytes+=message.content.size();
        return bytes;
    };
    // A reduction must come from the native palette or stored observations.
    // The model host separately verifies that the exact request became smaller.
    if(candidate.recovery_read||candidate.canonical_window)return {};
    if(!compact&&(!std::equal(candidate.tools.begin(),candidate.tools.end(),rejected.tools.begin(),rejected.tools.end(),same_tool)||
       tool_content_bytes(candidate)>=tool_content_bytes(rejected)))return {};
    std::lock_guard lock(reads_.mutex_);
    reads_.check(cancel);
    if(reads_.admitted_attempt_!=attempt||chat_input_recovery_||reads_.recovered_chat_input_limit_)return {};
    chat_input_recovery_=ChatInputRecovery{attempt,context_digest(encode_agent_model_request(rejected)),
        limit.max_input_tokens,compact,candidate};
    return candidate;
}
ModelRequest AgentWorkerCodingContext::rebuild_chat_input(const std::string& attempt,const ModelRequest& rejected,
        std::stop_token cancel){
    std::lock_guard lock(reads_.mutex_);
    reads_.check(cancel);
    if(!chat_input_recovery_||reads_.admitted_attempt_!=attempt||chat_input_recovery_->rejected_attempt!=attempt||
       chat_input_recovery_->rejected_request_binding!=context_digest(encode_agent_model_request(rejected)))
        throw Conflict("Coding input rebuild differs from its pending rejected request");
    const auto& lease=reads_.lease();
    const auto claim=reads_.store_.agent_worker_model_claim(lease.root_run_id,attempt).get();
    if(claim.spec.generation!=lease.generation||claim.spec.owner_run_id!=lease.owner_run_id||claim.state!="rejected")
        throw Conflict("Coding input rebuild lacks its exact backend rejection receipt");
    reads_.check(cancel);
    if(chat_input_recovery_->compact_palette)
        reads_.store_.append_event(lease.owner_run_id,"agent.chat_input_recovery_compacted",
            Json{{"rejected_attempt_id",attempt},{"max_input_tokens",chat_input_recovery_->input_limit}}.dump()).get();
    reads_.recovered_chat_input_limit_=chat_input_recovery_->input_limit;
    reads_.compact_chat_input_recovered_=chat_input_recovery_->compact_palette;
    auto candidate=std::move(chat_input_recovery_->request);
    chat_input_recovery_.reset();
    return candidate;
}
void AgentWorkerCodingContext::validate_completion(const ModelRequest& request,const ModelCompletion& response){
    std::lock_guard lock(reads_.mutex_);
    if(!reads_.compact_chat_input_recovered_)return;
    for(const auto& call:response.tool_calls){
        if(std::none_of(request.tools.begin(),request.tools.end(),[&](const auto& tool){return tool.name==call.name;}))
            throw ModelProtocolError("Model returned a tool outside the compact native catalogue");
        if(call.name!="run_process")continue;
        const auto arguments=Json::parse(call.arguments_json,nullptr,false);
        if(!arguments.is_object()||(arguments.contains("background")&&arguments["background"]!=false)||
           (arguments.contains("persistent")&&arguments["persistent"]!=false))
            throw ModelProtocolError("Compact input recovery permits only foreground processes");
    }
}
void AgentWorkerCodingContext::admit(const std::string& attempt,const ModelRequest& request,std::stop_token cancel){
    ModelRequest read_request;
    if(encode_agent_model_request(prepare_request(cancel,&read_request))!=encode_agent_model_request(request))
        throw Conflict("Coding request changed backend history, guidance or catalogue");
    reads_.admit(attempt,read_request,cancel,&request);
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
    if(call.attempt_id==literal_read_recovery_attempt_)
        reads_.recovered_literal_read_call_id_=call.call_id;
    if(observed_reads_.size()==max_observed_reads)observed_reads_.pop_front();
    observed_reads_.push_back({call.call_id,call.arguments_json,result.output_json,call.folder_id,value["path"].get<std::string>()});
    return result;
}
AgentWorkerCodingContext::ObservedContent AgentWorkerCodingContext::observations_in(const ModelRequest& request)const{
    ObservedContent content_by_file;
    if(request.canonical_window)return content_by_file;

    const ModelMessage* assistant=nullptr;
    for(auto current=active_user_window(request);current!=request.messages.end();++current){
        if(current->role!=MessageRole::tool){
            assistant=&*current;
            continue;
        }
        const auto* call=matching_tool_call(assistant,*current,"read_file");
        if(!call)continue;
        const auto observed=std::find_if(observed_reads_.rbegin(),observed_reads_.rend(),[&](const auto& read){
            return read.call_id==call->id&&read.arguments_json==call->arguments_json&&
                includes_observed_read(current->content,read.output_json);
        });
        if(observed==observed_reads_.rend())continue;
        auto content=Json::parse(observed->output_json).at("content").get<std::string>();
        content_by_file.insert_or_assign(ObservedFile{observed->folder_id,observed->path},std::move(content));
    }
    return content_by_file;
}
void AgentWorkerCodingContext::bind_observed_edits(const std::string& attempt,const ModelRequest& request){
    std::lock_guard lock(reads_.mutex_);
    if(reads_.admitted_attempt_!=attempt)throw Conflict("Observed line edits require the current admitted model attempt");
    observed_edit_attempt_.clear();
    delivered_edit_content_=observations_in(request);
    if(!request.canonical_window)observed_edit_attempt_=attempt;
    if(request.recovery_read)literal_read_recovery_attempt_=attempt;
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
// Report only bytes from a complete read delivered to this model attempt.
// The recovery's file/content binding is rechecked in the next request.
void AgentWorkerCodingContext::remember_edit_anchor_source(const AgentFileToolInvocation& call,
        const AgentFileToolResult& result,const ObservedFile& target,std::string_view old_text){
    if(call.attempt_id!=observed_edit_attempt_||old_text.size()>max_recovery_anchor_bytes||
       old_text.find_first_not_of(" \t\r\n")==std::string_view::npos)return;
    const ObservedContent::value_type* source=nullptr;
    for(const auto& item:delivered_edit_content_){
        if(item.first.first!=target.first||item.second.find(old_text)==std::string::npos)continue;
        if(source||WorkspaceTools::same_relative_path(item.first.second,target.second))return;
        source=&item;
    }
    if(!source)return;
    auto feedback=Json{{"old_text_read_from",source->first.second},{"requested_path",target.second},
        {"guidance","The old_text matches a previous read of a different file. Check the requested destination and use a short unique anchor copied from that destination."}}.dump();
    if(feedback.size()+sizeof(",\"native_edit_feedback\":")>max_recovery_addition_bytes)return;
    literal_edit_recovery_=LiteralEditRecovery{call.attempt_id,call.call_id,call.arguments_json,result.output_json,
        source->first,source->second,std::move(feedback),{}};
}
void AgentWorkerCodingContext::remember_literal_edit_recovery(const AgentFileToolInvocation& call,const AgentFileToolResult& result){
    literal_edit_recovery_.reset();
    const auto previous=std::move(unobserved_literal_miss_);
    unobserved_literal_miss_.reset();
    if(result.success)return;
    if(result.output_json==invalid_native_file_arguments){
        const auto args=Json::parse(call.arguments_json,nullptr,false);
        if(!args.is_object()||args.contains("path"))return;
        auto feedback=Json{{"missing_required",Json::array({"path"})},
            {"guidance","Include path as the exact workspace-relative file path you intend to edit. Submit a fresh edit_file call with path and the edit arguments. The edit still requires approval."}}.dump();
        literal_edit_recovery_=LiteralEditRecovery{call.attempt_id,call.call_id,call.arguments_json,result.output_json,
            {},{},std::move(feedback),{}};
        return;
    }
    if(!reads_.policy_.observed_line_edits)return;
    const auto output=Json::parse(result.output_json,nullptr,false);
    if(!output.is_object()||!output.contains("error")||!output["error"].is_object()||
       !output["error"].contains("code")||output["error"]["code"]!="edit_literal_mismatch")
        return;

    const auto args=Json::parse(call.arguments_json,nullptr,false);
    if(!args.is_object()||args.contains("observed_lines")||
       !args.contains("old_text")||!args["old_text"].is_string()||
       !args.contains("new_text")||!args["new_text"].is_string()||
       (args.contains("expected_occurrences")&&args["expected_occurrences"]!=1))
        return;
    const auto& path=args.at("path").get_ref<const std::string&>();
    const ObservedFile file{call.folder_id,path};
    // A verified same-file range or an already required reread takes priority.
    remember_edit_anchor_source(call,result,file,args["old_text"].get_ref<const std::string&>());
    auto observed=observed_edit_content(call);
    if(!observed){
        if(!literal_read_recovery_attempt_.empty())return;
        const auto normalized=args.dump();
        unobserved_literal_miss_=UnobservedLiteralMiss{call.attempt_id,normalized,file};
        if(!previous||previous->attempt_id==call.attempt_id||previous->file!=file||
           previous->normalized_arguments!=normalized)
            return;

        ModelRecoveryRead read{path,args.contains("folder_id")?std::optional{call.folder_id}:std::nullopt};
        Json read_arguments={{"path",path}};
        if(read.folder_id)read_arguments["folder_id"]=*read.folder_id;
        auto feedback=Json{{"required_tool","read_file"},{"required_arguments",std::move(read_arguments)},
            {"guidance","The same edit failed twice. Call read_file once with these exact arguments to inspect current bytes."}}.dump();
        if(feedback.size()+sizeof(",\"native_edit_feedback\":")>max_recovery_addition_bytes)return;
        literal_edit_recovery_=LiteralEditRecovery{call.attempt_id,call.call_id,call.arguments_json,result.output_json,
            file,{},std::move(feedback),std::move(read)};
        return;
    }
    const auto range=literal_recovery_range(*observed,args["old_text"].get_ref<const std::string&>());
    if(!range)return;
    auto replacement=args["new_text"].get<std::string>();
    replacement+=range->retained_terminator;
    if(replacement==range->selected_bytes||Json(replacement).dump().size()>max_recovery_replacement_json_bytes)
        return;

    Json suggested={{"path",path},{"observed_lines",{{"start",range->start},{"end",range->end}}},
                    {"new_text",std::move(replacement)}};
    if(args.contains("folder_id"))suggested["folder_id"]=call.folder_id;
    auto feedback=Json{{"suggested_arguments",std::move(suggested)},
        {"guidance","Review the suggested arguments before submitting a fresh edit_file call. The edit still requires controller approval."}}.dump();
    if(feedback.size()+sizeof(",\"native_edit_feedback\":")>max_recovery_addition_bytes)return;
    literal_edit_recovery_=LiteralEditRecovery{call.attempt_id,call.call_id,call.arguments_json,result.output_json,
        file,std::move(*observed),std::move(feedback),{}};
}
void AgentWorkerCodingContext::project_literal_edit_recovery(ModelRequest& request){
    std::lock_guard lock(reads_.mutex_);
    if(!literal_edit_recovery_||literal_edit_recovery_->attempt_id!=reads_.admitted_attempt_)return;
    const auto& recovery=*literal_edit_recovery_;
    const auto active_end=std::make_reverse_iterator(active_user_window(request));
    const auto assistant=std::find_if(request.messages.crbegin(),active_end,
        [](const auto& message){return message.role!=MessageRole::tool;});
    if(assistant==active_end||assistant->role!=MessageRole::assistant)return;

    for(auto current=request.messages.begin()+(assistant.base()-request.messages.cbegin());current!=request.messages.end();++current){
        if(current->tool_call_id!=recovery.call_id||current->content!=recovery.output_json)continue;
        const auto* call=matching_tool_call(&*assistant,*current,"edit_file");
        if(!call||call->arguments_json!=recovery.arguments_json)continue;
        if(recovery.required_read){
            if(!literal_read_recovery_attempt_.empty()||assistant->tool_calls.size()!=1||
               observations_in(request).contains(recovery.file))
                return;
            request.recovery_read=recovery.required_read;
        }else if(recovery.output_json!=invalid_native_file_arguments){
            const auto current_observations=observations_in(request);
            const auto source=current_observations.find(recovery.file);
            if(source==current_observations.end()||source->second!=recovery.observed_content)return;
        }
        auto projected=Json::parse(current->content);
        projected["native_edit_feedback"]=Json::parse(recovery.feedback_json);
        current->content=projected.dump();
        return;
    }
}
AgentFileToolResult AgentWorkerCodingContext::invoke(const AgentFileToolInvocation& call,std::stop_token cancel){
    std::unique_lock lock(reads_.mutex_,std::try_to_lock);if(!lock.owns_lock())throw Conflict("Coding workspace is busy");
    reads_.check(cancel);if(call.attempt_id!=reads_.admitted_attempt_)throw Conflict("File call lacks its actually admitted guidance window");
    auto result=files_->invoke(call,cancel);
    if(!reads_.policy_.context&&call.tool_name=="edit_file")
        remember_literal_edit_recovery(call,result);
    return result;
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
    if(claim.spec.generation!=reads_.lease_.generation||claim.spec.owner_run_id!=reads_.lease_.owner_run_id||claim.state!="responded")throw Conflict("Process join requires its actual final model response");
    const auto finish=decode_agent_model_completion(claim.actual_response_json).finish_reason;
    if(finish!="stop"){
        const auto budget=reads_.store_.root_budget(reads_.lease_.root_run_id).get();
        if(finish!="tool_calls"||reads_.lease_.root_run_id!=reads_.lease_.owner_run_id||
           budget.model_calls_reserved!=budget.spec.max_model_calls)
            throw Conflict("Process join requires a final response or the last funded tool turn");
    }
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

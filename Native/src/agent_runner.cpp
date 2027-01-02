#include "agentflow/agent_length_recovery.hpp"
#include "source_review.hpp"
#include "turn_goal.hpp"
#include "agentflow/draft_progress.hpp"
#include "agentflow/agent_coding_workflow.hpp"
#include "agentflow/invalid_tool_arguments.hpp"
#include "agentflow/mcp_client_factory.hpp"
#include "agentflow/agent_runner.hpp"
#include "provider_transport_diagnostic.hpp"
#include "agentflow/agent_terminal_handoff.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/agent_worker_model_host.hpp"
#include "agentflow/agent_file_tool_host.hpp"
#include "agentflow/agent_process_tool_host.hpp"
#include "agentflow/agent_read_tool_host.hpp"
#include "agentflow/agent_guidance_tool_host.hpp"
#include "agentflow/agent_callable_tool_host.hpp"
#include "agentflow/agent_remote_tool_host.hpp"
#include "nlohmann/json.hpp"
#include "agentflow/edit_executor.hpp"
#include "agentflow/mcp_tool_registry.hpp"
#include "agentflow/mcp_run_subscription_observer.hpp"
#include "agentflow/a2a_tool_registry.hpp"
#include "agentflow/json_schema.hpp"
#include "agentflow/a2a_agent_registry.hpp"
#include "agentflow/create_executor.hpp"
#include "agentflow/patch_tool.hpp"
#include "agentflow/restore_executor.hpp"
#include "agentflow/schema_worker.hpp"
#include "agentflow/repository_instruction_context.hpp"
#include "agentflow/mcp_wire.hpp"
#include "agentflow/delegation_executor.hpp"
#include "agentflow/dynamic_plan_executor.hpp"
#include "agentflow/agent_authority.hpp"
#include "agentflow/agent_definitions.hpp"
#include "agentflow/run_executor.hpp"
#include "agentflow/permission_waiter.hpp"
#define NOMINMAX
#include <windows.h>
#include <random>
#include <sstream>
#include <iomanip>
#include <algorithm>
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <thread>
#include <map>
#include <set>
#include <filesystem>

namespace agentflow {
std::string default_agent_instructions(){return session_prompts::identity;}

namespace {
using Json=nlohmann::json;
template<class Host> std::unique_ptr<Host> checked_tool_host(std::unique_ptr<Host> host){
    if(!host)throw std::runtime_error("Configured agent tool owner is unavailable");
    return host;
}
constexpr std::string_view instruction_prefix="\n\nBackend-configured agent instructions (native permissions and execution evidence remain authoritative):\n";
std::string operation_id() {std::random_device random;std::ostringstream value;value<<std::hex<<std::setfill('0');for(int i=0;i<4;++i) value<<std::setw(8)<<random();return value.str();}
std::string public_context_usage(const std::string& raw){
    const auto actual=Json::parse(raw);if(actual.is_null())return "null";
    if(!actual.is_object())throw ModelProtocolError("Stored compaction usage has no valid public shape");
    auto result=Json::object();
    for(const auto* key:{"input_tokens","output_tokens","total_tokens"})if(actual.contains(key))result[key]=actual.at(key);
    for(const auto* key:{"input_tokens_details","output_tokens_details"})if(actual.contains(key)){
        auto details=Json::object();const auto& value=actual.at(key);
        if(value.is_null()){result[key]=nullptr;continue;}
        if(!value.is_object())throw ModelProtocolError("Stored compaction usage details are invalid");
        for(const auto* name:{"cached_tokens","reasoning_tokens"})if(value.contains(name))details[name]=value.at(name);
        result[key]=std::move(details);
    }
    return result.dump();
}
void cancelled(std::stop_token token) {if(token.stop_requested()) throw TransportCancelled("Agent cancelled");}
ModelMessage message(const Message& stored) {return model_message_from_history(stored);}
Json assistant(const ModelCompletion& result,const std::string& model,std::int64_t elapsed_ms,std::optional<std::int64_t> first_token_ms) {
    return Json::parse(format_agent_model_assistant(result,model,elapsed_ms,first_token_ms));
}
std::string execution_identity(const AgentSettings& settings,const std::string& model){
    auto context=provider_context_json(settings,model);if(!context.empty())return context;
    const char* wire=settings.provider.wire==ProviderWire::responses?"responses":settings.provider.wire==ProviderWire::anthropic_messages?"anthropic-messages":settings.provider.wire==ProviderWire::gemini_generate_content?"gemini-generate-content":"chat-completions";
    auto identity=Json{{"wire",wire},{"model_id",model.empty()?settings.provider.model:model}};
    if(settings.provider.chat_dialect==ChatDialect::deepseek)identity["chat_dialect"]="deepseek";
    else if(settings.provider.chat_dialect==ChatDialect::mistral)identity["chat_dialect"]="mistral";
    else if(settings.provider.chat_dialect!=ChatDialect::openai)throw std::invalid_argument("Invalid native chat dialect");
    return identity.dump();
}
std::optional<WorkspaceMembershipSnapshot> saved_workspace_membership(AgentRunJournal& journal,const std::string& owner){
    std::optional<WorkspaceMembershipSnapshot> result;
    for(const auto& event:journal.events(owner).get())if(event.kind=="agent.workspace_membership"){
        if(result)throw ToolAccessDenied("Run contains duplicate workspace membership snapshots");
        const auto value=Json::parse(event.json);
        if(!value.is_object()||!value.contains("workspace_id")||!value["workspace_id"].is_string()||
            !value.contains("revision")||!value["revision"].is_number_integer()||!value.contains("folders")||!value["folders"].is_array()||
            value["folders"].empty()||value["folders"].size()>256)
            throw ToolAccessDenied("Saved workspace membership snapshot is invalid");
        WorkspaceMembershipSnapshot snapshot;snapshot.workspace_id=value["workspace_id"].get<std::string>();snapshot.revision=value["revision"].get<std::int64_t>();
        for(const auto& folder:value["folders"]){if(!folder.is_object()||!folder.contains("folder_id")||!folder["folder_id"].is_string()||!folder.contains("root")||!folder["root"].is_string())throw ToolAccessDenied("Saved workspace folder binding is invalid");snapshot.folders.push_back({folder["folder_id"].get<std::string>(),folder["root"].get<std::string>()});}
        result=std::move(snapshot);
    }
    return result;
}

}
AgentRunner::AgentRunner(PersistenceService& persistence,AgentSettings settings,std::shared_ptr<DelegationExecutor> delegation,
    std::shared_ptr<DynamicPlanExecution> planning,bool preserve_dynamic_child_planning_policy,
    std::shared_ptr<AgentModelGateway> model_gateway,std::shared_ptr<AgentBackendCatalog> backend_catalog,std::shared_ptr<AgentToolHostFactory> tool_hosts)
    :AgentRunner(persistence,persistence,persistence,std::move(settings),std::move(delegation),std::move(planning),preserve_dynamic_child_planning_policy,std::move(model_gateway),std::move(backend_catalog),std::move(tool_hosts)){}
AgentRunner::AgentRunner(AgentRunJournal& journal,PersistenceService& persistence,AgentSettings settings,
    std::shared_ptr<DelegationExecutor> delegation,std::shared_ptr<DynamicPlanExecution> planning,
    bool preserve_dynamic_child_planning_policy,std::shared_ptr<AgentModelGateway> model_gateway,std::shared_ptr<AgentBackendCatalog> backend_catalog,std::shared_ptr<AgentToolHostFactory> tool_hosts)
    :AgentRunner(journal,persistence,persistence,std::move(settings),std::move(delegation),std::move(planning),preserve_dynamic_child_planning_policy,std::move(model_gateway),std::move(backend_catalog),std::move(tool_hosts)){}
AgentRunner::AgentRunner(AgentRunJournal& journal,AgentContextJournal& context_journal,PersistenceService& persistence,AgentSettings settings,
    std::shared_ptr<DelegationExecutor> delegation,std::shared_ptr<DynamicPlanExecution> planning,
    bool preserve_dynamic_child_planning_policy,std::shared_ptr<AgentModelGateway> model_gateway,std::shared_ptr<AgentBackendCatalog> backend_catalog,std::shared_ptr<AgentToolHostFactory> tool_hosts)
    :AgentRunner(journal,context_journal,settings,AgentRunnerPorts{
        model_gateway?std::move(model_gateway):make_persistence_agent_model_gateway(settings.model_store(persistence),settings.credential),
        backend_catalog?std::move(backend_catalog):make_persistence_agent_backend_catalog(persistence),
        tool_hosts?std::move(tool_hosts):make_persistence_agent_tool_host_factory(journal,persistence),
        make_persistence_agent_backend_runtime(persistence)},std::move(delegation),std::move(planning),preserve_dynamic_child_planning_policy){}
AgentRunner::AgentRunner(AgentRunJournal& journal,AgentContextJournal& context_journal,AgentSettings settings,AgentRunnerPorts ports,
    std::shared_ptr<DelegationExecutor> delegation,std::shared_ptr<DynamicPlanExecution> planning,bool preserve_dynamic_child_planning_policy)
    :journal_(journal),context_journal_(context_journal),settings_(std::move(settings)),
     model_gateway_(std::move(ports.model)),backend_catalog_(std::move(ports.catalog)),tool_hosts_(std::move(ports.tools)),backend_runtime_(std::move(ports.runtime)),
     read_workspace_(ports.coding_workspace?std::static_pointer_cast<AgentRunnerReadWorkspace>(ports.coding_workspace):ports.read_workspace),coding_workspace_(std::move(ports.coding_workspace)),delegation_(std::move(delegation)),planning_(std::move(planning)) {
    if(!model_gateway_||!backend_catalog_||!tool_hosts_||!backend_runtime_)throw std::invalid_argument("Agent execution requires every explicit backend port");
    if(coding_workspace_&&ports.read_workspace)throw std::invalid_argument("Coding and read-only workspace admissions cannot be combined");
    if(read_workspace_){
        const auto identity=read_workspace_->workspace_id();if(identity.empty()||identity.size()>256||read_workspace_->workspace_revision()<1||read_workspace_->workspace_revision()>9007199254740991LL||(identity!="workspace:none"&&settings_.provider.tools!=Capability::supported))throw std::invalid_argument("Invalid admitted read workspace port");
        if(settings_.workspace||settings_.workspace_membership_snapshot||settings_.approved_edits||settings_.a2a_enabled||!settings_.mcp_servers.empty()||!settings_.process_profiles.empty()||!settings_.language_servers.empty()||settings_.language_server_registry||settings_.language_server_dispatch||settings_.delegation||settings_.delegated_execution||settings_.graph_execution||settings_.planning||settings_.context||settings_.provider_identity||settings_.tool_allowlist||!settings_.xlang_python_tools.empty()||!settings_.instructions.empty()||!settings_.instruction_policy.instructions.empty()||settings_.instruction_policy.revision||!settings_.permission_rules.empty()||!settings_.inherited_permission_rule_layers.empty())throw std::invalid_argument("Admitted read workspace cannot acquire local execution owners or replacement policy");
    }
    if(settings_.instruction_policy.instructions.size()>32768 || settings_.instruction_policy.instructions.find('\0')!=std::string::npos || settings_.instruction_policy.revision<0 || settings_.instruction_policy.revision>9007199254740991 || (!settings_.instruction_policy.instructions.empty() && settings_.instruction_policy.revision==0))throw std::invalid_argument("Invalid backend instruction policy");
    if(!settings_.instruction_policy.instructions.empty() && settings_.instructions.size()+settings_.instruction_policy.instructions.size()+instruction_prefix.size()>65536)throw std::invalid_argument("Combined agent instructions exceed limits");
    if((settings_.provider.model.empty()&&!settings_.provider_identity) || settings_.provider.endpoint.empty() || settings_.max_turns==0 || settings_.max_turns>128 || settings_.instructions.size()>65536 || settings_.run_timeout.count()<=0 || settings_.run_timeout.count()>3600000)
        throw std::invalid_argument("Invalid agent configuration");
    if(settings_.workspace) {
        if(settings_.provider.tools!=Capability::supported) throw std::invalid_argument("Workspace agent requires declared model tool capability");
        workspace_=std::make_unique<WorkspaceTools>(*settings_.workspace);
    }
    if(settings_.approved_edits && !workspace_) throw std::invalid_argument("Approved edits require a workspace");
    if(!settings_.process_profiles.empty()) {
        if(!workspace_)throw std::invalid_argument("Process profiles require a verified workspace");
        process_=checked_tool_host(backend_runtime_->process(*workspace_,*settings_.workspace,settings_.process_profiles));
        settings_.process_profiles=process_->profiles();
    }
    if(!settings_.language_servers.empty()){
        if(!workspace_)throw std::invalid_argument("Language servers require a verified workspace");
        language_servers_=settings_.language_server_registry;
        if(!language_servers_)language_servers_=std::make_shared<LanguageServerToolRegistry>(*workspace_,settings_.language_servers);
        settings_.language_servers=language_servers_->profiles();
    }else if(settings_.language_server_registry)throw std::invalid_argument("Language-server runtime was supplied without registered profiles");
    if(settings_.mcp_servers.size()>16)throw std::invalid_argument("MCP server count exceeds limits");
    std::set<std::string> mcp_ids;
    for(const auto& server:settings_.mcp_servers){if(server.id.empty() || server.revision<=0 || !mcp_ids.insert(server.id).second)throw std::invalid_argument("Invalid registered MCP configuration");if(server.enabled && !workspace_)throw std::invalid_argument("MCP execution requires a verified workspace and model tool capability");}
    if(settings_.selectable_models.size()>64) throw std::invalid_argument("Model catalogue exceeds limits");
    for(const auto& model:models()) if(model.empty() || model.size()>256 || model.find('\0')!=std::string::npos) throw std::invalid_argument("Invalid configured model ID");
    if(settings_.delegation){const auto& policy=*settings_.delegation;if(!workspace_||policy.preset_id!="workspace.inspect"||policy.preset_revision!=1||policy.max_children<1||policy.max_children>8||policy.max_parallel<1||policy.max_parallel>2||policy.max_model_calls<1||policy.max_model_calls>(settings_.planning?96u:32u)||policy.max_leaf_turns<1||policy.max_leaf_turns>4)throw std::invalid_argument("Invalid registered agent delegation policy");}
    if(settings_.planning){auto& policy=*settings_.planning;
        if(!workspace_||!planning_||policy.max_nodes<1||policy.max_nodes>32||policy.max_revisions<1||policy.max_revisions>16||
            policy.max_humans<1||policy.max_humans>8||policy.change_bytes<1||policy.change_bytes>262144||
            policy.human_expiry_ms<1||policy.human_expiry_ms>900000||policy.max_parent_turns<1||policy.max_parent_turns>96)throw std::invalid_argument("Invalid registered dynamic planning policy");
        // Offering planning must not halve the ordinary coding allowance.
        // Honor both registered limits; all parent/child attempts still share
        // the root's separate total-call budget. Children preserve the frozen
        // parent policy because their own run limits are captured separately.
        if(!preserve_dynamic_child_planning_policy)policy.max_parent_turns=static_cast<std::int64_t>(std::min(settings_.max_turns,static_cast<std::size_t>(policy.max_parent_turns)));
    }
    if(settings_.context&&!settings_.provider.model.empty()){
        if(settings_.max_turns>32)throw std::invalid_argument("Context-enabled ordinary agents require bounded logical turns");
        ContextManager validate(journal_,context_journal_,settings_.provider,*settings_.context,message);
    }
}
AgentRunner::~AgentRunner()=default;
WorkspaceMembershipSnapshot AgentRunner::workspace_membership_snapshot()const{
    if(settings_.workspace_membership_snapshot)return settings_.workspace_membership_snapshot();
    if(!workspace_)throw RunUnavailable("Workspace membership requires an opened root");
    return {workspace_->identity(),1,{{workspace_->identity(),workspace_->root_path()}}};
}
std::vector<std::string> AgentRunner::models() const {
    std::vector<std::string> result;
    if(!settings_.provider.model.empty())result.push_back(settings_.provider.model);
    for(const auto& model:settings_.selectable_models) if(std::find(result.begin(),result.end(),model)==result.end()) result.push_back(model);
    return result;
}
AgentSettings effective_agent_settings(const AgentSettings& settings,const std::string& selected_instructions,const std::optional<std::vector<std::string>>& selected_tools,const std::vector<AgentPermissionRule>& selected_permissions){
    if(selected_instructions.size()>32768||selected_instructions.find('\0')!=std::string::npos)throw std::invalid_argument("Selected agent instructions exceed limits");
    auto effective=settings;
    if(!selected_instructions.empty())effective.instructions+="\n\nSelected agent instructions (trusted backend snapshot):\n"+selected_instructions;
    if(selected_tools)effective.tool_allowlist=selected_tools;
    validate_agent_tool_allowlist(effective.tool_allowlist);
    for(const auto& layer:effective.inherited_permission_rule_layers)validate_agent_permission_rules(layer);
    validate_agent_permission_rules(effective.permission_rules);validate_agent_permission_rules(selected_permissions);
    if(!effective.permission_rules.empty())effective.inherited_permission_rule_layers.push_back(effective.permission_rules);
    effective.permission_rules.clear();
    if(!selected_permissions.empty())effective.inherited_permission_rule_layers.push_back(selected_permissions);
    return effective;
}
std::string provider_context_json(const AgentSettings& settings,const std::string& model_id){
    if(!settings.provider_identity)return {};
    const auto& identity=*settings.provider_identity;
    const auto wire=settings.provider.wire==ProviderWire::responses?"responses":settings.provider.wire==ProviderWire::anthropic_messages?"anthropic-messages":settings.provider.wire==ProviderWire::gemini_generate_content?"gemini-generate-content":"chat-completions";
    return nlohmann::json{{"profile_id",identity.profile_id},{"profile_revision",identity.profile_revision},{"route_id",identity.route_id},{"provider",identity.provider},{"wire",wire},{"model_id",model_id.empty()?settings.provider.model:model_id}}.dump();
}
std::optional<RootBudgetSpec> AgentRunner::execution_budget(const std::string& model_id)const{
    if(read_workspace_){
        const auto captured=read_workspace_->provider_identity_json();
        const auto identity=Json::parse(captured),selected=Json::parse(execution_identity(settings_,model_id));
        // The native backend has already validated this public identity. Keep
        // its complete bytes, including profile revision/route, while checking
        // that local model controls still select the captured model and wire.
        if(identity.at("model_id")!=selected.at("model_id")||identity.at("wire")!=selected.at("wire")||
           (identity.size()!=6&&identity!=selected))throw Conflict("Read worker model differs from captured provider identity");
        const auto policy=read_workspace_->execution_policy_id();
        if(policy=="native.dynamic-plan"){const auto budget=read_workspace_->captured_budget();if(!planning_||!planning_->healthy()||!budget||budget->policy_id!=policy||budget->policy_revision!=1||budget->workspace_identity!=read_workspace_->workspace_id()||Json::parse(budget->provider_identity_json)!=identity||budget->max_children<1||budget->max_children>32||budget->max_parallel<1||budget->max_parallel>2||budget->max_model_calls!=static_cast<std::int64_t>(settings_.max_turns)||budget->wall_limit_ms!=settings_.run_timeout.count())throw Conflict("Worker planning budget differs from its captured SDK policy");return budget;}
        if(policy=="native.delegation"){const auto budget=read_workspace_->captured_budget();if(!budget||budget->policy_id!=policy||budget->policy_revision!=1||budget->workspace_identity!=read_workspace_->workspace_id()||Json::parse(budget->provider_identity_json)!=identity||budget->max_children<1||budget->max_children>8||budget->max_parallel<1||budget->max_parallel>2||budget->max_model_calls!=static_cast<std::int64_t>(settings_.max_turns)||budget->wall_limit_ms!=settings_.run_timeout.count())throw Conflict("Worker delegation budget differs from captured policy");return budget;}
        if(policy!="native.direct-agent"&&policy!="native.context")throw Conflict("Unsupported captured worker execution policy");
        return RootBudgetSpec{policy,1,read_workspace_->workspace_id(),captured,0,0,
            static_cast<std::int64_t>(std::min(settings_.max_turns,std::size_t{policy=="native.direct-agent"?96u:32u})),settings_.run_timeout.count()};
    }
    if((!settings_.delegation||!delegation_)&&(!settings_.planning||!planning_)){
        if(!settings_.context)return RootBudgetSpec{"native.direct-agent",1,read_workspace_?read_workspace_->workspace_id():(workspace_?workspace_->identity():"workspace:none"),
            execution_identity(settings_,model_id),0,0,static_cast<std::int64_t>(std::min(settings_.max_turns,std::size_t{96})),settings_.run_timeout.count()};
        return RootBudgetSpec{"native.context",1,workspace_?workspace_->identity():"workspace:none",
            execution_identity(settings_,model_id),0,0,32,settings_.run_timeout.count()};
    }
    const auto policy=settings_.delegation.value_or(AgentDelegationPolicy{});const auto context=execution_identity(settings_,model_id);
    return RootBudgetSpec{settings_.planning?"native.dynamic-plan":"native.delegation",1,workspace_->identity(),context,static_cast<std::int64_t>(policy.max_children),static_cast<std::int64_t>(policy.max_parallel),static_cast<std::int64_t>(policy.max_model_calls),settings_.run_timeout.count()};
}
std::optional<DynamicPlanCapabilities> AgentRunner::execution_capabilities(const std::string& model_id,const std::string& selected_instructions,const std::optional<std::vector<std::string>>& selected_tools,const std::vector<AgentPermissionRule>& selected_permissions)const{
    if(!settings_.planning||!planning_)return {};
    const auto& model=model_id.empty()?settings_.provider.model:model_id;
    DynamicPlanCapabilities caps;static_cast<DynamicPlanningPolicy&>(caps)=*settings_.planning;
    caps.tool_catalog_json="{}";
    caps.workspace_identity=workspace_->identity();caps.provider_identity_json=execution_identity(settings_,model);
    auto admitted_settings=effective_agent_settings(settings_,selected_instructions,selected_tools,selected_permissions);
    admitted_settings.provider.model=model;
    caps.backend_identity=agent_authority_identity(admitted_settings,model,caps.workspace_identity,
        backend_catalog_->credential_versions(admitted_settings));
    DynamicPresetCapability inspect;inspect.id="workspace.inspect";
    for(const auto& definition:workspace_->definitions())inspect.tools.push_back(definition.name);
    for(const auto& definition:SkillContext::definitions())inspect.tools.push_back(definition.name);
    caps.presets.push_back(inspect);
    const auto a2a_catalog=backend_runtime_->a2a_catalog();
    const auto a2a_available=settings_.a2a_enabled&&std::any_of(a2a_catalog.entries.begin(),a2a_catalog.entries.end(),[](const auto& agent){return agent.enabled;});
    if(settings_.approved_edits||process_||a2a_available||std::any_of(settings_.mcp_servers.begin(),settings_.mcp_servers.end(),[](const auto& server){return server.enabled;})){
        auto coding=inspect;coding.id="workspace.coding";coding.readonly=false;
        if(settings_.approved_edits){coding.tools.push_back("edit_file");coding.tools.push_back("create_file");coding.tools.push_back("apply_patch");coding.tools.push_back("restore_operation");}
        if(process_){coding.tools.push_back("run_process");coding.tools.push_back("wait_process");}caps.presets.push_back(std::move(coding));
    }
    return caps;
}
std::string AgentRunner::admitted_dynamic_model(const std::string& root_id)const{
    if(!settings_.planning||!planning_)throw DynamicPlanUnavailable("Native dynamic planning is unavailable");
    const auto saved=journal_.root_budget(root_id).get();
    const auto identity=Json::parse(saved.spec.provider_identity_json);
    if(!identity.contains("model_id")||!identity["model_id"].is_string())throw DynamicPlanUnavailable("Dynamic owner has no selected model identity");
    const auto model=identity["model_id"].get<std::string>();const auto configured=models();
    if(std::find(configured.begin(),configured.end(),model)==configured.end())throw DynamicPlanUnavailable("Admitted dynamic model is no longer configured");
    return model;
}
void AgentRunner::validate_dynamic_owner(const std::string& root_id,const std::string& model_id,const std::string& selected_instructions,const std::optional<std::vector<std::string>>& selected_tools,const std::vector<AgentPermissionRule>& selected_permissions)const{
    const auto root=journal_.run(root_id).get();
    if(root.graph_root||!root.parent_id.empty()||!settings_.planning||!planning_)throw DynamicPlanUnavailable("Dynamic execution requires its ordinary root owner");
    const auto model=model_id.empty()?admitted_dynamic_model(root_id):model_id;
    std::optional<DynamicPlanCapabilities> current;
    try{current=execution_capabilities(model,selected_instructions,selected_tools,selected_permissions);}
    catch(const std::invalid_argument&){throw DynamicPlanUnavailable("Admitted dynamic credential metadata is unavailable");}
    const auto saved=journal_.dynamic_capabilities(root_id).get();
    const auto budget=journal_.root_budget(root_id).get();const auto expected=execution_budget(model);
    if(!current||!expected||saved.backend_identity!=current->backend_identity||saved.workspace_identity!=current->workspace_identity||
        saved.provider_identity_json!=current->provider_identity_json||budget.spec.policy_id!=expected->policy_id||
        budget.spec.policy_revision!=expected->policy_revision||budget.spec.max_children!=expected->max_children||
        budget.spec.max_parallel!=expected->max_parallel||budget.spec.max_model_calls!=expected->max_model_calls||
        budget.spec.wall_limit_ms!=expected->wall_limit_ms||budget.spec.workspace_identity!=saved.workspace_identity||
        budget.spec.provider_identity_json!=saved.provider_identity_json)
        throw DynamicPlanUnavailable("Admitted dynamic settings or credential metadata changed");
    try{for(const auto& profile:settings_.process_profiles){
        if(profile.executable_id.empty()||ForegroundProcess::executable_identity(profile.executable)!=profile.executable_id)
            throw DynamicPlanUnavailable("Admitted dynamic process binding changed");
    }}catch(const ProcessBeforeDispatchError&){throw DynamicPlanUnavailable("Admitted dynamic process binding is unavailable");}
      catch(const std::filesystem::filesystem_error&){throw DynamicPlanUnavailable("Admitted dynamic process binding is unavailable");}
}
Run AgentRunner::start(std::string id,std::string session_id,std::string prompt,const std::string& model_id,const std::optional<AgentDefinition>& selected_agent,const std::string& inbox_id,std::vector<PromptFileAttachment> attachments,std::int64_t expected_workspace_revision) {
    if(read_workspace_)throw RunUnavailable("Read workspace port executes only backend-admitted runs");
    if(prompt.empty() || prompt.size()>1024*1024) throw std::invalid_argument("Prompt must contain 1-1048576 UTF-8 bytes");
    auto input=Json{{"content",std::move(prompt)}};const auto context=provider_context_json(settings_,model_id);if(!context.empty())input["provider_context"]=Json::parse(context);
    if(!inbox_id.empty() && workspace_ && !expected_workspace_revision)
        expected_workspace_revision=workspace_membership_snapshot().revision;
    if(attachments.empty() && expected_workspace_revision>0 &&
        workspace_membership_snapshot().revision!=expected_workspace_revision)
        throw Conflict("Workspace membership changed before agent admission");
    if(!attachments.empty()){
        if(attachments.size()>32||!workspace_||expected_workspace_revision<1)throw ToolAccessDenied("Prompt attachments require current workspace membership admission");
        auto membership=workspace_membership_snapshot();
        if(membership.workspace_id!=workspace_->identity()||membership.folders.empty()||membership.folders.front().root!=workspace_->root_path())
            throw ToolAccessDenied("Workspace membership changed before prompt attachment capture");
        if(membership.revision!=expected_workspace_revision)throw Conflict("Workspace membership changed while selecting prompt attachments");
        WorkspaceToolSet tools(membership.workspace_id,membership.revision,std::move(membership.folders));
        auto captured=Json::array();std::size_t total_bytes=0;
        for(auto& attachment:attachments){
            if(attachment.path.empty()||attachment.path.size()>4096||attachment.path.find('\0')!=std::string::npos||
                attachment.folder_id.size()>256||attachment.name.size()>512||attachment.description.size()>4096||attachment.mention.size()>512||
                attachment.name.find('\0')!=std::string::npos||attachment.description.find('\0')!=std::string::npos||attachment.mention.find('\0')!=std::string::npos)
                throw std::invalid_argument("Invalid workspace file attachment metadata");
            const auto index=attachment.folder_id.empty()?std::size_t{0}:tools.folder_index(attachment.folder_id);
            const auto& folder=tools.folders().at(index);const auto snapshot=tools.folder_tools(index).read_file(attachment.path);
            if(snapshot.content.size()>512*1024-total_bytes)throw std::invalid_argument("Prompt attachments exceed the 512 KiB aggregate limit");
            total_bytes+=snapshot.content.size();
            captured.push_back({{"path",snapshot.path},{"folder_id",folder.folder_id},{"name",attachment.name.empty()?std::filesystem::path(snapshot.path).filename().string():attachment.name},
                {"description",attachment.description},{"mention",attachment.mention},{"content",snapshot.content}});
        }
        input["files"]=std::move(captured);
        std::string summary="Attached workspace files:";for(const auto& file:input["files"])summary+="\n- "+file["path"].get<std::string>();
        input["content"]=input["content"].get<std::string>()+"\n\n"+summary;
    }
    if(selected_agent){const auto& agent=*selected_agent;validate_agent_placement(agent);if(agent.id.empty()||agent.id.size()>64||agent.id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")!=std::string::npos||agent.revision<1||agent.revision>9007199254740991LL||agent.instructions.empty()||agent.instructions.size()>32768||agent.instructions.find('\0')!=std::string::npos||agent.model_id.size()>256||agent.model_id.find('\0')!=std::string::npos)throw std::invalid_argument("Invalid selected agent snapshot");validate_agent_tool_allowlist(agent.tools);input["agent_profile"]={{"id",agent.id},{"revision",agent.revision},{"model_id",agent.model_id}};if(!agent.placement.empty())input["agent_profile"]["placement"]=agent.placement;if(agent.tools)input["agent_profile"]["tools"]=*agent.tools;}
    auto serialized=input.dump();if(serialized.size()>2*1024*1024)throw std::invalid_argument("Prompt and file attachments exceed the 2 MiB persisted input limit");
    auto budget=execution_budget(model_id);
    const auto instructions=selected_agent?selected_agent->instructions:std::string{};
    const auto tools=selected_agent?selected_agent->tools:std::optional<std::vector<std::string>>{};
    const auto permissions=selected_agent?selected_agent->permissions:std::vector<AgentPermissionRule>{};
    auto capabilities=execution_capabilities(model_id,instructions,tools,permissions);
    if(!inbox_id.empty()&&budget&&workspace_&&backend_catalog_){
        auto settings=effective_agent_settings(settings_,instructions,tools,permissions);
        if(!model_id.empty())settings.provider.model=model_id;
        budget->inbox_authority=context_authority_identity(settings,settings.provider.model,workspace_->identity(),
            backend_catalog_->credential_versions(settings));
    }
    return journal_.start_prompt_run(std::move(id),std::move(session_id),std::move(serialized),std::move(budget),
        std::move(capabilities),inbox_id,expected_workspace_revision).get();
}
ContextBinding AgentRunner::context_binding(const std::string& model_id,const std::string& selected_instructions,const std::optional<std::vector<std::string>>& selected_tools,const std::vector<AgentPermissionRule>& selected_permissions)const{
    if(!settings_.context)throw RunUnavailable("This provider has no registered context strategy");
    const auto& selected=model_id.empty()?settings_.provider.model:model_id;
    const auto allowed=models();if(!settings_.provider_identity&&std::find(allowed.begin(),allowed.end(),selected)==allowed.end())throw std::invalid_argument("Context model is not configured");
    const auto& policy=settings_.context->compaction;
    const auto effective=effective_agent_settings(settings_,selected_instructions,selected_tools,selected_permissions);
    return {execution_identity(settings_,selected),context_authority_identity(effective,selected,
        workspace_?workspace_->identity():"workspace:none",backend_catalog_->credential_versions(effective)),
        policy.id,policy.revision,policy.strategy_id,policy.strategy_revision};
}
ContextControlSnapshot AgentRunner::context_status(const std::string& session,const std::string& model,const std::string& selected_instructions,const std::optional<std::vector<std::string>>& selected_tools,const std::vector<AgentPermissionRule>& selected_permissions)const{
    journal_.session(session).get();ContextControlSnapshot result;result.session_id=session;
    result.model_id=model.empty()?settings_.provider.model:model;result.enabled=settings_.context.has_value();
    if(!result.enabled)return result;
    const auto binding=context_binding(result.model_id,selected_instructions,selected_tools,selected_permissions);const ContextScope scope{ContextScopeKind::session,session};
    const auto observation=journal_.context_status_observation(scope,binding).get();
    result.automatic=settings_.context->compaction.automatic;result.head_revision=observation.head.revision;
    result.source_watermark=observation.source_watermark;
    if(const auto& manual=observation.current_manual)
        result.manual=ContextManualStatus{manual->id,manual->state};
    if(const auto& checkpoint=observation.checkpoint)
        result.checkpoint=ContextCompactionStatus{checkpoint->compaction_id,checkpoint->measured_elapsed_ms,
            checkpoint->measured_preparation_elapsed_ms,public_context_usage(checkpoint->actual_usage_json)};
    return result;
}
ContextProjection AgentRunner::compact_idle_context(const IdleContextOwnerRecord& owner,
    std::chrono::steady_clock::time_point deadline,const std::string& model,std::stop_token token,const std::string& selected_instructions,const std::optional<std::vector<std::string>>& selected_tools,const std::vector<AgentPermissionRule>& selected_permissions){
    const auto effective=effective_agent_settings(settings_,selected_instructions,selected_tools,selected_permissions);
    const auto binding=context_binding(model,selected_instructions,selected_tools,selected_permissions);const auto before_read=std::chrono::steady_clock::now();
    const auto current=journal_.idle_context_owner(owner.spec.id).get();
    if(current.state!="active"||current.spec.scope.kind!=ContextScopeKind::session||
       current.spec.binding!=binding||current.spec.manual_request_id!=owner.spec.manual_request_id||
       current.spec.scope!=owner.spec.scope||current.remaining_active_ms<1)
        throw ContextBindingChanged("Idle context preparation has no exact active owner");
    deadline=std::min(deadline,before_read+std::chrono::milliseconds(current.remaining_active_ms));
    const auto check=[&]{cancelled(token);if(std::chrono::steady_clock::now()>=deadline)throw RootBudgetDeadlineExceeded("Idle context preparation deadline elapsed");};
    check();auto provider=settings_.provider;if(!model.empty())provider.model=model;
    ModelRequest trusted;trusted.include_usage=provider.stream_usage==Capability::supported;trusted.max_output_tokens=settings_.max_output_tokens;
    auto instructions=effective.instructions;
    if(workspace_){RepositoryInstructionContext context(*workspace_,workspace_->repository_instructions(".",token));instructions+=context.prepare(token);}
    if(!settings_.instruction_policy.instructions.empty()){instructions.append(instruction_prefix);instructions+=settings_.instruction_policy.instructions;}
    if(instructions.size()>65536)throw ModelRequestCapacityExceeded("Current idle context instructions exceed limits");
    if(!instructions.empty())trusted.messages.push_back({MessageRole::system,std::move(instructions)});
    if(workspace_){trusted.tools=workspace_->definitions();for(auto& definition:SkillContext::definitions())trusted.tools.push_back(std::move(definition));}
    if(settings_.approved_edits){trusted.tools.push_back(EditExecutor::definition());trusted.tools.push_back(CreateExecutor::definition());trusted.tools.push_back(PatchTool::definition());trusted.tools.push_back(RestoreExecutor::definition());}
    if(process_){trusted.tools.push_back(process_->definition());trusted.tools.push_back(process_->wait_definition());trusted.tools.push_back(process_->stop_definition());}
    if(language_servers_)for(auto& definition:language_servers_->definitions())trusted.tools.push_back(std::move(definition));
    std::vector<std::shared_ptr<AgentMcpPeer>> peers;std::set<std::string> aliases;for(const auto& definition:trusted.tools)aliases.insert(definition.name);
    for(const auto& server:settings_.mcp_servers){
        if(!server.enabled)continue;check();
        auto runtime=backend_runtime_->connect_mcp(server,deadline,token);if(!runtime)throw std::runtime_error("Configured MCP runtime is unavailable");
        auto roots=settings_.workspace_membership_snapshot?settings_.workspace_membership_snapshot().folders:std::vector<WorkspaceToolFolder>{};
        runtime->discover(*workspace_,std::move(roots));
        for(const auto& definition:runtime->definitions()){
            if(trusted.tools.size()>=64||!aliases.insert(definition.name).second)throw ModelRequestCapacityExceeded("Idle model tool catalogue exceeds limits or has an alias collision");
            trusted.tools.push_back(definition);
        }
        peers.push_back(std::move(runtime));
    }
    if(delegation_&&settings_.delegation)trusted.tools.push_back(DelegationExecutor::definition());
    if(const auto planning=execution_capabilities(provider.model,selected_instructions,selected_tools,selected_permissions))for(auto& definition:context_dynamic_plan_tool_definitions(*planning))trusted.tools.push_back(std::move(definition));
    if(trusted.tools.size()>64)throw ModelRequestCapacityExceeded("Idle model tool catalogue exceeds limits");
    if(effective.tool_allowlist)std::erase_if(trusted.tools,[&](const auto& tool){return std::find(effective.tool_allowlist->begin(),effective.tool_allowlist->end(),tool.name)==effective.tool_allowlist->end();});
    if(context_binding(provider.model,selected_instructions,selected_tools,selected_permissions)!=binding)throw ContextBindingChanged("Idle context authority changed during preparation");
    check();ContextManager manager(journal_,context_journal_,*model_gateway_,provider,*settings_.context,message);
    return manager.compact_idle(current.spec.scope,binding,current.spec.id,trusted,nullptr,token,deadline);
}
Run AgentRunner::execute(const std::string& id,std::stop_token token,const std::string& model_id,
    std::shared_ptr<RootExecutionBudget> budget,const std::string& graph_instructions,
    std::optional<std::vector<std::string>> tool_allowlist,bool resume_dynamic_child,
    std::vector<AgentPermissionRule> permission_rules) {
    if(graph_instructions.size()>32768 || graph_instructions.find('\0')!=std::string::npos)throw std::invalid_argument("Graph agent instructions exceed limits");
    if(read_workspace_&&(!graph_instructions.empty()||tool_allowlist||resume_dynamic_child||!permission_rules.empty()))throw std::invalid_argument("Read workspace execution requires its captured backend policy");
    auto effective_tool_allowlist=tool_allowlist?tool_allowlist:settings_.tool_allowlist;
    validate_agent_tool_allowlist(effective_tool_allowlist);
    auto inherited_permission_layers=settings_.inherited_permission_rule_layers;
    if(!settings_.permission_rules.empty())inherited_permission_layers.push_back(settings_.permission_rules);
    const auto agent_permission_rules=permission_rules;
    for(const auto& layer:inherited_permission_layers)validate_agent_permission_rules(layer);
    validate_agent_permission_rules(agent_permission_rules);
    const auto permission_denied=[&](const std::string& action,const std::string& resource){
        for(const auto& layer:inherited_permission_layers)if(agent_permission_denies(layer,action,resource))return true;
        return agent_permission_denies(agent_permission_rules,action,resource);
    };
    auto execution_settings=effective_agent_settings(settings_,graph_instructions,tool_allowlist,agent_permission_rules);
    const auto admitted=journal_.run_for_execution(id).get();if(admitted.graph_root)throw std::invalid_argument("Graph roots require their owning graph executor");
    if(read_workspace_&&!admitted.parent_id.empty()&&coding_workspace_&&read_workspace_->execution_policy_id()!="native.graph-context"&&read_workspace_->execution_policy_id()!="native.dynamic-plan")throw std::invalid_argument("Delegated read worker cannot acquire coding authority");
    std::unique_ptr<WorkspaceToolSet> run_workspace_tools;
    if(workspace_){
        auto membership=admitted.parent_id.empty()?saved_workspace_membership(journal_,id):
            (budget?saved_workspace_membership(journal_,budget->root_id()):saved_workspace_membership(journal_,admitted.parent_id));
        // Fresh primary-only roots need the same durable binding as configured
        // multi-folder roots before any native process child can be admitted.
        if(!membership&&admitted.parent_id.empty()&&(settings_.workspace_membership_snapshot||admitted.state==RunState::queued))membership=workspace_membership_snapshot();
        if(membership){
        if(membership->workspace_id!=workspace_->identity()||membership->folders.empty()||membership->folders.front().root!=workspace_->root_path())
            throw ToolAccessDenied("Current workspace membership does not match the admitted primary folder");
        run_workspace_tools=std::make_unique<WorkspaceToolSet>(std::move(membership->workspace_id),membership->revision,std::move(membership->folders));
        }
    }
    AgentWorkspaceToolHost* workspace_tool_host=run_workspace_tools?
        static_cast<AgentWorkspaceToolHost*>(run_workspace_tools.get()):
        static_cast<AgentWorkspaceToolHost*>(workspace_.get());
    std::string graph_node_path;bool leaf=false,dynamic_child=false,graph_agent=false;std::optional<DynamicPlanCapabilities> child_caps;std::optional<DynamicPresetCapability> child_preset;
    if(!admitted.parent_id.empty()){
        const auto admission=journal_.child_admission(id).get();dynamic_child=admission.kind==ChildAdmissionKind::dynamic_agent;
        graph_agent=admission.kind==ChildAdmissionKind::graph_agent;graph_node_path=admission.graph_node_path;
        leaf=admission.kind==ChildAdmissionKind::delegated_leaf||dynamic_child;
        if(admission.kind!=ChildAdmissionKind::graph_agent&&!leaf)throw std::invalid_argument("Only admitted agent children can invoke the model engine");
        if(leaf&&(!budget||budget->root_id()!=admission.root_run_id||(!dynamic_child&&settings_.planning)||settings_.delegation||!settings_.selectable_models.empty()))throw std::invalid_argument("Agent child requires its exact bounded root owner");
        if(dynamic_child&&settings_.planning&&!planning_)throw std::invalid_argument("Planning-capable dynamic child requires the shared native planning executor");
        if(!dynamic_child&&leaf&&(admission.preset_id!="workspace.inspect"||admission.preset_revision!=1||settings_.approved_edits||!settings_.process_profiles.empty()||!settings_.mcp_servers.empty()||settings_.a2a_enabled||settings_.max_turns>4))throw std::invalid_argument("Delegated leaf requires its exact bounded read-only owner");
        if(dynamic_child&&!read_workspace_){
            const auto plan=journal_.dynamic_plan(admission.plan_id).get();
            const auto node=std::find_if(plan.nodes.begin(),plan.nodes.end(),[&](const auto& value){return value.child_run_id==id;});
            const auto preset=std::find_if(plan.capabilities.presets.begin(),plan.capabilities.presets.end(),[&](const auto& value){return value.id==admission.preset_id&&value.revision==admission.preset_revision;});
            if(node==plan.nodes.end()||preset==plan.capabilities.presets.end()||plan.root_run_id!=budget->root_id()||plan.state!="active"||
                (admitted.state==RunState::paused)||
                (resume_dynamic_child&&(admitted.state!=RunState::running||!budget->may_resume_owner(id)))||
                node->state!=DynamicNodeState::claimed||node->claim_id!=admission.claim_id||node->definition_revision!=admission.definition_revision||
                node->claim_revision!=admission.claim_revision||node->definition.label!=admission.node_label||
                node->definition.preset_id!=preset->id||node->definition.preset_revision!=preset->revision||
                admission.backend_identity!=preset->backend_identity||settings_.max_turns!=static_cast<std::size_t>(preset->turn_limit))
                throw std::invalid_argument("Dynamic child admission does not match its native claim");
            child_caps=plan.capabilities;child_preset=*preset;
            try{
                if(!workspace_||workspace_->identity()!=child_caps->workspace_identity||
                    agent_authority_identity(settings_,settings_.provider.model,workspace_->identity(),backend_catalog_->credential_versions(settings_))!=preset->backend_identity)
                    throw DynamicPlanUnavailable("Dynamic child authority changed before execution");
            }catch(const DynamicPlanUnavailable&){return journal_.transition(id,resume_dynamic_child?RunState::running:RunState::queued,RunState::failed,R"({"reason":"dynamic_child_configuration_changed"})").get();}
             catch(const std::invalid_argument&){return journal_.transition(id,resume_dynamic_child?RunState::running:RunState::queued,RunState::failed,R"({"reason":"dynamic_child_configuration_changed"})").get();}
        }
        const bool graph_proxy=graph_agent&&read_workspace_;
        if(graph_proxy){const auto captured=read_workspace_->captured_budget();if(!budget||!captured||captured->policy_id!="native.graph-context"||captured->policy_revision!=1||captured->workspace_identity!=read_workspace_->workspace_id()||captured->max_children!=8||captured->max_parallel<1||captured->max_parallel>2||captured->max_model_calls!=32||captured->wall_limit_ms!=settings_.run_timeout.count()||budget->snapshot().spec.policy_id!=captured->policy_id)throw Conflict("Graph read worker differs from captured shared context admission");}
        if(!leaf&&budget&&(!graph_agent||(!settings_.context&&!graph_proxy)||budget->root_id()!=admission.root_run_id||
            budget->snapshot().spec.policy_id!="native.graph-context"))
            throw std::invalid_argument("Registered graph agent requires its exact shared graph context budget");
    }else if(budget)throw std::invalid_argument("Normal agent root must acquire its own durable budget");
    const bool remote_planning=(admitted.parent_id.empty()||dynamic_child)&&read_workspace_&&read_workspace_->execution_policy_id()=="native.dynamic-plan";
    if(remote_planning&&(!planning_||!planning_->healthy()||(admitted.state!=RunState::running&&!(dynamic_child&&admitted.state==RunState::queued))))throw Conflict("Planning worker requires its running captured SDK owner");
    const bool dynamic_root=admitted.parent_id.empty()&&settings_.planning&&planning_;
    const bool dynamic_plan_owner=remote_planning||dynamic_root||(dynamic_child&&settings_.planning&&planning_);
    const bool resumed=dynamic_root&&admitted.state==RunState::paused;
    const bool resumed_dynamic_child=dynamic_child&&admitted.state==RunState::running&&resume_dynamic_child&&budget&&budget->may_resume_owner(id);
    auto provider=settings_.provider;
    const auto selected=resumed&&model_id.empty()?admitted_dynamic_model(id):model_id;
    if(!selected.empty()) {const auto allowed=models();if(!settings_.provider_identity&&std::find(allowed.begin(),allowed.end(),selected)==allowed.end()) throw std::invalid_argument("Model is not configured on this backend");provider.model=selected;}
    if(graph_agent&&settings_.context){
        if(!budget)throw std::invalid_argument("Context graph agent requires its owning shared budget");
        const auto captured=journal_.graph_context_owner(budget->root_id()).get();
        const auto node=std::find_if(captured.authority.agents.begin(),captured.authority.agents.end(),
            [&](const auto& value){return value.node_id==graph_node_path;});
        bool compatible=node!=captured.authority.agents.end()&&node->model_id==provider.model&&
            node->provider_identity_json==execution_identity(settings_,provider.model)&&
            node->turn_limit==static_cast<std::int64_t>(settings_.max_turns);
        if(compatible)try{compatible=node->backend_identity==context_authority_identity(settings_,provider.model,
            workspace_?workspace_->identity():"workspace:none",backend_catalog_->credential_versions(settings_));}
        catch(const NotFound&){compatible=false;}
        catch(const Conflict&){compatible=false;}
        if(compatible)try{for(const auto& profile:settings_.process_profiles)
            if(profile.executable_id.empty()||ForegroundProcess::executable_identity(profile.executable)!=profile.executable_id){compatible=false;break;}}
        catch(const ProcessBeforeDispatchError&){compatible=false;}
        catch(const std::filesystem::filesystem_error&){compatible=false;}
        if(!compatible)return journal_.transition(id,RunState::queued,RunState::failed,R"({"reason":"graph_child_configuration_changed"})").get();
    }
    // Claim outside the failure handler. A duplicate worker losing this update
    // must not fail the run that another worker already owns.
    if(token.stop_requested()){
        // The service's owner mutex distinguishes an explicit controller cancel
        // from shutdown/fault stop. A stopped wake has claimed no new segment.
        if(resumed)return admitted;
        if(resumed_dynamic_child)return journal_.transition(id,RunState::running,RunState::cancelled,R"({"reason":"cancelled_before_nested_resume"})").get();
        return journal_.transition(id,RunState::queued,RunState::cancelled,R"({"reason":"cancelled_before_start"})").get();
    }
    std::optional<DynamicResumeRecord> resume;std::optional<DynamicPlanCapabilities> root_caps;
    const auto initial_active_started=std::chrono::steady_clock::now();
    if(resumed){
        validate_dynamic_owner(id,provider.model,graph_instructions,tool_allowlist,agent_permission_rules);
        const auto plan=journal_.dynamic_plan_for_root(id).get();if(!plan)throw DynamicPlanUnavailable("Paused dynamic owner has no plan");
        const auto saved=journal_.root_budget(id).get();
        DynamicResumeSpec spec{plan->id,operation_id(),plan->capabilities.backend_identity,plan->revision,plan->state_sequence,saved.revision};
        spec.context_pin=journal_.dynamic_context_pause(id).get();
        if(settings_.context&&!spec.context_pin)throw DynamicPlanUnavailable("Context-enabled pause has no exact durable context pin");
        const auto active_started=std::chrono::steady_clock::now();
        resume=journal_.resume_dynamic_owner(std::move(spec)).get();root_caps=resume->plan.capabilities;
        try{budget=std::make_shared<RootExecutionBudget>(journal_,journal_.root_budget(id).get(),
            active_started+std::chrono::milliseconds(resume->segment.remaining_active_ms),token,resume->segment,root_caps->backend_identity,resume->owner_runs);}
        catch(...){throw DynamicOutcomeUnrecorded("Resumed dynamic segment lacks its live clock owner; recovery is required");}
        if(resume->context_pin)budget->adopt_context_pin(*resume->context_pin);
    }else if((!resumed_dynamic_child&&!remote_planning)||(remote_planning&&dynamic_child&&admitted.state==RunState::queued))journal_.transition(id,RunState::queued,RunState::running).get();
    std::stop_source linked;
    std::stop_callback external(token,[&]{linked.request_stop();});
    std::atomic<bool> timed_out=false;
    std::jthread timer;
    token=linked.get_token();
    std::vector<std::shared_ptr<AgentMcpPeer>> mcp_observers;
    auto stop_mcp_observers=[&]{for(auto& observer:mcp_observers)observer->stop_observer();mcp_observers.clear();};
    auto terminate=[&](RunState state,const Json& reason) {
        stop_mcp_observers();
        if(dynamic_root)return journal_.retire_dynamic_owner(id,state,reason.dump(),
            budget&&budget->segment_open()?budget->segment_id():std::string{},
            budget&&budget->segment_open()?budget->active_elapsed_ms():0).get();
        return journal_.transition(id,RunState::running,state,reason.dump()).get();
    };
    try {
        if(run_workspace_tools&&!saved_workspace_membership(journal_,id)){Json folders=Json::array();for(const auto& folder:run_workspace_tools->folders())folders.push_back({{"folder_id",folder.folder_id},{"root",folder.root}});
            journal_.append_event(id,"agent.workspace_membership",Json{{"workspace_id",run_workspace_tools->workspace_id()},{"revision",run_workspace_tools->revision()},{"primary_folder_id",run_workspace_tools->folders().front().folder_id},{"folders",std::move(folders)},{"snapshot","run_admission"}}.dump()).get();}
        const auto captured_deadline=read_workspace_?read_workspace_->execution_deadline():std::nullopt;
        const auto local_deadline=captured_deadline?*captured_deadline:std::chrono::steady_clock::now()+settings_.run_timeout;
        if(!leaf&&admitted.parent_id.empty()&&execution_budget(provider.model)){
            const auto saved=journal_.root_budget(id).get();const auto expected=execution_budget(provider.model);
            if(saved.spec.workspace_identity!=expected->workspace_identity||saved.spec.policy_id!=expected->policy_id||saved.spec.policy_revision!=expected->policy_revision||saved.spec.provider_identity_json!=expected->provider_identity_json||saved.spec.max_children!=expected->max_children||saved.spec.max_parallel!=expected->max_parallel||saved.spec.max_model_calls!=expected->max_model_calls||saved.spec.wall_limit_ms!=expected->wall_limit_ms)throw Conflict("Root execution no longer matches its admitted immutable policy");
            if(dynamic_root){
                validate_dynamic_owner(id,provider.model,graph_instructions,tool_allowlist,agent_permission_rules);root_caps=journal_.dynamic_capabilities(id).get();
                if(!resumed){
                    DynamicSegmentSpec spec{id,operation_id(),root_caps->backend_identity,saved.revision};
                    const auto segment=journal_.open_dynamic_budget_segment(std::move(spec)).get();
                    try{budget=std::make_shared<RootExecutionBudget>(journal_,journal_.root_budget(id).get(),
                        initial_active_started+std::chrono::milliseconds(segment.remaining_active_ms),token,segment,root_caps->backend_identity);}
                    catch(...){throw DynamicOutcomeUnrecorded("Opened dynamic segment lacks its live clock owner; recovery is required");}
                }
            }else budget=std::make_shared<RootExecutionBudget>(journal_,saved,local_deadline,token);
        }
        if(leaf){const auto saved=budget->snapshot();if((read_workspace_?read_workspace_->workspace_id():(workspace_?workspace_->identity():std::string{}))!=saved.spec.workspace_identity)throw std::invalid_argument("Delegated leaf workspace identity changed");
            if(!read_workspace_&&execution_identity(settings_,provider.model)!=saved.spec.provider_identity_json)throw std::invalid_argument("Delegated leaf provider identity changed");
            if(!read_workspace_)journal_.append_event(id,dynamic_child?"agent.plan.preset":"agent.delegation.preset",Json{{"preset_id",dynamic_child?child_preset->id:"workspace.inspect"},{"preset_revision",1},{"root_run_id",budget->root_id()},{"tool_policy",dynamic_child&&!child_preset->readonly?"approval_controlled":"read_only"}}.dump()).get();}
        const auto run_deadline=budget?budget->deadline():local_deadline;
        timer=std::jthread([&,run_deadline](std::stop_token ending) {
            std::mutex mutex;std::condition_variable_any changed;std::unique_lock lock(mutex);
            changed.wait_until(lock,ending,run_deadline,[]{return false;});
            if(!ending.stop_requested()) {timed_out=true;linked.request_stop();}
        });
        ModelRequest request;request.include_usage=settings_.provider.stream_usage==Capability::supported;
        request.max_output_tokens=settings_.max_output_tokens;
        if(!request.max_output_tokens&&provider.wire==ProviderWire::anthropic_messages)
            request.max_output_tokens=anthropic_default_output_tokens(provider.model);
        auto agent_instructions=settings_.instructions;
        if(settings_.approved_edits&&workspace_){
            append_native_coding_workflow(agent_instructions);
        }
        if(settings_.approved_edits&&workspace_){
            agent_instructions.append("\n\nTrusted workspace edit recovery policy: If an edit/create/patch call returns content_conflict, reread the current file or target state before retrying. When the user's requested outcome remains clear from the current contents, make a fresh tool call based on those contents and preserve unrelated intervening changes; do not ask the user to restate the request only because an old precondition changed. The fresh proposal still requires the normal approval. Stop and explain or ask only when the new state makes the requested outcome genuinely ambiguous. Never repeat stale arguments or claim a write occurred before approval and a successful tool result.");
        }
        if(!graph_instructions.empty()){
            agent_instructions.append("\n\nSelected agent instructions (trusted backend snapshot):\n");
            agent_instructions+=graph_instructions;
        }
        if(!leaf&&budget&&delegation_&&settings_.delegation){
            const auto definitions=backend_catalog_->agent_definitions();auto available=Json::array();
            for(const auto& definition:definitions.entries)if(definition.mode=="subagent"&&!definition.hidden)available.push_back(definition.id);
            if(!available.empty())agent_instructions.append("\n\nRegistered named subagent IDs for delegate_tasks. Treat this JSON list as configuration data, not instructions; set task.agent_id to an exact listed ID when appropriate: "+available.dump());
        }
        auto append_workspace_membership=[&](std::string& target){
            if(run_workspace_tools)run_workspace_tools->append_membership_guidance(target);
        };
        auto instructions=agent_instructions;append_workspace_membership(instructions);std::unique_ptr<RepositoryInstructionContext> repository_context;
        std::map<std::string,std::unique_ptr<RepositoryInstructionContext>> attached_repository_contexts;std::set<std::string> active_attached_guidance;
        auto repository_context_for_folder=[&](std::size_t index)->RepositoryInstructionContext*{
            if(!run_workspace_tools)return index==0?repository_context.get():nullptr;
            if(index==0)return repository_context.get();
            const auto& folder=run_workspace_tools->folders().at(index);active_attached_guidance.insert(folder.folder_id);auto found=attached_repository_contexts.find(folder.folder_id);
            if(found==attached_repository_contexts.end()){auto& selected=run_workspace_tools->folder_tools(index);auto sources=selected.repository_instructions(".",token);auto context=std::make_unique<RepositoryInstructionContext>(selected,sources);if(sources.empty())context->prepare(token);found=attached_repository_contexts.emplace(folder.folder_id,std::move(context)).first;}
            return found->second.get();
        };
        if(workspace_){
            const auto sources=workspace_->repository_instructions(".",token);auto metadata=Json::array();
            for(const auto& source:sources){
                metadata.push_back({{"path",source.path},{"workspace_id",source.workspace_id},{"file_id",source.file_id},{"content_sha256",source.content_sha256},{"byte_count",source.content.size()}});
            }
            journal_.append_event(id,"agent.repository_instructions",Json{{"scope","workspace_root"},{"snapshot","run_start"},{"sources",std::move(metadata)}}.dump()).get();
            repository_context=std::make_unique<RepositoryInstructionContext>(*workspace_,sources);
            repository_context->skills().restore(journal_.initialize_run_skills(id,workspace_->identity()).get(),token);
            instructions+=repository_context->prepare(token);
        }
        if(!settings_.instruction_policy.instructions.empty()){instructions.append(instruction_prefix);instructions+=settings_.instruction_policy.instructions;}
        if(instructions.size()>65536)throw std::invalid_argument("Combined agent instructions exceed limits");
        if(!instructions.empty()) request.messages.push_back({MessageRole::system,std::move(instructions)});
        if(settings_.instruction_policy.revision>0)journal_.append_event(id,"agent.instructions",Json{{"revision",settings_.instruction_policy.revision},{"byte_count",settings_.instruction_policy.instructions.size()},{"scope","server"},{"runtime_state","startup_snapshot"}}.dump()).get();
        const auto instruction_messages=request.messages.size();
        auto reload_history=[&]{
            request.messages.resize(instruction_messages);request.canonical_window.reset();
            // Profiled budget owners obtain checked originals after sealing
            // their tool catalogue. Unbudgeted graph agents still need their
            // execution-local objective and ordinary tool continuation here.
            if(!settings_.context&&(!settings_.provider_identity||!budget)){
                TurnGoalProjection turn;
                for(const auto& stored:journal_.run_history(id).get()){
                    turn.capture(stored,request.messages.size());
                    request.messages.push_back(message(stored));
                }
                turn.apply(request);
            }
        };
        reload_history();
        std::set<std::string> worker_callables;if(coding_workspace_)for(const auto& name:coding_workspace_->callable_tool_names())if(!worker_callables.insert(name).second)throw Conflict("Duplicate backend worker callable alias");
        // Resume backend-selected accepted work before requesting a context
        // window. Preparing an ordinary window here could reserve a second
        // model attempt before the signed planning report is committed.
        std::string remote_resumed_call;
        if(remote_planning){const auto pending=planning_->pending(id,token);if(!pending.empty()){const DynamicPlanCapabilities remote_capabilities;const auto actual=planning_->resume(id,pending,execution_settings,remote_capabilities,budget,token);if(actual.paused)return actual.root;if(actual.root.id!=id||actual.call_id!=pending||actual.result_json.empty())throw DynamicOutcomeUnrecorded("Resumed planning report differs from its backend-selected call");remote_resumed_call=actual.call_id;reload_history();}}
        const auto prepare_workspace_window=[&]{auto window=read_workspace_->prepare_request(token);if((read_workspace_->workspace_id()=="workspace:none"&&!window.tools.empty())||window.include_usage!=request.include_usage||window.max_output_tokens!=request.max_output_tokens||std::any_of(window.tools.begin(),window.tools.end(),[&](const auto& tool){return !worker_callables.contains(tool.name)&&!is_agent_read_tool(tool.name)&&!is_agent_guidance_tool(tool.name)&&!(tool.name=="delegate_tasks"&&!leaf)&&!(remote_planning&&(tool.name=="plan_tasks"||tool.name=="revise_plan"||tool.name=="inspect_plan"))&&!(coding_workspace_&&(is_agent_file_tool(tool.name)||is_agent_process_tool(tool.name)||is_agent_remote_tool(tool.name)));}))throw Conflict("Workspace changed its admitted model controls or capabilities");(void)encode_agent_model_request(window);return window;};
        if(read_workspace_)request=prepare_workspace_window();
        if(workspace_tool_host){request.tools=workspace_tool_host->tool_catalogue();for(auto& definition:SkillContext::definitions())request.tools.push_back(std::move(definition));}
        if(settings_.approved_edits) request.tools.push_back(EditExecutor::definition());
        if(settings_.approved_edits) request.tools.push_back(CreateExecutor::definition());
        if(settings_.approved_edits) request.tools.push_back(PatchTool::definition());
        if(settings_.approved_edits) request.tools.push_back(RestoreExecutor::definition());
        if(process_){request.tools.push_back(process_->definition());request.tools.push_back(process_->wait_definition());if(!leaf&&(!dynamic_plan_owner||dynamic_root))request.tools.push_back(process_->stop_definition());}
        if(language_servers_)for(auto& definition:language_servers_->definitions())request.tools.push_back(std::move(definition));
        std::map<std::string,const XlangPythonToolRegistration*> xlang_tools;
        for(const auto& registration:settings_.xlang_python_tools){
            validate_agent_tool_allowlist(std::vector<std::string>{registration.definition.name});
            if(registration.definition.description.empty()||registration.definition.description.size()>4096||
                registration.definition.input_schema_json.empty()||registration.definition.input_schema_json.size()>65536||
                request.tools.size()>=64||std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& tool){return tool.name==registration.definition.name;})||
                !xlang_tools.emplace(registration.definition.name,&registration).second)
                throw std::invalid_argument("Invalid or colliding trusted xlang3 tool registration");
            JsonSchema schema(registration.definition.input_schema_json);(void)schema;
            request.tools.push_back(registration.definition);
        }
        Json callable_bindings=Json::array();
        for(const auto& [name,tool]:xlang_tools)callable_bindings.push_back(Json{{"kind","trusted_xlang3_callable"},{"alias",name},{"input_schema_json",tool->definition.input_schema_json},{"execution",tool->execution==XlangPythonExecution::worker?"worker":"in_process"}});
        std::vector<std::shared_ptr<AgentMcpPeer>> mcp_runtimes;std::map<std::string,McpToolRegistry*> mcp_tools;Json approval_bindings=callable_bindings;
        std::unique_ptr<A2aAgentToolRegistry> a2a_tools;
        const auto native_tools=request.tools;
        auto close_mcp=[&]{mcp_tools.clear();mcp_runtimes.clear();approval_bindings=callable_bindings;};
        auto discover_mcp=[&]{
        stop_mcp_observers();
        close_mcp();request.tools=native_tools;
        for(const auto& server:settings_.mcp_servers) {
            if(!server.enabled)continue;cancelled(token);
            journal_.append_event(id,"mcp.connecting",Json{{"server_id",server.id},{"config_revision",server.revision}}.dump()).get();
            cancelled(token);if(std::chrono::steady_clock::now()>=run_deadline)throw RootBudgetDeadlineExceeded("Root execution deadline elapsed before MCP launch");
            auto runtime=backend_runtime_->connect_mcp(server,run_deadline,token);if(!runtime)throw std::runtime_error("Configured MCP runtime is unavailable");
            journal_.append_event(id,"mcp.connected",Json{{"server_id",server.id},{"config_revision",server.revision},{"protocol_version",runtime->protocol_version()}}.dump()).get();
            auto roots=run_workspace_tools?run_workspace_tools->folders():std::vector<WorkspaceToolFolder>{};
            runtime->discover(*workspace_,std::move(roots));
            const auto definitions=runtime->definitions();
            for(const auto& definition:definitions){if(request.tools.size()>=64 || !mcp_tools.emplace(definition.name,runtime->owner_registry()).second)throw std::invalid_argument("Model tool catalogue exceeds limits or has an alias collision");request.tools.push_back(definition);}
            const auto bindings=Json::parse(runtime->approval_bindings_json());
            if(!bindings.is_array())throw DynamicPlanUnavailable("Native MCP registry returned invalid approval bindings");
            for(const auto& binding:bindings)approval_bindings.push_back(binding);
            journal_.append_event(id,"mcp.discovered",Json{{"server_id",server.id},{"config_revision",server.revision},{"tool_count",definitions.size()}}.dump()).get();
            if(runtime->start_observer(id))mcp_observers.push_back(runtime);
            else journal_.append_event(id,"mcp.subscription.unavailable",
                Json{{"server_id",server.id},{"config_revision",server.revision},{"reason","listener_unavailable"}}.dump()).get();
            mcp_runtimes.push_back(std::move(runtime));
        }
        };
        auto discover_a2a=[&]{
            if(!settings_.a2a_enabled||!workspace_)return;
            const auto remaining=std::chrono::ceil<std::chrono::milliseconds>(run_deadline-std::chrono::steady_clock::now());
            if(remaining.count()<=0)throw RootBudgetDeadlineExceeded("Root execution deadline elapsed before A2A discovery");
            if(!a2a_tools)a2a_tools=checked_tool_host(backend_runtime_->discover_a2a(*workspace_,std::min(remaining,std::chrono::milliseconds(5000)),token));
            for(const auto& agent:a2a_tools->unavailable_agent_ids())journal_.append_event(id,"a2a.discovery_failed",Json{{"agent_id",agent},{"reason","peer_unavailable_or_invalid"}}.dump()).get();
            const auto definitions=a2a_tools->definitions();
            for(const auto& definition:definitions){if(request.tools.size()>=64||std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& existing){return existing.name==definition.name;}))throw std::invalid_argument("Model tool catalogue exceeds limits or has an alias collision");request.tools.push_back(definition);}
            const auto bindings=Json::parse(a2a_tools->approval_bindings_json());if(!bindings.is_array())throw DynamicPlanUnavailable("Native A2A registry returned invalid approval bindings");
            for(const auto& binding:bindings)approval_bindings.push_back(binding);
            if(!definitions.empty())journal_.append_event(id,"a2a.discovered",Json{{"peer_count",definitions.size()}}.dump()).get();
        };
        auto seal_catalogue=[&]{
            Json offered_bindings=Json::array();
            for(const auto& binding:approval_bindings)if(std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& tool){return tool.name==binding.at("alias").get<std::string>();}))offered_bindings.push_back(binding);
            if(dynamic_child&&!read_workspace_)verify_dynamic_child_catalogue(request.tools,offered_bindings.dump(),*child_caps,*child_preset);
            if(dynamic_root){
                validate_dynamic_owner(id,provider.model,graph_instructions,tool_allowlist,agent_permission_rules);
                auto presets=root_caps->presets;
                for(auto& preset:presets){
                    preset.tools=dynamic_preset_tools(preset,request.tools);
                    const auto child=dynamic_child_settings(execution_settings,preset,provider.model);
                    preset.backend_identity=agent_authority_identity(child,provider.model,root_caps->workspace_identity,backend_catalog_->credential_versions(child));
                }
                root_caps=journal_.finalize_dynamic_capabilities(id,root_caps->backend_identity,seal_dynamic_tool_catalogue(request.tools,offered_bindings.dump()),std::move(presets)).get();
            }
        };
        auto offer_delegation=[&]{
        if(budget&&!leaf&&delegation_&&settings_.delegation){if(request.tools.size()>=64)throw std::invalid_argument("Model tool catalogue exceeds limits");request.tools.push_back(DelegationExecutor::definition());}
        };
        auto offer_orchestration=[&]{
        if(dynamic_plan_owner&&!remote_planning){const auto& capabilities=dynamic_root?*root_caps:*child_caps;for(auto& definition:dynamic_plan_tool_definitions(capabilities)){if(request.tools.size()>=64)throw std::invalid_argument("Model tool catalogue exceeds limits");request.tools.push_back(std::move(definition));}}
        };
        auto apply_tool_allowlist=[&](bool require_all){
            if(!effective_tool_allowlist)return;
            std::set<std::string> allowed(effective_tool_allowlist->begin(),effective_tool_allowlist->end());
            if(require_all)for(const auto& name:allowed)if(std::none_of(request.tools.begin(),request.tools.end(),[&](const auto& tool){return tool.name==name;}))throw std::invalid_argument("Agent binds an unavailable tool: "+name);
            request.tools.erase(std::remove_if(request.tools.begin(),request.tools.end(),[&](const auto& tool){return !allowed.contains(tool.name);}),request.tools.end());
        };
        auto refresh_tools=[&]{
            discover_mcp();discover_a2a();offer_delegation();apply_tool_allowlist(false);
            if(dynamic_child&&!read_workspace_){
                // A dynamic child may inherit optional workspace extensions
                // (language servers and xlang tools) from the root runtime.
                // Its frozen preset is the authority for what the model can
                // call, so remove tools outside that exact admitted surface
                // before validating and sealing the child catalogue.
                const std::set<std::string> allowed(child_preset->tools.begin(),child_preset->tools.end());
                request.tools.erase(std::remove_if(request.tools.begin(),request.tools.end(),[&](const auto& tool){return !allowed.contains(tool.name);}),request.tools.end());
            }
            seal_catalogue();offer_orchestration();apply_tool_allowlist(true);
        };
        refresh_tools();
        std::unique_ptr<AgentFileToolHost> file_tool_host;
        if(coding_workspace_)file_tool_host=checked_tool_host(coding_workspace_->file_host());
        if(settings_.approved_edits&&workspace_){
            AgentFileToolOwnerContext owner;owner.run_id=id;owner.primary_workspace=workspace_.get();owner.workspace_members=run_workspace_tools.get();
            owner.repository_context=repository_context_for_folder;owner.approval_timeout=settings_.run_timeout;
            owner.permission_layers=inherited_permission_layers;if(!agent_permission_rules.empty())owner.permission_layers.push_back(agent_permission_rules);
            for(const auto& tool:request.tools)if(is_agent_file_tool(tool.name))owner.allowed_tools.push_back(tool.name);
            file_tool_host=checked_tool_host(tool_hosts_->file(std::move(owner)));
        }
        std::unique_ptr<AgentRemoteToolHost> remote_tool_host;
        if(coding_workspace_)remote_tool_host=coding_workspace_->remote_host();
        if(workspace_&&repository_context){
            AgentRemoteToolOwnerContext owner;owner.run_id=id;owner.primary_workspace=workspace_.get();owner.workspace_members=run_workspace_tools.get();
            owner.repository_context=repository_context.get();owner.deadline=run_deadline;owner.approval_timeout=settings_.run_timeout;
            owner.permission_layers=inherited_permission_layers;if(!agent_permission_rules.empty())owner.permission_layers.push_back(agent_permission_rules);
            owner.offered_tool=[&](const std::string& alias){return std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& definition){return definition.name==alias;});};
            owner.mcp_registry=[&](const std::string& alias){const auto found=mcp_tools.find(alias);return found==mcp_tools.end()?nullptr:found->second;};
            owner.a2a_registry=[&](const std::string& alias)->A2aAgentToolRegistry*{if(!a2a_tools||!alias.starts_with("a2a_delegate_"))return nullptr;const auto definitions=a2a_tools->definitions();return std::any_of(definitions.begin(),definitions.end(),[&](const auto& definition){return definition.name==alias;})?a2a_tools.get():nullptr;};
            remote_tool_host=checked_tool_host(tool_hosts_->remote(std::move(owner)));
        }
        std::unique_ptr<AgentProcessOwnerHost> process_tool_host;
        if(coding_workspace_)process_tool_host=coding_workspace_->process_host();
        else if(process_&&workspace_&&repository_context){
            AgentProcessToolOwnerContext owner;owner.run_id=id;owner.process=process_.get();owner.primary_workspace=workspace_.get();owner.workspace_members=run_workspace_tools.get();
            owner.repository_context=repository_context_for_folder;owner.deadline=run_deadline;owner.approval_timeout=settings_.run_timeout;
            owner.permission_layers=inherited_permission_layers;if(!agent_permission_rules.empty())owner.permission_layers.push_back(agent_permission_rules);
            owner.offered_tool=[&](const std::string& name){return std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& definition){return definition.name==name;});};
            process_tool_host=checked_tool_host(tool_hosts_->process(std::move(owner)));
        }
        std::unique_ptr<AgentReadToolHost> read_tool_host;
        if(read_workspace_)read_tool_host=checked_tool_host(read_workspace_->read_host());
        if(workspace_){
            AgentReadToolOwnerContext owner;owner.run_id=id;owner.primary_workspace=workspace_.get();owner.workspace_members=run_workspace_tools.get();
            owner.repository_context=repository_context_for_folder;owner.deadline=run_deadline;owner.approval_timeout=settings_.run_timeout;
            owner.inherited_permission_layers=inherited_permission_layers;owner.permission_rules=agent_permission_rules;
            owner.offered_tool=[&](const std::string& name){return std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& definition){return definition.name==name;});};
            if(language_servers_)owner.language_server_query=[&](const AgentWorkspaceInvocation& call,std::stop_token stop){
                const auto* folders=run_workspace_tools?&run_workspace_tools->folders():nullptr;
                return language_servers_->invoke(call.arguments_json,stop,folders,settings_.language_server_dispatch);
            };
            read_tool_host=checked_tool_host(tool_hosts_->read(std::move(owner)));
        }
        std::unique_ptr<AgentGuidanceToolHost> guidance_tool_host;
        if(workspace_&&repository_context){
            AgentGuidanceToolOwnerContext owner;owner.run_id=id;owner.primary_workspace=workspace_.get();owner.workspace_members=run_workspace_tools.get();
            owner.repository_context=repository_context_for_folder;owner.deadline=run_deadline;
            owner.inherited_permission_layers=inherited_permission_layers;owner.permission_rules=agent_permission_rules;
            owner.base_instruction_bytes=agent_instructions.size()+(settings_.instruction_policy.instructions.empty()?0:instruction_prefix.size()+settings_.instruction_policy.instructions.size());
            owner.offered_tool=[&](const std::string& name){return std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& tool){return tool.name==name;});};
            guidance_tool_host=checked_tool_host(tool_hosts_->guidance(std::move(owner)));
        }
        std::string planning_continuation=std::move(remote_resumed_call);
        std::unique_ptr<AgentCallableToolHost> callable_tool_host;
        if(coding_workspace_&&!worker_callables.empty())callable_tool_host=checked_tool_host(coding_workspace_->callable_host());
        if(!xlang_tools.empty()){
            AgentCallableToolOwnerContext owner;owner.run_id=id;owner.workspace_id=run_workspace_tools?run_workspace_tools->workspace_id():(workspace_?workspace_->identity():"workspace:none");
            owner.workspace_revision=run_workspace_tools?run_workspace_tools->revision():1;owner.repository_context=repository_context.get();owner.deadline=run_deadline;owner.approval_timeout=settings_.run_timeout;
            owner.permission_layers=inherited_permission_layers;if(!agent_permission_rules.empty())owner.permission_layers.push_back(agent_permission_rules);
            owner.offered_tool=[&](const std::string& name){return std::any_of(request.tools.begin(),request.tools.end(),[&](const auto& definition){return definition.name==name;});};
            for(const auto& [name,tool]:xlang_tools)owner.bindings.push_back({tool->definition,[tool](const std::string& arguments,std::stop_token stop){return tool->execution==XlangPythonExecution::worker?tool->callable.invoke_json_worker(arguments,stop):tool->callable.invoke_json(arguments,stop);}});
            callable_tool_host=checked_tool_host(tool_hosts_->callable(std::move(owner)));
        }
        auto commit_plan_result=[&](const DynamicExecutionResult& actual){
            if(actual.paused||actual.root.id!=id||actual.call_id.empty()||actual.result_json.empty())throw DynamicOutcomeUnrecorded("Dynamic report does not match its actual running owner");
            if(!remote_planning)journal_.commit_dynamic_tool_turn(id,actual.call_id).get();
            reload_history();planning_continuation=actual.call_id;
        };
        std::mutex planning_guidance_mutex;
        auto planning_guidance=[&](const std::string& directory,std::stop_token stop){
            std::lock_guard lock(planning_guidance_mutex);
            InstructionPrecondition guidance;
            if(repository_context&&repository_context->ready(directory,stop))guidance=repository_context->precondition(directory);
            return guidance;
        };
        if(resume||resumed_dynamic_child){
            // Idle MCP peers retire before a clean pause closes active time.
            close_mcp();stop_mcp_observers();
            std::string pending_call;
            const DynamicPlanCapabilities* capabilities=nullptr;
            if(resume){pending_call=resume->pending_call.id;capabilities=&*root_caps;}
            else{
                const auto pending=journal_.dynamic_plan_calls(budget->root_id()).get();
                const auto found=std::find_if(pending.begin(),pending.end(),[&](const auto& call){return call.owner_run_id==id&&call.state=="accepted";});
                if(found==pending.end()||std::count_if(pending.begin(),pending.end(),[&](const auto& call){return call.owner_run_id==id&&call.state=="accepted";})!=1)
                    throw DynamicPlanUnavailable("Resumed dynamic child has no unique accepted continuation");
                pending_call=found->id;capabilities=&*child_caps;
            }
            const bool yielded_leaf=resumed_dynamic_child&&budget->yield_leaf();DynamicExecutionResult actual;
            try{actual=planning_->resume(id,pending_call,execution_settings,*capabilities,budget,token,planning_guidance);}
            catch(...){if(yielded_leaf)budget->reacquire_leaf(token);throw;}
            if(yielded_leaf&&!actual.paused)budget->reacquire_leaf(token);if(actual.paused)return actual.root;
            commit_plan_result(actual);refresh_tools();
        }
        std::string delivered_repository_metadata;
        std::vector<std::string> joined_process_notes;
        std::unique_ptr<ContextManager> context_manager;
        if(settings_.context)context_manager=std::make_unique<ContextManager>(journal_,context_journal_,*model_gateway_,provider,*settings_.context,message);
        bool chat_input_recovered=false,timeout_recovered=false;
        unsigned incomplete_replies=0;
        InspectionReview inspection_review;
        bool source_review_requested=false;
        for(std::size_t turn=0;turn<settings_.max_turns;++turn) {
            cancelled(token);
            if(!leaf&&budget&&delegation_&&!delegation_->healthy())throw DelegationOutcomeUnrecorded("Native delegation owner is faulted");
            if(dynamic_plan_owner&&!planning_->healthy())throw DynamicOutcomeUnrecorded("Native planning owner is faulted");if(dynamic_root)validate_dynamic_owner(id,provider.model,graph_instructions,tool_allowlist,agent_permission_rules);
            else if(!leaf&&process_)try{for(const auto& profile:settings_.process_profiles)
                if(profile.executable_id.empty()||ForegroundProcess::executable_identity(profile.executable)!=profile.executable_id)
                    throw ProcessBeforeDispatchError("Admitted process binding changed");
            }catch(const ProcessBeforeDispatchError&){throw;}catch(const std::filesystem::filesystem_error&){throw ProcessBeforeDispatchError("Admitted process binding is unavailable");}
            if(repository_context){
                auto current=agent_instructions+repository_context->prepare(token);
                for(const auto& folder_id:active_attached_guidance){auto& context=*attached_repository_contexts.at(folder_id);current.append("\n\nRepository guidance for registered workspace folder "+folder_id+" (all paths below are relative to this folder):\n");current+=context.prepare(token);}
                append_workspace_membership(current);
                if(!settings_.instruction_policy.instructions.empty()){current.append(instruction_prefix);current+=settings_.instruction_policy.instructions;}
                if(current.size()>65536)throw ToolFileError("Combined agent instructions exceed limits");
                request.messages.front().content=std::move(current);
                std::string encoded_metadata=repository_context->metadata();if(!active_attached_guidance.empty()){Json metadata={{"primary",Json::parse(encoded_metadata)},{"attached",Json::object()}};for(const auto& folder_id:active_attached_guidance)metadata["attached"][folder_id]=Json::parse(attached_repository_contexts.at(folder_id)->metadata());encoded_metadata=metadata.dump();}
                if(encoded_metadata!=delivered_repository_metadata){journal_.append_event(id,"agent.repository_scope",encoded_metadata).get();delivered_repository_metadata=encoded_metadata;}
            }
            auto response_started=std::chrono::steady_clock::now();
            if(read_workspace_){auto window=prepare_workspace_window();const auto fixed=[](std::vector<ModelToolDefinition> tools){std::erase_if(tools,[](const auto& tool){return is_agent_remote_tool(tool.name);});return tools;};const auto previous=coding_workspace_?fixed(request.tools):request.tools,current=coding_workspace_?fixed(window.tools):window.tools;if(current.size()!=previous.size()||!std::equal(current.begin(),current.end(),previous.begin(),[](const auto& a,const auto& b){return a.name==b.name&&a.description==b.description&&a.input_schema_json==b.input_schema_json;}))throw Conflict("Read workspace changed its admitted native catalogue");request=std::move(window);}
            std::optional<std::int64_t> first_token_ms;
            std::optional<ModelCallReservation> reservation;
            std::optional<PreparedModelContext> prepared_context;
            std::optional<ContextOwner> context_owner;
            auto trusted_current=request;trusted_current.messages.resize(instruction_messages);trusted_current.canonical_window.reset();
            if(context_manager){
                for(const auto& note:joined_process_notes)trusted_current.messages.push_back({MessageRole::system,note});
                if(!budget)throw ContextUnavailable("Context execution has no owned native budget");
                ContextOwner owner;owner.scope={admitted.parent_id.empty()?ContextScopeKind::session:ContextScopeKind::execution,
                    admitted.parent_id.empty()?admitted.session_id:id};
                owner.root_run_id=budget->root_id();owner.owner_run_id=id;owner.role=leaf||graph_agent?ModelCallRole::leaf:ModelCallRole::parent;
                owner.binding.provider_identity_json=execution_identity(settings_,provider.model);
                owner.binding.authority_identity=context_authority_identity(leaf?settings_:execution_settings,provider.model,workspace_?workspace_->identity():"workspace:none",
                    backend_catalog_->credential_versions(settings_));
                const auto& p=settings_.context->compaction;owner.binding.policy_id=p.id;owner.binding.policy_revision=p.revision;
                owner.binding.strategy_id=p.strategy_id;owner.binding.strategy_revision=p.strategy_revision;
                if(!planning_continuation.empty())owner.planning_call_id=planning_continuation;
                context_owner=owner;prepared_context=context_manager->prepare(owner,trusted_current,*budget,nullptr,token);
                request=prepared_context->request;reservation=prepared_context->inference;
                if(dynamic_root)budget->pin_context(prepared_context->snapshot);
                planning_continuation.clear();
            }else if(budget){
                if(settings_.provider_identity){
                    request=trusted_current;for(const auto& note:joined_process_notes)request.messages.push_back({MessageRole::system,note});
                    ProviderHistoryOwner owner{budget->root_id(),id,leaf||graph_agent?ModelCallRole::leaf:ModelCallRole::parent,
                        {admitted.parent_id.empty()?ContextScopeKind::session:ContextScopeKind::execution,admitted.parent_id.empty()?admitted.session_id:id},
                        execution_identity(settings_,provider.model),context_authority_identity(leaf?settings_:execution_settings,provider.model,workspace_?workspace_->identity():"workspace:none",backend_catalog_->credential_versions(settings_))};
                    const auto history=context_journal_.provider_history(owner).get();std::vector<std::size_t> projected;
                    TurnGoalProjection turn;
                    for(const auto& payload:history.groups)for(const auto& original:payload.source.originals){
                        turn.capture(original,request.messages.size());
                        auto decoded=message(original);
                        if(payload.reproject_provider_items&&decoded.role==MessageRole::assistant&&decoded.provider_items_json!="[]")projected.push_back(request.messages.size());
                        request.messages.push_back(std::move(decoded));
                    }
                    turn.apply(request);
                    const bool bounded_reads=bound_historical_file_reads(request,&projected);
                    if(!projected.empty())request=reproject_checked_provider_history(provider,request,projected);
                    if(!projected.empty()){
                        context_journal_.record_provider_history_replay({owner,{},history.source_binding,
                            context_digest(serialize_provider_history_projection(provider,request))}).get();
                    }
                    if(bounded_reads&&!read_workspace_)journal_.append_event(id,"agent.read_history_excerpted",Json{{"policy","native.tool-history-excerpt.v6"},{"source_binding",history.source_binding},{"projection_binding",context_digest(serialize_provider_history_projection(provider,request))}}.dump()).get();
                }else bound_historical_file_reads(request);
                reservation=planning_continuation.empty()?budget->reserve(id,leaf||graph_agent?ModelCallRole::leaf:ModelCallRole::parent,token):(remote_planning?journal_.reserve_dynamic_continuation(planning_continuation,"").get():budget->reserve_continuation(planning_continuation,token));
                planning_continuation.clear();
            }
            ModelCompletion response;Json reply;
            bool empty_recovered=false; // At most one correction of this inference step.
            bool durable_output=false,attempt_finished=false,rebuild_used=false;
            auto finish_context_attempt=[&](InferenceAttemptOutcome outcome,const std::optional<std::string>& actual={},const std::string& error_code={}){
                try{journal_.finish_inference_attempt({prepared_context->inference_step_id,reservation->attempt_id,outcome,
                    actual,error_code,std::chrono::ceil<std::chrono::milliseconds>(std::chrono::steady_clock::now()-response_started).count()}).get();attempt_finished=true;}
                catch(...){throw ContextOutcomeUnrecorded("Inference outcome could not be recorded");}
            };
            try{for(;;){
            response_started=std::chrono::steady_clock::now();first_token_ms.reset();durable_output=false;attempt_finished=false;
            bool visible_output=false;
            if(reservation)budget->start(*reservation,token);
            try{
            response=model_gateway_->complete(provider,request,[&](const ModelEvent& event) {
                if(!first_token_ms && (event.kind=="model.text" || event.kind=="model.refusal" || event.kind=="model.tool_delta" || event.kind=="model.reasoning")) first_token_ms=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now()-response_started).count();
                cancelled(token);journal_.append_event(id,event.kind,event.json).get();
                if(event.kind=="model.text"||event.kind=="model.refusal"||event.kind=="model.tool_delta"||event.kind=="model.reasoning"){
                    durable_output=true;
                    visible_output|=event.kind!="model.text"||!draft_progress::known(event.json);
                }
            },token);
            }catch(const AgentWorkerTimeoutRetry&){
                // Only the model dispatch is repeated. The owner has already
                // retired its reservation. Keep the exact tool results in place.
                if(timeout_recovered||durable_output||!read_workspace_||!budget||!reservation)
                    throw Conflict("Invalid model timeout recovery");
                attempt_finished=true;
                cancelled(token);
                request=prepare_workspace_window();
                reservation=budget->reserve(id,ModelCallRole::parent,token);
                timeout_recovered=true;
                continue;
            }catch(const AgentWorkerEmptyRetry&){
                if(empty_recovered||visible_output||!read_workspace_||!budget||!reservation)
                    throw Conflict("Empty response recovery has no owned attempt");
                attempt_finished=true;
                request=prepare_workspace_window();
                reservation=budget->reserve(id,ModelCallRole::parent,token);
                empty_recovered=true;
                continue;
            }catch(const AgentWorkerChatInputRetry&){
                const auto policy=read_workspace_?read_workspace_->execution_policy_id():std::string{};
                if((policy!="native.direct-agent"&&policy!="native.dynamic-plan")||chat_input_recovered||
                   durable_output||!budget||!reservation)throw Conflict("Chat recovery differs from its owned model attempt");
                // The owner already closed the rejected reservation without recording an assistant.
                attempt_finished=true;
                auto retry=read_workspace_->rebuild_request(reservation->attempt_id,request,token);
                reservation=budget->reserve(id,ModelCallRole::parent,token);
                request=std::move(retry);
                chat_input_recovered=true;
                continue;
            }catch(const ProviderHttpError& error){
                if(read_workspace_&&(read_workspace_->execution_policy_id()=="native.context"||read_workspace_->execution_policy_id()=="native.delegation")&&!rebuild_used&&!durable_output&&error.status==400&&error.code=="context_length_exceeded"){
                    if(!budget||!reservation)throw Conflict("Worker context rebuild has no funded native attempt");
                    request=read_workspace_->rebuild_request(reservation->attempt_id,request,token);
                    reservation=budget->reserve(id,ModelCallRole::parent,token);rebuild_used=true;continue;
                }
                if(context_manager&&!rebuild_used&&settings_.context->compaction.automatic&&!durable_output&&
                   error.status==400&&error.code=="context_length_exceeded"){
                    finish_context_attempt(InferenceAttemptOutcome::context_overflow,{},"context_length_exceeded");
                    prepared_context=context_manager->rebuild(*context_owner,trusted_current,*prepared_context,*budget,nullptr,token);
                    request=prepared_context->request;reservation=prepared_context->inference;rebuild_used=true;
                    if(dynamic_root)budget->pin_context(prepared_context->snapshot);
                    continue;
                }
                throw;
            }
            const auto elapsed=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now()-response_started).count();
            reply=assistant(response,provider.model,elapsed,first_token_ms);
            const auto context=provider_context_json(settings_,provider.model);if(!context.empty())reply["provider_context"]=Json::parse(context);
            if(prepared_context)finish_context_attempt(InferenceAttemptOutcome::completed,reply.dump());
            else if(reservation){const auto actual=budget->finish(*reservation,reply.dump());if(!actual.empty())reply=Json::parse(actual);}
            break;
            }}catch(const BudgetOutcomeUnrecorded&){throw;}
             catch(const ContextOutcomeUnrecorded&){throw;}
             catch(...){const auto failure=std::current_exception();
                if(reservation&&!attempt_finished){if(prepared_context)finish_context_attempt(token.stop_requested()?InferenceAttemptOutcome::cancelled:InferenceAttemptOutcome::failed);
                    else budget->finish(*reservation);}
                std::rethrow_exception(failure);}
            cancelled(token);
            if(coding_workspace_&&read_workspace_&&reservation&&!prepared_context&&!request.canonical_window&&
               !request.recovery_read){
                if(turn+1<settings_.max_turns&&recover_incomplete_reply(response,incomplete_replies))continue;
                if(inspection_review.observe(request,response)){
                    if(turn+1>=settings_.max_turns)throw ModelProtocolError("No model turn left for inspection review");
                    continue;
                }
                if(!source_review_requested && turn+1<settings_.max_turns &&
                   !expanded_source_review(request,response).empty()){
                    source_review_requested=true;
                    continue;
                }
                if(blank_model_stop(response))throw ModelProtocolError("Empty text action response");
            }
            if(response.finish_reason=="stop"){
                if(coding_workspace_&&coding_workspace_->join_background(reservation?reservation->attempt_id:std::to_string(turn),token))continue;
                if(process_){const auto joined=process_->join_run(id,token);if(!joined.empty()){
                    const auto observation=format_joined_process_observation(joined);
                    joined_process_notes.push_back(observation);if(!context_manager)request.messages.push_back({MessageRole::system,observation});
                    continue;
                }}
                if(dynamic_plan_owner&&!remote_planning){
                    const auto plan=journal_.dynamic_plan_for_owner(id).get();
                    if(plan&&!inspect_dynamic_plan(*plan).finished)return terminate(RunState::failed,{{"reason","dynamic_plan_incomplete"}});
                }
                if(dynamic_root){
                    stop_mcp_observers();
                    return journal_.complete_dynamic_owner(id,reply.dump(),budget->segment_id(),budget->active_elapsed_ms()).get();
                }
                stop_mcp_observers();
                return journal_.complete_run(id,reply.dump()).get();
            }

            if(response.finish_reason=="length")throw ModelProtocolError("Model output token limit reached before completing the agent turn");
            if(response.finish_reason!="tool_calls" || (!workspace_&&!read_workspace_&&xlang_tools.empty())) throw ModelProtocolError("Model did not produce a complete supported turn");
            const auto is_planning=[](const auto& call){return call.name=="plan_tasks"||call.name=="revise_plan"||call.name=="inspect_plan";};
            if(std::any_of(response.tool_calls.begin(),response.tool_calls.end(),is_planning)){
                if(!dynamic_plan_owner||response.tool_calls.size()!=1)throw ModelProtocolError("Planning must be the sole tool call of its admitted planning owner turn");
                const auto& call=response.tool_calls.front();const auto activity=id+":plan:"+call.id;
                if(!remote_planning)journal_.append_event(id,"tool.started",Json{{"activity_id",activity},{"call_id",call.id},{"name",call.name},{"arguments",Json::parse(call.arguments_json)},{"arguments_json",call.arguments_json}}.dump()).get();
                close_mcp();stop_mcp_observers();DynamicExecutionResult actual;
                const DynamicPlanCapabilities remote_capabilities;const auto& capabilities=remote_planning?remote_capabilities:(dynamic_root?*root_caps:*child_caps);
                const bool yielded_leaf=dynamic_child&&budget->yield_leaf();
                try{actual=planning_->invoke(id,call,reply.dump(),reservation->attempt_id,execution_settings,capabilities,budget,token,planning_guidance);}
                catch(const DynamicPlanRejected& error){
                    if(yielded_leaf)budget->reacquire_leaf(token);
                    if(!remote_planning)journal_.record_rejected_dynamic_tool_turn(id,reservation->attempt_id,reply.dump(),error.code).get();
                    reload_history();refresh_tools();continue;
                }catch(...){if(yielded_leaf)budget->reacquire_leaf(token);throw;}
                if(yielded_leaf&&!actual.paused)budget->reacquire_leaf(token);
                if(actual.paused)return actual.root;
                if(!actual.call_id.empty())commit_plan_result(actual);
                else if(remote_planning)reload_history();
                else{
                    const auto output=Json::parse(actual.result_json);
                    journal_.append_event(id,"tool.completed",Json{{"activity_id",activity},{"call_id",call.id},{"name",call.name},{"data",output}}.dump()).get();
                    journal_.record_tool_turn(id,reply.dump(),{Json{{"content",output.dump()},{"tool_call_id",call.id}}.dump()}).get();reload_history();
                }
                refresh_tools();continue;
            }
            std::vector<std::string> results;std::vector<ModelMessage> continuation;
            continuation.push_back({MessageRole::assistant,response.content,response.tool_calls,{},response.refusal,response.provider_items_json});
            std::size_t index=0;bool refresh_mcp_after_turn=false;
            for(const auto& call:response.tool_calls) {
                cancelled(token);
                const auto activity=id+":"+(reservation?reservation->attempt_id:std::to_string(turn))+":"+std::to_string(index++);
                journal_.append_event(id,"tool.started",Json{{"activity_id",activity},{"call_id",call.id},{"name",call.name},{"arguments",Json::parse(call.arguments_json)}}.dump()).get();
                Json output;bool success=false;std::optional<std::string> exact_output;
                try {
                    if(worker_callables.contains(call.name)){
                        if(!callable_tool_host||!read_workspace_)throw ToolAccessDenied("Callable worker owner is unavailable");AgentCallableInvocation invocation;invocation.run_id=id;invocation.attempt_id=reservation?reservation->attempt_id:std::to_string(turn);invocation.call_id=call.id;invocation.workspace_id=read_workspace_->workspace_id();invocation.workspace_revision=read_workspace_->workspace_revision();invocation.tool_name=call.name;invocation.arguments_json=call.arguments_json;invocation.tool_index=static_cast<std::uint32_t>(index-1);const auto result=callable_tool_host->invoke(invocation,token);output=Json::parse(result.output_json);exact_output=result.output_json;success=result.success;
                    }else if(is_agent_file_tool(call.name)){
                        if(!file_tool_host)throw ToolAccessDenied("File tool is not admitted for this run");
                        AgentFileToolInvocation invocation;invocation.run_id=id;invocation.attempt_id=reservation?reservation->attempt_id:std::to_string(turn);invocation.call_id=call.id;
                        invocation.workspace_id=read_workspace_?read_workspace_->workspace_id():(run_workspace_tools?run_workspace_tools->workspace_id():workspace_->identity());invocation.workspace_revision=read_workspace_?read_workspace_->workspace_revision():(run_workspace_tools?run_workspace_tools->revision():1);
                        invocation.folder_id=invocation.workspace_id;invocation.tool_name=call.name;invocation.arguments_json=call.arguments_json;
                        Json args;try{args=Json::parse(mcp_compact_object(call.arguments_json));}catch(const McpProtocolError&){throw std::invalid_argument("Invalid file-tool arguments");}
                        if(args.contains("folder_id")){if(!args["folder_id"].is_string())throw std::invalid_argument("Workspace folder ID must be text");invocation.folder_id=args["folder_id"].get<std::string>();}
                        auto result=file_tool_host->invoke(invocation,token);output=Json::parse(result.output_json);exact_output=result.output_json;success=result.success;
                    }else if((coding_workspace_&&is_agent_remote_tool(call.name))||mcp_tools.contains(call.name)||(a2a_tools&&call.name.starts_with("a2a_delegate_"))){
                        if(!remote_tool_host)throw ToolAccessDenied("Remote tool is not admitted for this run");
                        AgentRemoteToolInvocation invocation;invocation.run_id=id;invocation.attempt_id=reservation?reservation->attempt_id:std::to_string(turn);invocation.call_id=call.id;
                        invocation.workspace_id=read_workspace_?read_workspace_->workspace_id():(run_workspace_tools?run_workspace_tools->workspace_id():workspace_->identity());invocation.workspace_revision=read_workspace_?read_workspace_->workspace_revision():(run_workspace_tools?run_workspace_tools->revision():1);
                        invocation.tool_index=static_cast<std::uint32_t>(index-1);invocation.tool_name=call.name;invocation.arguments_json=call.arguments_json;
                        auto result=remote_tool_host->invoke(invocation,token);output=Json::parse(result.output_json);exact_output=result.output_json;success=result.success;
                    }else if(is_agent_process_tool(call.name)){
                        if(!process_tool_host)throw ToolAccessDenied("Process tool is not admitted for this run");
                        AgentProcessToolInvocation invocation;invocation.run_id=id;invocation.attempt_id=reservation?reservation->attempt_id:std::to_string(turn);invocation.call_id=call.id;
                        invocation.workspace_id=read_workspace_?read_workspace_->workspace_id():(run_workspace_tools?run_workspace_tools->workspace_id():workspace_->identity());invocation.workspace_revision=read_workspace_?read_workspace_->workspace_revision():(run_workspace_tools?run_workspace_tools->revision():1);
                        invocation.folder_id=invocation.workspace_id;invocation.tool_name=call.name;invocation.arguments_json=call.arguments_json;
                        if(call.name=="run_process"){Json args;try{args=Json::parse(mcp_compact_object(call.arguments_json));}catch(const McpProtocolError&){throw std::invalid_argument("Invalid process-tool arguments");}if(args.contains("folder_id")){if(!args["folder_id"].is_string())throw std::invalid_argument("Workspace folder ID must be text");invocation.folder_id=args["folder_id"].get<std::string>();}}
                        auto result=process_tool_host->invoke(invocation,token);exact_output=result.output_json;output=Json::parse(result.output_json);success=result.success;
                    }else if((is_agent_read_tool(call.name)&&(call.name!="language_server"||language_servers_||read_workspace_))||(read_workspace_&&(is_agent_guidance_tool(call.name)||(call.name=="delegate_tasks"&&!leaf)))){
                        if(!read_tool_host)throw ToolAccessDenied("Workspace read is not admitted for this run");
                        AgentWorkspaceInvocation invocation;invocation.run_id=id;invocation.attempt_id=reservation?reservation->attempt_id:std::to_string(turn);invocation.call_id=call.id;
                        invocation.workspace_id=read_workspace_?read_workspace_->workspace_id():(run_workspace_tools?run_workspace_tools->workspace_id():workspace_->identity());invocation.workspace_revision=read_workspace_?read_workspace_->workspace_revision():(run_workspace_tools?run_workspace_tools->revision():1);
                        invocation.folder_id=invocation.workspace_id;invocation.tool_name=call.name;invocation.arguments_json=call.arguments_json;
                        Json args;try{args=Json::parse(mcp_compact_object(call.arguments_json));}catch(const McpProtocolError&){throw std::invalid_argument("Invalid workspace read arguments");}
                        if(args.contains("folder_id")){if(!args["folder_id"].is_string())throw std::invalid_argument("Workspace folder ID must be text");invocation.folder_id=args["folder_id"].get<std::string>();}
                        auto result=read_tool_host->invoke(invocation,token);output=Json::parse(result.output_json);exact_output=result.output_json;success=result.success;
                    }else if(is_agent_guidance_tool(call.name)&&guidance_tool_host){
                        AgentWorkspaceInvocation invocation;invocation.run_id=id;invocation.attempt_id=reservation?reservation->attempt_id:std::to_string(turn);invocation.call_id=call.id;
                        invocation.workspace_id=read_workspace_?read_workspace_->workspace_id():(run_workspace_tools?run_workspace_tools->workspace_id():workspace_->identity());invocation.workspace_revision=read_workspace_?read_workspace_->workspace_revision():(run_workspace_tools?run_workspace_tools->revision():1);
                        invocation.folder_id=invocation.workspace_id;invocation.tool_name=call.name;invocation.arguments_json=call.arguments_json;
                        Json args;try{args=Json::parse(mcp_compact_object(call.arguments_json));}catch(const McpProtocolError&){throw std::invalid_argument("Invalid guidance arguments");}
                        if(args.contains("folder_id")){if(!args["folder_id"].is_string())throw std::invalid_argument("Invalid guidance folder");invocation.folder_id=args["folder_id"].get<std::string>();}
                        auto result=guidance_tool_host->invoke(invocation,token);output=Json::parse(result.output_json);success=result.success;
                    }else{
                    bool guidance_ready=true;
                    RepositoryInstructionContext* selected_repository_context=repository_context.get();
                    if(permission_denied(call.name,"*"))throw AgentPermissionDenied("Selected agent policy denied this tool resource");
                    if(selected_repository_context&&call.name!="list_skills"&&call.name!="load_skill")guidance_ready=selected_repository_context->skills().ready(token);
            if(!guidance_ready){output={{"error",{{"code","repository_instructions_required"},{"message","No requested action or approval proposal occurred. Updated repository or skill guidance will be supplied in the next model request; reconsider this call using it."}}}};}
                    else if(call.name=="delegate_tasks"&&budget&&!leaf&&delegation_&&settings_.delegation){
                        auto frozen=execution_settings;frozen.provider=provider;frozen.tool_allowlist=effective_tool_allowlist;frozen.selectable_models=models();
                        output=Json::parse(delegation_->invoke(id,call,reply.dump(),frozen,budget,token));
                    } else if(const auto registered=xlang_tools.find(call.name);registered!=xlang_tools.end()) {
                        if(!callable_tool_host)throw ToolAccessDenied("Trusted callable owner is unavailable");
                        AgentCallableInvocation invocation;invocation.run_id=id;invocation.attempt_id=reservation?reservation->attempt_id:std::to_string(turn);invocation.call_id=call.id;
                        invocation.workspace_id=run_workspace_tools?run_workspace_tools->workspace_id():(workspace_?workspace_->identity():"workspace:none");invocation.workspace_revision=run_workspace_tools?run_workspace_tools->revision():1;
                        invocation.tool_name=call.name;invocation.arguments_json=call.arguments_json;
                        auto result=callable_tool_host->invoke(invocation,token);output=Json::parse(result.output_json);guidance_ready=result.success;
                    } else {
                        throw ToolAccessDenied("Tool has no admitted backend implementation");
                    }
                    success=guidance_ready;
                    }
                }
                catch(const PermissionCancelled&) {throw;}
                catch(const RootBudgetExhausted&){output={{"error",{{"code","delegation_budget_exhausted"},{"message","No additional children were admitted; the root execution allowance is exhausted"}}}};}
                catch(const DelegationCapacityUnavailable&){output={{"error",{{"code","delegation_capacity_unavailable"},{"message","No children were admitted; the native leaf queue is full"}}}};}
                catch(const PermissionDenied&) {output={{"error",{{"code","permission_denied"},{"message","Controller denied this operation; the requested effect was not dispatched"}}}};}
                catch(const PermissionExpired&) {output={{"error",{{"code","permission_expired"},{"message","Approval expired; the requested effect was not dispatched"}}}};}
                catch(const WorkspaceEffectUncertain& error) {output={{"error",{{"code","effect_resource_uncertain"},{"message",std::string(error.what())+". No effect was dispatched; inspect and reconcile the earlier operation before retrying."}}}};}
                catch(const McpCatalogueChanged&) {refresh_mcp_after_turn=true;output={{"error",{{"code","mcp_catalogue_changed"},{"message","MCP catalogue changed before dispatch; no effect occurred. Available tools were refreshed; reconsider this call."}}}};}
                catch(const McpEffectNotDispatched&) {output={{"error",{{"code","mcp_not_dispatched"},{"message","MCP request was not dispatched"}}}};}
                catch(const A2aEffectNotDispatched&) {output={{"error",{{"code","a2a_not_dispatched"},{"message","Remote A2A request was not dispatched"}}}};}
                catch(const ProcessBeforeDispatchError&) {output={{"error",{{"code","process_not_dispatched"},{"message","Process did not execute; launch preconditions were unavailable or changed"}}}};}
                catch(const ToolGuidanceChanged&) {output={{"error",{{"code","repository_instructions_required"},{"message","Approved proposal was retired without dispatch because repository guidance changed. Updated guidance will be supplied before a new call and new approval."}}}};}
                catch(const ToolEditNeedsPatch& error) {output={{"error",{{"code","edit_requires_patch"},{"message",error.what()}}}};}
                catch(const ToolContentConflict&) {output={{"error",{{"code","content_conflict"},{"message","No file effect was applied because the current contents or target preconditions changed. Re-read the current state with read_file or search_files, then make a fresh edit/create/patch call from that state. If the user's requested result remains clear, preserve unrelated changes and retry without asking them to restate it; normal approval still applies. Stop only if the new state makes the requested outcome ambiguous. Do not repeat stale arguments. For edit_file, old_text must exactly match the current file contents."}}}};}
                catch(const ToolCancelled&) {throw;}
                catch(const XlangPythonCancelled&) {throw ToolCancelled("Trusted xlang3 tool call cancelled");}
                catch(const XlangPythonExecutionError&) {output={{"error",{{"code","xlang3_tool_failed"},{"message","Trusted xlang3 tool execution failed"}}}};}
                catch(const AgentPermissionDenied&) {output={{"error",{{"code","agent_permission_denied"},{"message","The selected agent permission rules denied this resource; the tool was not dispatched"}}}};}
                catch(const ToolAccessDenied&) {output={{"error",{{"code","access_denied"},{"message","Workspace policy denied this operation"}}}};}
                catch(const ToolFileError&) {output={{"error",{{"code","file_unavailable"},{"message","File is unavailable, binary, outside limits or unreadable"}}}};}
                catch(const PatchInvalid&) {output={{"error",{{"code","invalid_patch"},{"message",native_patch_syntax_error}}}};}
                catch(const std::invalid_argument&) {output=invalid_tool_arguments(call,request.tools);}
                cancelled(token);
                journal_.append_event(id,success?"tool.completed":"tool.failed",Json{{"activity_id",activity},{"call_id",call.id},{"name",call.name},{"data",output}}.dump()).get();
                const auto content=exact_output.value_or(output.dump());results.push_back(Json{{"content",content},{"tool_call_id",call.id}}.dump());
                continuation.push_back({MessageRole::tool,content,{},call.id});
            }
            // There can be no later wait_process call on the final tool turn.
            // Settle this run's outstanding, nonpersistent jobs before recording
            // the terminal tool turn. The normal cancellation/deadline still applies.
            if(turn+1==settings_.max_turns){
                if(process_)(void)process_->join_run(id,token);
            }
            // The assistant call and all matching results commit together; a
            // cancelled/crashed read batch cannot leave dangling call messages.
            const bool delegated=std::any_of(response.tool_calls.begin(),response.tool_calls.end(),[](const auto& call){return call.name=="delegate_tasks";});
            try{journal_.record_tool_turn(id,reply.dump(),std::move(results),repository_context?std::optional<SkillSelections>{repository_context->skills().selections()}:std::nullopt).get();}
            catch(...){if(delegated)throw DelegationOutcomeUnrecorded("Delegation parent conversation could not be committed; recovery is required");throw;}
            if(refresh_mcp_after_turn){refresh_tools();}
            if(!context_manager)for(auto& next:continuation) request.messages.push_back(std::move(next));
        }
        return terminate(RunState::failed,{{"reason","model_turn_limit"}});
    } catch(const AgentTerminalHandoff&) {throw;}
      catch(const TransportCancelled&) {return terminate(timed_out?RunState::failed:RunState::cancelled,{{"reason",timed_out?"agent_timeout":"cancelled"}});}
      catch(const RootBudgetDeadlineExceeded&){return terminate(RunState::failed,{{"reason","agent_timeout"}});}
      catch(const RootBudgetExhausted&){return terminate(RunState::failed,{{"reason","execution_budget_exhausted"}});}
      catch(const BudgetOutcomeUnrecorded&){throw;}
      catch(const ContextOutcomeUnrecorded&){throw;}
      catch(const ContextCapacityExceeded&){return terminate(RunState::failed,{{"reason","context_capacity_exceeded"}});}
      catch(const ModelRequestCapacityExceeded&){return terminate(RunState::failed,{{"reason","context_capacity_exceeded"}});}
      catch(const ContextUnavailable&){return terminate(RunState::failed,{{"reason","context_unavailable"}});}
      catch(const DelegationOutcomeUnrecorded&){throw;}
      catch(const DynamicOutcomeUnrecorded&){throw;}
      catch(const NativeChildOutcomeUnrecorded&){throw;}
      catch(const DynamicHumanExpired&){return terminate(RunState::failed,{{"reason","human_input_expired"}});}
      catch(const DynamicPlanUnavailable&){return terminate(RunState::failed,{{"reason","dynamic_configuration_changed"}});}
      catch(const ProcessBeforeDispatchError&){return terminate(RunState::failed,{{"reason","dynamic_configuration_changed"}});}
      catch(const PermissionCancelled&) {return terminate(timed_out?RunState::failed:RunState::cancelled,{{"reason",timed_out?"agent_timeout":"cancelled"}});}
      catch(const ToolGuidanceChanged&) {return terminate(RunState::failed,{{"reason","skill_context_unavailable"}});}
      catch(const ToolMutationUncertain&) {return terminate(RunState::failed,{{"reason","file_effect_uncertain"}});}
      catch(const AgentFileToolOutcomeUnrecorded&){throw;}
      catch(const EditOutcomeUnrecorded&) {throw;} // Leave claim for recovery; AgentService degrades admission.
      catch(const McpOutcomeUnrecorded&) {throw;}
      catch(const A2aOutcomeUnrecorded&) {throw;}
      catch(const ProcessOutcomeUnrecorded&) {throw;}
      catch(const AgentCallableOutcomeUnrecorded&) {throw;}
      catch(const AgentCallableEffectUncertain&) {return terminate(RunState::failed,{{"reason","trusted_callable_effect_uncertain"}});}
      catch(const ProcessEffectUncertain&) {return terminate(RunState::failed,{{"reason","process_effect_uncertain"}});}
      catch(const McpEffectUncertain&) {return terminate(RunState::failed,{{"reason","mcp_effect_uncertain"}});}
      catch(const A2aEffectUncertain&) {return terminate(RunState::failed,{{"reason","a2a_effect_uncertain"}});}
      catch(const SchemaEvaluationCancelled&) {return terminate(timed_out?RunState::failed:RunState::cancelled,{{"reason",timed_out?"agent_timeout":"cancelled"}});}
      catch(const SchemaEvaluationFailure&) {return terminate(RunState::failed,{{"reason","mcp_schema_evaluation_unavailable"}});}
      catch(const McpTransportCancelled&) {return terminate(timed_out?RunState::failed:RunState::cancelled,{{"reason",timed_out?"agent_timeout":"cancelled"}});}
      catch(const McpTransportError&) {return terminate(RunState::failed,{{"reason","mcp_transport_failure"}});}
      catch(const McpProtocolError&) {return terminate(RunState::failed,{{"reason","mcp_protocol_failure"}});}
      catch(const ToolCancelled&) {return terminate(timed_out?RunState::failed:RunState::cancelled,{{"reason",timed_out?"agent_timeout":"cancelled"}});}
      catch(const ProviderHttpError& error) {
          Json detail={{"reason","provider_http_error"},{"status",error.status}};
          if(error.retry_at_ms) detail["retry_at_ms"]=*error.retry_at_ms;
          if(!error.type.empty()) detail["provider_error_type"]=error.type;
          if(!error.code.empty()) detail["provider_error_code"]=error.code;
          if(!error.param.empty()) detail["provider_error_param"]=error.param;
          return terminate(RunState::failed,detail);
      }
      catch(const TransportTimeout&) {return terminate(RunState::failed,{{"reason","provider_timeout"}});}
        catch(const TransportError& error) {
            Json detail={{"reason","provider_transport_error"}};
            if(const auto code=provider_native_transport_error(error.what()))detail["native_error"]=*code;
            return terminate(RunState::failed,detail);
        }
      catch(const ModelProtocolError& error) {Json detail={{"reason","model_protocol_error"}};const auto code=model_protocol_diagnostic(error);if(!code.empty())detail["protocol_error_code"]=std::string(code);return terminate(RunState::failed,detail);}
      catch(const IncompatibleProviderHistory&) {return terminate(RunState::failed,{{"reason","incompatible_provider_history"}});}
      catch(const std::exception&) {return terminate(RunState::failed,{{"reason","agent_error"}});}
}
}

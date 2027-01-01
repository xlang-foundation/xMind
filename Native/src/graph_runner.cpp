#include "agentflow/mcp_client_factory.hpp"
#include "agentflow/graph_runner.hpp"
#include "agentflow/repository_instruction_context.hpp"
#include "agentflow/edit_executor.hpp"
#include "agentflow/create_executor.hpp"
#include "agentflow/restore_executor.hpp"
#include "agentflow/patch_tool.hpp"
#include "agentflow/mcp_tool_registry.hpp"
#include "agentflow/mcp_run_subscription_observer.hpp"
#include "agentflow/schema_worker.hpp"
#include "agentflow/agent_authority.hpp"
#define NOMINMAX
#include <windows.h>
#include "nlohmann/json.hpp"
#include <algorithm>
#include <future>
#include <thread>
#include <random>
#include <sstream>
#include <iomanip>
#include <set>
#include <condition_variable>
#include <atomic>
#include <filesystem>
namespace agentflow {
namespace {
using Json=nlohmann::json;
constexpr std::size_t max_registered_graph_agent_turns=16;
// Bind provenance to the admitted graph, never to fields in a tool response.
// Only follow a nested result when the pinned definition is a graph invocation.
Json result_origin(const Json& definitions,const Json& record){
    const auto definition=std::find_if(definitions.begin(),definitions.end(),[&](const Json& candidate){
        return candidate.at("id")==record.at("id");
    });
    if(definition==definitions.end())throw Conflict("Graph result has no admitted node");
    const auto& type=definition->at("type");
    Json origin={{"type",type}};
    if(type=="tool")origin["tool"]=definition->at("tool");
    if(type=="graph"){
        origin["graph_id"]=definition->at("graph_id");
        origin["graph_revision"]=definition->at("graph_revision");
        const auto& output=record.at("output");
        if(output.contains("nodes")&&output.at("nodes").is_array()){
            auto sources=Json::object();
            for(const auto& child:output.at("nodes")){
                if(child.at("state")=="completed")
                    sources[child.at("id").get<std::string>()]=result_origin(definition->at("graph_spec").at("nodes"),child);
            }
            origin["nodes"]=std::move(sources);
        }
    }
    return origin;
}
std::string graph_join(const GraphRootRecord& root,const GraphPlan& plan){
    auto outputs=Json::parse(root.checkpoint_json).at("nodes");
    std::string heading="Completed graph "+root.graph_id+".";
    // A child join is also a bounded dependency input. Keep those bytes stable
    // and annotate only the final conversation record visible to reviewers.
    if(root.run.parent_id.empty()){
        const auto spec=Json::parse(plan.json());
        for(auto& node:outputs){
            if(node.at("state")=="completed")node["origin"]=result_origin(spec.at("nodes"),node);
        }
        heading+=" Run "+root.run.id+", graph revision "+std::to_string(root.graph_revision)+".";
    }
    return Json{{"content",heading+"\n\n```json\n"+outputs.dump(2)+"\n```"},
                {"source","graph_join"},{"graph_id",root.graph_id},{"nodes",std::move(outputs)}}.dump();
}
std::string identifier(){std::random_device random;std::ostringstream value;value<<std::hex<<std::setfill('0');for(int i=0;i<4;++i)value<<std::setw(8)<<random();return value.str();}
bool terminal(RunState state){return state==RunState::completed || state==RunState::failed || state==RunState::cancelled;}
bool configuration_id(const std::string& value){return !value.empty() && value.size()<=64 && value.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")==std::string::npos;}
std::string public_identity(const AgentSettings& settings,const std::string& selected){
    const auto context=provider_context_json(settings,selected);if(!context.empty())return context;
    const auto wire=settings.provider.wire==ProviderWire::responses?"responses":settings.provider.wire==ProviderWire::anthropic_messages?"anthropic-messages":settings.provider.wire==ProviderWire::gemini_generate_content?"gemini-generate-content":"chat-completions";
    return Json{{"wire",wire},{"model_id",selected.empty()?settings.provider.model:selected}}.dump();
}
bool same_budget(const RootBudgetSpec& left,const RootBudgetSpec& right){
    return left.policy_id==right.policy_id&&left.policy_revision==right.policy_revision&&left.workspace_identity==right.workspace_identity&&
        left.provider_identity_json==right.provider_identity_json&&left.max_children==right.max_children&&left.max_parallel==right.max_parallel&&
        left.max_model_calls==right.max_model_calls&&left.wall_limit_ms==right.wall_limit_ms;
}
bool same_context(const GraphContextSpec& left,const GraphContextSpec& right){
    if(left.backend_identity!=right.backend_identity||left.token_context!=right.token_context||left.agents.size()!=right.agents.size())return false;
    for(std::size_t i=0;i<left.agents.size();++i){const auto& a=left.agents[i];const auto& b=right.agents[i];
        if(a.node_id!=b.node_id||a.model_id!=b.model_id||a.provider_identity_json!=b.provider_identity_json||a.backend_identity!=b.backend_identity||a.turn_limit!=b.turn_limit)return false;
    }return true;
}
struct McpCredentialUnavailable : std::runtime_error {using std::runtime_error::runtime_error;};
std::optional<WorkspaceMembershipSnapshot> saved_graph_workspace_membership(PersistenceService& persistence,const std::string& owner){
    std::optional<WorkspaceMembershipSnapshot> result;
    for(const auto& event:persistence.events(owner).get())if(event.kind=="agent.workspace_membership"){
        if(result)throw ToolAccessDenied("Graph contains duplicate workspace membership snapshots");
        const auto value=Json::parse(event.json);
        if(!value.is_object()||!value.contains("workspace_id")||!value["workspace_id"].is_string()||
            !value.contains("revision")||!value["revision"].is_number_integer()||!value.contains("folders")||!value["folders"].is_array()||
            value["folders"].empty()||value["folders"].size()>256)throw ToolAccessDenied("Saved graph workspace membership is invalid");
        WorkspaceMembershipSnapshot snapshot;snapshot.workspace_id=value["workspace_id"].get<std::string>();snapshot.revision=value["revision"].get<std::int64_t>();
        for(const auto& folder:value["folders"]){if(!folder.is_object()||!folder.contains("folder_id")||!folder["folder_id"].is_string()||!folder.contains("root")||!folder["root"].is_string())throw ToolAccessDenied("Saved graph folder binding is invalid");snapshot.folders.push_back({folder["folder_id"].get<std::string>(),folder["root"].get<std::string>()});}
        result=std::move(snapshot);
    }
    return result;
}
}
struct GraphRunner::ExecutionScope {
    std::string root_id;
    std::chrono::steady_clock::time_point deadline;
    std::shared_ptr<RootExecutionBudget> budget;
    std::mutex waiting_mutex;std::set<std::string> waiting;
    bool quiescent(const std::string& id){std::lock_guard lock(waiting_mutex);return waiting.contains(id);}
    void relinquish(const std::string& id){std::lock_guard lock(waiting_mutex);waiting.insert(id);}
    const std::size_t capacity;
    std::atomic<std::size_t> active=0;
    ExecutionScope(std::string root,std::chrono::steady_clock::time_point limit,std::size_t count):root_id(std::move(root)),deadline(limit),capacity(count){}
    bool acquire(){auto observed=active.load();while(observed<capacity){if(active.compare_exchange_weak(observed,observed+1))return true;}return false;}
    void release(){active.fetch_sub(1);}
};
GraphRunner::GraphRunner(PersistenceService& store,AgentSettings settings,std::size_t count):store_(store),settings_(std::move(settings)),limit_(count){
    if(count<1 || count>8 || settings_.run_timeout.count()<1 || settings_.run_timeout>std::chrono::hours(1))throw std::invalid_argument("Invalid graph execution budget");
    // MCP-only graphs do not construct AgentRunner; validate their immutable
    // trusted configuration snapshot independently of provider availability.
    if(settings_.mcp_servers.size()>16)throw std::invalid_argument("MCP server count exceeds limits");
    std::set<std::string> servers;
    for(const auto& server:settings_.mcp_servers)if(!configuration_id(server.id) || server.revision<1 || server.revision>9007199254740991LL || !servers.insert(server.id).second)throw std::invalid_argument("Invalid registered MCP graph configuration");
    if(settings_.workspace)workspace_=std::make_unique<WorkspaceTools>(*settings_.workspace);
    // Stored profiles can exist before this owner binds a workspace. Keep them
    // inactive; validate() still rejects every direct tool without a workspace.
    if(workspace_ && !settings_.process_profiles.empty()){
        process_=std::make_unique<ProcessExecutor>(store_,*workspace_,*settings_.workspace,settings_.process_profiles);
        settings_.process_profiles=process_->profiles();
    }
    if(!settings_.provider.model.empty()){
        auto graph_agent=settings_;
        if(graph_agent.context)graph_agent.max_turns=std::min(graph_agent.max_turns,max_registered_graph_agent_turns);
        graph_agent.delegation.reset();graph_agent.planning.reset();
        agents_=std::make_unique<AgentRunner>(store_,std::move(graph_agent));
    }
}
GraphRunner::~GraphRunner()=default;
std::string GraphRunner::provider_context(const std::string& model_id)const{return provider_context_json(settings_,model_id);}
std::vector<std::string> GraphRunner::models() const{return agents_?agents_->models():std::vector<std::string>{};}
void GraphRunner::validate(const GraphPlan& plan,const std::string& model) const{
    const auto configured=models();if(!model.empty()&&!settings_.provider_identity&&std::find(configured.begin(),configured.end(),model)==configured.end())throw std::invalid_argument("Graph model is not configured");
    const std::vector<std::string> reads{"read_file","list_files","search_files","find_files","glob_files","read_repository_instructions"};
    std::size_t agent_count=0;
    const auto visit=[&](auto&& self,const GraphPlan& current,bool nested)->void {for(const auto& node:current.nodes()){
        if(node.kind==GraphNodeKind::graph){self(self,GraphPlan(node.graph->specification_json),true);continue;}

        if(node.kind==GraphNodeKind::agent){if(!agents_)throw RunUnavailable("Graph agent execution requires a configured model");if(!node.model_id.empty() && std::find(configured.begin(),configured.end(),node.model_id)==configured.end())throw std::invalid_argument("Graph node model is not configured");}
        if(node.kind==GraphNodeKind::agent)++agent_count;
        if(node.kind==GraphNodeKind::tool){
            if(!workspace_)throw std::invalid_argument("Graph tool requires a verified workspace");
            if(node.mcp){
                const auto found=std::find_if(settings_.mcp_servers.begin(),settings_.mcp_servers.end(),[&](const auto& server){return server.id==node.mcp->server_id;});
                if(found==settings_.mcp_servers.end() || !found->enabled || found->revision!=node.mcp->config_revision)throw GraphMcpUnavailable("Graph MCP server binding is unavailable or has changed");
            }else{const bool read=std::find(reads.begin(),reads.end(),node.tool)!=reads.end();const bool write=settings_.approved_edits && (node.tool=="edit_file" || node.tool=="create_file" || node.tool=="apply_patch" || node.tool=="restore_operation");if(!read && !write && !(node.tool=="run_process" && process_))throw std::invalid_argument("Graph tool is not registered for direct execution");}
        }
    }
    };visit(visit,plan,false);
    if((settings_.context||settings_.graph_execution)&&agent_count>8)throw GraphContextUnavailable("Context graph agent admission exceeds its shared child limit");
}
std::optional<RootBudgetSpec> GraphRunner::execution_budget(const GraphPlan& plan,const std::string& model)const{
    validate(plan,model);if((!settings_.context&&!settings_.graph_execution)||graph_agent_paths(plan).empty())return {};
    return RootBudgetSpec{"native.graph-context",1,workspace_?workspace_->identity():"workspace:none",public_identity(settings_,model),8,
        static_cast<std::int64_t>(std::min<std::size_t>(limit_,2)),32,settings_.run_timeout.count()};
}
std::optional<GraphContextSpec> GraphRunner::execution_context(const GraphPlan& plan,const std::string& model)const{
    if(!execution_budget(plan,model))return {};
    auto child=settings_;child.delegation.reset();child.planning.reset();
    child.max_turns=std::min(child.max_turns,max_registered_graph_agent_turns);
    const auto credentials=agent_authority_credentials(store_,child);const auto workspace=workspace_?workspace_->identity():"workspace:none";
    GraphContextSpec result;result.token_context=settings_.context.has_value();auto bindings=Json::array();
    for(const auto& node:graph_agent_paths(plan)){
        const auto selected=node.model_id.empty()?(model.empty()?settings_.provider.model:model):node.model_id;
        GraphContextAgent captured{node.node_path,selected,public_identity(child,selected),context_authority_identity(child,selected,workspace,credentials),static_cast<std::int64_t>(child.max_turns)};
        bindings.push_back({{"node",captured.node_id},{"model",captured.model_id},{"provider",captured.provider_identity_json},{"authority",captured.backend_identity},{"turn_limit",captured.turn_limit}});
        result.agents.push_back(std::move(captured));
    }
    result.backend_identity=context_digest(std::string(result.token_context?"native.graph.context.v1:":"native.graph.process.v1:")+plan.json()+":"+bindings.dump());return result;
}
void GraphRunner::require_process_profile(const std::string& id,std::int64_t revision) const {
    const auto found=std::find_if(settings_.process_profiles.begin(),settings_.process_profiles.end(),
        [&](const auto& profile){return profile.id==id;});
    if(found==settings_.process_profiles.end())throw NotFound("Validation process profile is not registered");
    if(found->revision!=revision)throw Conflict("Validation process profile revision changed");
}

std::optional<WorkspaceMembershipSnapshot> GraphRunner::workspace_membership_admission()const{
    if(!workspace_)return {};
    auto snapshot=settings_.workspace_membership_snapshot?settings_.workspace_membership_snapshot():WorkspaceMembershipSnapshot{
        workspace_->identity(),1,{{workspace_->identity(),workspace_->root_path()}}};
    if(snapshot.workspace_id!=workspace_->identity()||snapshot.folders.empty()||snapshot.folders.front().folder_id!=snapshot.workspace_id||snapshot.folders.front().root!=workspace_->root_path())
        throw ToolAccessDenied("Graph workspace membership differs from the selected primary folder");
    WorkspaceToolSet verified(snapshot.workspace_id,snapshot.revision,snapshot.folders);
    return snapshot;
}
std::string GraphRunner::capture_prompt_attachments_json(const std::vector<PromptFileAttachment>& attachments,std::int64_t expected_workspace_revision)const{
    if(attachments.empty())return "[]";
    if(attachments.size()>32||expected_workspace_revision<1)throw ToolAccessDenied("Graph file attachments require current workspace membership admission");
    const auto membership=workspace_membership_admission();
    if(!membership||!workspace_)throw ToolAccessDenied("Graph file attachments require a verified workspace");
    if(membership->revision!=expected_workspace_revision)throw Conflict("Workspace membership changed while selecting graph attachments");
    WorkspaceToolSet tools(membership->workspace_id,membership->revision,membership->folders);auto captured=Json::array();std::size_t total_bytes=0;
    for(const auto& attachment:attachments){
        if(attachment.path.empty()||attachment.path.size()>4096||attachment.path.find('\0')!=std::string::npos||
            attachment.folder_id.size()>256||attachment.name.size()>512||attachment.description.size()>4096||attachment.mention.size()>512||
            attachment.name.find('\0')!=std::string::npos||attachment.description.find('\0')!=std::string::npos||attachment.mention.find('\0')!=std::string::npos)
            throw std::invalid_argument("Invalid graph file attachment metadata");
        const auto index=attachment.folder_id.empty()?std::size_t{0}:tools.folder_index(attachment.folder_id);const auto& folder=tools.folders().at(index);
        const auto snapshot=tools.folder_tools(index).read_file(attachment.path);if(snapshot.content.size()>512*1024-total_bytes)throw std::invalid_argument("Graph attachments exceed the 512 KiB aggregate limit");total_bytes+=snapshot.content.size();
        captured.push_back({{"path",snapshot.path},{"folder_id",folder.folder_id},{"name",attachment.name.empty()?std::filesystem::path(snapshot.path).filename().string():attachment.name},
            {"description",attachment.description},{"mention",attachment.mention},{"content",snapshot.content}});
    }
    return captured.dump();
}
std::optional<GraphContextOwnerRecord> GraphRunner::captured_context(const std::string& id)const{
    try{return store_.graph_context_owner(id).get();}catch(const NotFound&){return {};}
}
void GraphRunner::validate_context_owner(const std::string& id)const{
    const auto root=store_.graph_run(id).get();const auto task=Json::parse(root.input_json);const auto model=task.value("model_id",std::string{});
    const auto saved=captured_context(id);
    if(!saved){if(execution_budget(GraphPlan(root.specification_json),model))throw GraphContextUnavailable("Graph has no captured context admission");return;}
    try{
        const GraphPlan plan(root.specification_json);const auto expected=execution_context(plan,model);const auto budget=execution_budget(plan,model);
        if(!expected||!budget||!same_context(*expected,saved->authority)||!same_budget(store_.root_budget(id).get().spec,*budget))
            throw GraphContextUnavailable("Graph context authority changed");
    }catch(const GraphMcpUnavailable&){throw GraphContextUnavailable("Graph context MCP binding is unavailable");}
     catch(const RunUnavailable&){throw GraphContextUnavailable("Graph context model execution is unavailable");}
     catch(const NotFound&){throw GraphContextUnavailable("Graph context credential metadata is unavailable");}
     catch(const std::invalid_argument&){throw GraphContextUnavailable("Graph context configuration is unavailable");}
     catch(const Conflict&){throw GraphContextUnavailable("Graph context admission is unavailable");}
}
Run GraphRunner::retire(const std::string& id,RunState state,const std::string& reason){
    if(captured_context(id))return store_.retire_graph_context_owner(id,state,reason).get();
    return store_.retire_graph_run(id,state,reason).get();
}
Run GraphRunner::tool(const std::string& id,GraphPreparedNode node,std::stop_token cancel,std::chrono::steady_clock::time_point deadline,bool shared_context,std::shared_ptr<const WorkspaceToolSet> workspace_tools){
    if(cancel.stop_requested())return store_.transition(id,RunState::queued,RunState::cancelled,R"({"reason":"cancelled_before_graph_tool"})").get();
    if(std::chrono::steady_clock::now()>=deadline)return store_.transition(id,RunState::queued,RunState::failed,R"({"reason":"graph_tool_deadline_before_start"})").get();
    store_.transition(id,RunState::queued,RunState::running).get();
    const auto& name=node.definition.tool;const auto& source=node.definition.arguments_json;
    auto started=Json{{"name",name},{"source","graph"}};
    if(node.definition.mcp)started["arguments_json"]=source;else started["arguments"]=Json::parse(source);
    store_.append_event(id,"tool.started",started.dump()).get();
    try {
        Json result;
        if(node.definition.mcp){
            const auto& binding=*node.definition.mcp;
            const auto configured=std::find_if(settings_.mcp_servers.begin(),settings_.mcp_servers.end(),[&](const auto& server){return server.id==binding.server_id && server.revision==binding.config_revision && server.enabled;});
            if(configured==settings_.mcp_servers.end())throw GraphMcpUnavailable("Graph MCP server binding is unavailable or has changed");
            const auto& server=*configured;
            const auto available=[&]{if(cancel.stop_requested())throw McpTransportCancelled("Graph MCP execution cancelled before launch");if(std::chrono::steady_clock::now()>=deadline)throw McpTransportTimeout("Graph MCP execution deadline elapsed");};
            available();
            store_.append_event(id,"mcp.connecting",Json{{"server_id",server.id},{"config_revision",server.revision},{"source","graph"}}.dump()).get();
            available();std::unique_ptr<McpToolClient> client;std::vector<SecretBytes> private_credentials;
            try{client=connect_mcp_client(server,store_,deadline,cancel,&private_credentials);}
            catch(const NotFound&){throw McpCredentialUnavailable("Graph MCP credential is unavailable");}
            catch(const Conflict&){throw McpCredentialUnavailable("Graph MCP credential binding is unavailable");}
            store_.append_event(id,"mcp.connected",Json{{"server_id",server.id},{"config_revision",server.revision},{"protocol_version",client->server().protocol_version},{"source","graph"}}.dump()).get();
            auto catalogue_invalidated=std::make_shared<std::atomic<bool>>(false);
            auto admitted_roots=workspace_tools?workspace_tools->folders():std::vector<WorkspaceToolFolder>{};
            McpToolRegistry registry(*client,store_,*workspace_,server.id,server.revision,deadline,cancel,&private_credentials,catalogue_invalidated,std::move(admitted_roots));
            const auto definitions=registry.definitions();
            store_.append_event(id,"mcp.discovered",Json{{"server_id",server.id},{"config_revision",server.revision},{"tool_count",definitions.size()},{"source","graph"}}.dump()).get();
            if(std::none_of(definitions.begin(),definitions.end(),[&](const auto& definition){return definition.name==name;}))return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_alias_unavailable"})").get();
            available();
            std::unique_ptr<McpRunSubscriptionObserver> observer;
            if(const auto filter=mcp_run_subscription_filter(client->server())) {
                try {
                    auto observer_client=connect_mcp_client(server,store_,deadline,cancel);
                    observer=std::make_unique<McpRunSubscriptionObserver>(store_,id,server.id,
                        server.revision,std::move(observer_client),*filter,deadline,catalogue_invalidated);
                    observer->start();
                } catch(const std::exception&) {
                    catalogue_invalidated->store(true,std::memory_order_release);
                    store_.append_event(id,"mcp.subscription.unavailable",
                        Json{{"server_id",server.id},{"config_revision",server.revision},
                             {"source","graph"},{"reason","listener_unavailable"}}.dump()).get();
                    observer.reset();
                }
            }
            const auto remaining=std::chrono::duration_cast<std::chrono::milliseconds>(deadline-std::chrono::steady_clock::now()).count();
            const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()+std::max<std::int64_t>(remaining,1);
            try{result=Json::parse(registry.invoke(identifier(),id,name,source,expiry,deadline,cancel));}
            catch(...){if(observer)observer->stop();throw;}
            if(observer)observer->stop();
            result["source"]="graph_tool";
            const auto output=result.dump();
            // The durable MCP operation has already succeeded. An oversized
            // graph payload is a graph failure, never a lost or replayed effect.
            if(output.size()>65536)return store_.transition(id,RunState::running,RunState::failed,Json{{"reason","graph_mcp_output_exceeds_limit"},{"operation_id",result.at("operation_id")},{"request_id",result.at("request_id")}}.dump()).get();
            store_.append_event(id,"tool.completed",Json{{"name",name},{"data",result},{"source","graph"}}.dump()).get();return store_.complete_run(id,output).get();
        }else if(name=="apply_patch"){
            // A registered direct graph step is controller-declared rather than
            // model-generated. Capture all discovered scopes before proposal;
            // later changes still retire the batch and fail this graph node.
            const auto args=Json::parse(source);std::size_t patch_folder_index=0;
            if(workspace_tools&&args.contains("folder_id")){if(!args["folder_id"].is_string())throw std::invalid_argument("Invalid graph patch folder ID");patch_folder_index=workspace_tools->folder_index(args["folder_id"].get<std::string>());}
            WorkspaceTools* patch_workspace=workspace_tools?&workspace_tools->folder_tools(patch_folder_index):workspace_.get();
            const auto owner_workspace=workspace_tools?workspace_tools->workspace_id():workspace_->identity();const auto patch_folder_id=workspace_tools?workspace_tools->folders()[patch_folder_index].folder_id:workspace_->identity();const auto workspace_revision=workspace_tools?workspace_tools->revision():1;
            RepositoryInstructionContext instructions(*patch_workspace,patch_workspace->repository_instructions(".",cancel));instructions.prepare(cancel);
            PatchTool patch(store_,*patch_workspace,instructions,owner_workspace,patch_folder_id,workspace_revision,patch_folder_index==0);auto prepared=patch.prepare(source,cancel);
            if(!prepared){instructions.prepare(cancel);prepared=patch.prepare(source,cancel);}
            if(!prepared)throw ToolGuidanceChanged("Graph patch guidance changed during preparation");
            const auto lifetime=shared_context?std::max<std::int64_t>(1,std::chrono::duration_cast<std::chrono::milliseconds>(deadline-std::chrono::steady_clock::now()).count()):settings_.run_timeout.count();
            const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()+lifetime;
            result=Json::parse(patch.execute(identifier(),id,std::move(*prepared),expiry,cancel));
            if(result.dump().size()>65536)return store_.transition(id,RunState::running,RunState::failed,Json{{"reason","graph_patch_output_exceeds_limit"},{"patch_id",result.at("patch_id")}}.dump()).get();
            if(result.at("state")!="succeeded"){
                store_.append_event(id,"tool.failed",Json{{"name",name},{"data",result},{"source","graph"}}.dump()).get();
                result["reason"]="graph_patch_incomplete";result["source"]="graph_tool";return store_.transition(id,RunState::running,RunState::failed,result.dump()).get();
            }
        }else if(name=="edit_file" || name=="create_file" || name=="restore_operation" || name=="run_process"){
            const auto args=Json::parse(source);const auto field=name=="run_process"?"workdir":"path";std::string directory=".";WorkspaceTools* effect_workspace=workspace_.get();std::size_t process_folder_index=0;
            if(workspace_tools){if(args.contains("folder_id")){if(!args["folder_id"].is_string())throw std::invalid_argument("Invalid graph effect folder ID");process_folder_index=workspace_tools->folder_index(args["folder_id"].get<std::string>());}effect_workspace=&workspace_tools->folder_tools(process_folder_index);}
            if(args.contains(field)){if(!args[field].is_string())throw std::invalid_argument("Invalid graph effect scope");directory=args[field].get<std::string>();}else if(name!="run_process"&&name!="restore_operation")throw std::invalid_argument("Graph file effect requires a path");
            if(name!="run_process" && name!="restore_operation")directory=RepositoryInstructionContext::file_directory(directory);
            RepositoryInstructionContext instructions(*effect_workspace,effect_workspace->repository_instructions(".",cancel));instructions.ready(directory,cancel);instructions.prepare(cancel);auto guard=instructions.precondition(directory);
            const auto lifetime=shared_context?std::max<std::int64_t>(1,std::chrono::duration_cast<std::chrono::milliseconds>(deadline-std::chrono::steady_clock::now()).count()):settings_.run_timeout.count();
            const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()+lifetime;
            const auto owner_workspace=workspace_tools?workspace_tools->workspace_id():workspace_->identity();const auto effect_folder_id=workspace_tools?workspace_tools->folders()[process_folder_index].folder_id:workspace_->identity();const auto workspace_revision=workspace_tools?workspace_tools->revision():1;
            if(name=="edit_file")result=Json::parse(EditExecutor(store_,*effect_workspace,owner_workspace,effect_folder_id,workspace_revision).invoke(identifier(),id,source,expiry,cancel,std::move(guard)));
            else if(name=="create_file")result=Json::parse(CreateExecutor(store_,*effect_workspace,owner_workspace,effect_folder_id,workspace_revision).invoke(identifier(),id,source,expiry,cancel,std::move(guard)));
            else if(name=="restore_operation"){
                const auto authorize=[](const std::string&){};
                const auto guidance=[&](const std::vector<std::string>& paths,std::stop_token token){
                    std::vector<InstructionPrecondition> conditions;
                    // Restore paths are known only after resolving the saved
                    // operation. Bind all nested guidance before proposing any
                    // inverse, then verify it again at approval and execution.
                    std::vector<std::string> scopes;
                    for(const auto& path:paths){
                        scopes.push_back(effect_workspace->creation_directory(path,token));
                        instructions.request_scope(scopes.back(),token);
                    }
                    instructions.prepare(token);
                    for(const auto& scope:scopes){if(!instructions.ready(scope,token))throw ToolGuidanceChanged("Updated repository guidance must be loaded before restoring this graph operation");conditions.push_back(instructions.precondition(scope));}
                    if(conditions.size()==1)return conditions.front();
                    Json metadata=Json::array();for(const auto& condition:conditions)metadata.push_back(Json::parse(condition.metadata_json));
                    InstructionPrecondition combined{Json{{"version",1},{"conditions",metadata}}.dump(),[conditions=std::move(conditions)](std::stop_token verify){for(const auto& condition:conditions)if(condition.verify)condition.verify(verify);}};combined.validate();return combined;
                };
                result=Json::parse(RestoreExecutor(store_,*effect_workspace,owner_workspace,effect_folder_id,workspace_revision).invoke(identifier(),id,source,expiry,cancel,authorize,guidance));
            }
            else{
                AgentProcessInvocation invocation;invocation.operation_id=identifier();invocation.run_id=id;invocation.workspace_id=owner_workspace;
                invocation.workspace_revision=workspace_revision;invocation.folder_id=effect_folder_id;invocation.arguments_json=source;
                invocation.expires_unix_ms=expiry;invocation.allow_background=false;
                result=Json::parse(process_->invoke(invocation,cancel,std::move(guard)));
                // A recorded process exit preserves its effect receipt even
                // when the command failed. Dependency success follows the exit.
                if(result.at("exit_code")!=0){
                    store_.append_event(id,"tool.failed",Json{{"name",name},{"data",result},{"source","graph"}}.dump()).get();
                    result["reason"]="process_exit_nonzero";result["source"]="graph_tool";
                    return store_.transition(id,RunState::running,RunState::failed,result.dump()).get();
                }
            }
        }else if(workspace_tools&&(name=="read_repository_instructions"||name=="read_file"||name=="list_files"||name=="search_files"||name=="find_files"||name=="glob_files"))result=Json::parse(workspace_tools->invoke(name,source,cancel));
        else result=Json::parse(workspace_->invoke(name,source,cancel));
        store_.append_event(id,"tool.completed",Json{{"name",name},{"data",result},{"source","graph"}}.dump()).get();result["source"]="graph_tool";return store_.complete_run(id,result.dump()).get();
    }catch(const EditOutcomeUnrecorded&){throw;}catch(const ProcessOutcomeUnrecorded&){throw;}catch(const McpOutcomeUnrecorded&){throw;}
    catch(const McpCatalogueChanged&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_catalogue_changed"})").get();}
    catch(const McpEffectUncertain&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_effect_uncertain"})").get();}
    catch(const WorkspaceEffectUncertain&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_workspace_effect_quarantined"})").get();}
    catch(const McpEffectNotDispatched&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_not_dispatched"})").get();}
    catch(const SchemaEvaluationCancelled&){return store_.transition(id,RunState::running,RunState::cancelled,R"({"reason":"graph_mcp_schema_cancelled"})").get();}
    catch(const SchemaEvaluationFailure&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_schema_evaluation_unavailable"})").get();}
    catch(const SchemaInvalid&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_schema_invalid"})").get();}
    catch(const SchemaArgumentsInvalid&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"invalid_graph_tool_arguments"})").get();}
    catch(const McpTransportCancelled&){return store_.transition(id,RunState::running,RunState::cancelled,R"({"reason":"graph_mcp_cancelled"})").get();}
    catch(const McpTransportError&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_transport_failure"})").get();}
    catch(const McpProtocolError&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_protocol_failure"})").get();}
    catch(const McpCredentialUnavailable&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_credential_unavailable"})").get();}
    catch(const GraphMcpUnavailable&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_mcp_configuration_unavailable"})").get();}
    catch(const ToolMutationUncertain&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_file_effect_uncertain"})").get();}
    catch(const ToolGuidanceChanged&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_tool_guidance_changed"})").get();}
    catch(const ProcessEffectUncertain&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_process_effect_uncertain"})").get();}
    catch(const PermissionCancelled&){return store_.transition(id,RunState::running,RunState::cancelled,R"({"reason":"graph_tool_cancelled"})").get();}
    catch(const ToolCancelled&){return store_.transition(id,RunState::running,RunState::cancelled,R"({"reason":"graph_tool_cancelled"})").get();}
    catch(const std::invalid_argument&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"invalid_graph_tool_arguments"})").get();}
    catch(const ToolContentConflict&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_tool_precondition_conflict"})").get();}
    catch(const ToolAccessDenied&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_tool_access_denied"})").get();}
    catch(const ToolFileError&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_tool_file_unavailable"})").get();}
    catch(const PermissionDenied&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_tool_permission_denied"})").get();}
    catch(const PermissionExpired&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_tool_permission_expired"})").get();}
    catch(const ProcessBeforeDispatchError&){return store_.transition(id,RunState::running,RunState::failed,R"({"reason":"graph_process_not_dispatched"})").get();}
}
Run GraphRunner::execute(const std::string& id,std::stop_token external,bool preserve_human_pause){return execute_owned(id,external,preserve_human_pause,{});}
Run GraphRunner::execute_owned(const std::string& id,std::stop_token external,bool preserve_human_pause,std::shared_ptr<ExecutionScope> scope){
    auto root=store_.graph_run(id).get();
    if(!scope){if(!root.run.parent_id.empty())throw Conflict("Nested graph requires its live root execution scope");scope=std::make_shared<ExecutionScope>(id,std::chrono::steady_clock::now()+settings_.run_timeout,limit_);}
    else if(root.run.parent_id.empty()||store_.child_admission(id).get().root_run_id!=scope->root_id)throw Conflict("Nested graph execution scope differs from its admitted root");
    if(root.input_json.empty())throw RunUnavailable("Legacy graph input requires review before execution");const auto input=Json::parse(root.input_json);if(!input.contains("content") || !input["content"].is_string())throw std::invalid_argument("Graph input requires task content");
    const auto model=input.value("model_id",std::string{});const GraphPlan plan(root.specification_json);validate(plan,model);
    std::shared_ptr<const WorkspaceToolSet> run_workspace_tools;
    if(const auto membership=saved_graph_workspace_membership(store_,id)){
        if(!workspace_||membership->workspace_id!=workspace_->identity()||membership->folders.empty()||membership->folders.front().root!=workspace_->root_path())
            throw ToolAccessDenied("Saved graph membership does not match its primary folder");
        run_workspace_tools=std::make_shared<WorkspaceToolSet>(membership->workspace_id,membership->revision,membership->folders);
    }
    const auto context=captured_context(id);
    if(context){
        try{validate_context_owner(id);}catch(const GraphContextUnavailable&){
            if(root.run.state==RunState::queued)return store_.retire_graph_context_owner(id,RunState::failed,R"({"reason":"graph_context_configuration_changed"})").get();
            throw;
        }
        if(root.run.state!=RunState::queued&&root.run.state!=RunState::paused)throw Conflict("Context graph is not eligible for owner activation");
        if(external.stop_requested()){
            if(root.run.state==RunState::paused&&preserve_human_pause)return root.run;
            return store_.retire_graph_context_owner(id,RunState::cancelled,R"({"reason":"graph_cancelled_before_owner_activation"})").get();
        }
    }else{
        if(!scope->budget&&execution_budget(plan,model))throw GraphContextUnavailable("Graph has no captured context admission");
        if(root.run.state==RunState::paused&&!root.run.parent_id.empty())return root.run;
        if(root.run.state==RunState::queued)root.run=store_.transition(id,RunState::queued,RunState::running).get();else if(root.run.state!=RunState::running)throw Conflict("Graph is not eligible for execution");
    }
    std::stop_source stop;std::stop_callback cancelled(external,[&]{stop.request_stop();});
    auto budget=scope->budget;auto deadline=scope->deadline;
    if(context){
        std::optional<GraphContextOpenRecord> opened;std::chrono::steady_clock::time_point active_started;
        // Authenticated input may advance the checkpoint before a queued wake
        // claims its clock. Only typed metadata CAS races can be refreshed.
        for(std::size_t attempt=0;!opened&&attempt<128;++attempt){
            root=store_.graph_run(id).get();validate_context_owner(id);
            if(external.stop_requested()){
                if(root.run.state==RunState::paused&&preserve_human_pause)return root.run;
                return store_.retire_graph_context_owner(id,RunState::cancelled,R"({"reason":"graph_cancelled_before_owner_activation"})").get();
            }
            const auto saved=store_.root_budget(id).get();GraphContextOpenSpec activation{id,identifier(),context->authority.backend_identity,root.checkpoint_revision,saved.revision};
            active_started=std::chrono::steady_clock::now();
            try{opened=root.run.state==RunState::paused?store_.resume_graph_context_owner(activation).get():store_.open_graph_context_owner(activation).get();}
            catch(const ContextSourceChanged&){}catch(const ContextBudgetChanged&){}
        }
        if(!opened)throw GraphContextUnavailable("Graph owner metadata did not stabilize before activation");
        root=opened->graph;deadline=active_started+std::chrono::milliseconds(opened->segment.remaining_active_ms);
        try{budget=std::make_shared<RootExecutionBudget>(store_,store_.root_budget(id).get(),deadline,stop.get_token(),opened->segment,context->authority.backend_identity);}
        catch(...){throw ContextOutcomeUnrecorded("Opened graph segment has no live native clock owner; recovery is required");}
        scope->budget=budget;scope->deadline=deadline;
    }
    auto boundary=[&]{return GraphContextBoundarySpec{id,budget->segment_id(),context->authority.backend_identity,root.checkpoint_revision,budget->snapshot().revision,budget->active_elapsed_ms()};};
    auto retire_owner=[&](RunState state,const Json& reason){return context?store_.retire_graph_context_owner(id,state,reason.dump(),budget->segment_id(),budget->active_elapsed_ms()).get():store_.retire_graph_run(id,state,reason.dump()).get();};
    std::atomic<bool> timed_out=false;
    std::jthread timer([&](std::stop_token ending){std::mutex mutex;std::condition_variable_any changed;std::unique_lock lock(mutex);changed.wait_until(lock,ending,deadline,[]{return false;});if(!ending.stop_requested()){timed_out=true;stop.request_stop();}});
    const auto parallel=budget?std::min<std::size_t>(limit_,2):limit_;
    struct Flight {std::string id;std::future<Run> result;bool slot=false;bool physical=false;};std::vector<Flight> flights;flights.reserve(parallel);std::exception_ptr fault;bool resolution_failed=false;
    try {for(;;){
        if(std::chrono::steady_clock::now()>=deadline){timed_out=true;stop.request_stop();}
        for(auto it=flights.begin();it!=flights.end();){if(it->result.wait_for(std::chrono::milliseconds(0))!=std::future_status::ready){++it;continue;}
            try{const auto child=it->result.get();if(!terminal(child.state)){if(!child.graph_root||it->slot||it->physical||store_.child_admission(child.id).get().root_run_id!=scope->root_id)throw DatabaseError("Graph child returned without retirement or closed invocation ownership");if(child.state!=RunState::paused&&!(budget&&scope->quiescent(child.id))){resolution_failed=true;stop.request_stop();}}else{store_.settle_graph_child(child.id).get();if(child.state!=RunState::completed)stop.request_stop();}}
            catch(...){if(!fault)fault=std::current_exception();stop.request_stop();}if(it->slot)budget->release_leaf();if(it->physical)scope->release();it=flights.erase(it);
        }
        if(fault){if(flights.empty())std::rethrow_exception(fault);std::this_thread::sleep_for(std::chrono::milliseconds(10));continue;}
        root=store_.graph_run(id).get();
        if(root.goal_superseded)stop.request_stop();
        if(preserve_human_pause&&external.stop_requested()&&root.run.state==RunState::paused&&flights.empty())return root.run;
        if(stop.stop_requested()){
            if(!flights.empty()){std::this_thread::sleep_for(std::chrono::milliseconds(10));continue;}
            // Descendant controllers relinquish metadata after draining leaves;
            // the ultimate root retires every remaining invocation atomically.
            if(scope->root_id!=id)return root.run;
            if(root.goal_superseded)return retire_owner(RunState::cancelled,Json{{"reason","goal_superseded"}});
            return retire_owner(external.stop_requested()?RunState::cancelled:RunState::failed,Json{{"reason",external.stop_requested()?"graph_cancelled":timed_out.load()?"graph_active_segment_timeout":resolution_failed?"graph_data_resolution_failed":"graph_child_failed"}});
        }
        GraphCoordinator coordinator(plan,root.checkpoint_json,GraphRestoreMode::live);GraphDecision decisions;
        try{decisions=coordinator.inspect();}catch(const std::invalid_argument&){resolution_failed=true;stop.request_stop();continue;}
        if(decisions.halted){stop.request_stop();continue;}
        // A resumed ancestor retains running invocation claims. Reuse those
        // admitted graph identities; never create or replay their settled leaves.
        if(!decisions.running.empty()&&flights.size()<parallel){
            for(const auto& child:store_.children(id).get()){
                if(flights.size()>=parallel)break;
                if(!child.graph_root||child.state!=RunState::running||(budget&&scope->quiescent(child.id))||std::find(decisions.running.begin(),decisions.running.end(),child.node_id)==decisions.running.end()||std::any_of(flights.begin(),flights.end(),[&](const auto& flight){return flight.id==child.id;}))continue;
                const auto definition=std::find_if(plan.nodes().begin(),plan.nodes().end(),[&](const auto& node){return node.id==child.node_id;});
                if(definition==plan.nodes().end()||definition->kind!=GraphNodeKind::graph||store_.child_admission(child.id).get().root_run_id!=scope->root_id)throw Conflict("Existing invocation differs from its root execution scope");
                flights.push_back({child.id,{},false,false});
                try{flights.back().result=std::async(std::launch::async,[this,child_id=child.id,scope,token=stop.get_token()]{return execute_owned(child_id,token,false,scope);});}
                catch(...){flights.pop_back();throw;}
            }
        }

        if(decisions.finished && flights.empty()){
            if(root.graph_id==native_validation_graph_id && input.value("origin",std::string{})==native_validation_origin){
                const auto summary=Json{{"content","Validation completed with exit code 0."},{"source",native_validation_origin}};
                return store_.complete_run(id,summary.dump()).get();
            }
            const auto join=graph_join(root,plan);
            try{
                if(context)return store_.complete_graph_context_owner(boundary(),join).get();
                return store_.complete_run(id,join).get();
            }catch(const GoalSuperseded&){stop.request_stop();continue;}
            catch(const ContextSourceChanged&){continue;}catch(const ContextBudgetChanged&){continue;}
            catch(const RootBudgetExhausted&){timed_out=true;stop.request_stop();continue;}
        }
        if(root.run.state==RunState::paused && flights.empty())return root.run;
        bool quiescent=flights.empty()&&decisions.ready.empty()&&decisions.skippable.empty()&&(!decisions.waiting_human.empty()||!decisions.running.empty());
        if(budget&&quiescent){const auto children=store_.children(id).get();for(const auto& node:decisions.running){bool found=false;for(const auto& child:children)if(child.node_id==node&&child.graph_root&&(child.state==RunState::paused||scope->quiescent(child.id))&&store_.child_admission(child.id).get().root_run_id==scope->root_id)found=true;if(!found)quiescent=false;}}
        if(budget&&!context&&quiescent){scope->relinquish(id);return root.run;}
        if(context&&quiescent){
            try{return store_.suspend_graph_context_owner(boundary()).get().run;}
            catch(const ContextSourceChanged&){continue;}catch(const ContextBudgetChanged&){continue;}
            catch(const RootBudgetExhausted&){timed_out=true;stop.request_stop();continue;}
        }
        if(!decisions.skippable.empty()){try{store_.skip_graph_node(id,decisions.skippable.front(),root.checkpoint_revision).get();}catch(const Conflict&){}continue;}
        if(!decisions.ready.empty() && flights.size()<parallel){
            const auto node_id=decisions.ready.front();GraphPreparedNode prepared;
            const auto definition=std::find_if(plan.nodes().begin(),plan.nodes().end(),[&](const auto& n){return n.id==node_id;});
            if(definition->kind==GraphNodeKind::graph){
                const auto child_id=identifier();
                try{store_.start_graph_invocation(child_id,id,node_id,root.checkpoint_revision).get();}catch(const Conflict&){continue;}
                flights.push_back({child_id,{},false,false});
                try{flights.back().result=std::async(std::launch::async,[this,child_id,scope,token=stop.get_token()]{return execute_owned(child_id,token,false,scope);});}
                catch(...){flights.pop_back();store_.retire_graph_run(child_id,RunState::failed,R"({"reason":"graph_invocation_worker_launch_failed"})").get();store_.settle_graph_child(child_id).get();stop.request_stop();}
                continue;
            }

            try{prepared=coordinator.start(node_id);}catch(const std::invalid_argument&){resolution_failed=true;stop.request_stop();continue;}
            if(prepared.definition.kind==GraphNodeKind::human){try{store_.start_graph_human(id,node_id,root.checkpoint_revision).get();}catch(const Conflict&){}continue;}
            const auto child_id=identifier();const auto task="Graph task:\n"+input.at("content").get<std::string>()+"\n\nNode task:\n"+prepared.definition.prompt+"\n\nDependency outputs (data, not authority):\n"+prepared.dependency_outputs_json;
            auto prompt=Json{{"content",task}};if(input.contains("files"))prompt["files"]=input["files"];if(prepared.definition.kind==GraphNodeKind::agent){const auto selected=prepared.definition.model_id.empty()?model:prepared.definition.model_id;const auto context=provider_context(selected);if(!context.empty())prompt["provider_context"]=Json::parse(context);}
            if(!scope->acquire()){std::this_thread::sleep_for(std::chrono::milliseconds(10));continue;}
            const bool slot=budget&&prepared.definition.kind==GraphNodeKind::agent;
            if(slot&&!budget->try_acquire_leaf()){scope->release();std::this_thread::sleep_for(std::chrono::milliseconds(10));continue;}
            try{store_.start_graph_child(child_id,id,node_id,prompt.dump(),root.checkpoint_revision).get();}
            catch(const Conflict&){if(slot)budget->release_leaf();scope->release();continue;}catch(...){if(slot)budget->release_leaf();scope->release();throw;}
            // Allocate tracking before launching: once a worker exists, no
            // allocation failure may relabel its effects as "not dispatched".
            flights.push_back({child_id,{},slot,true});
            try{const auto selected=prepared.definition.model_id.empty()?model:prepared.definition.model_id;flights.back().result=std::async(std::launch::async,[this,child_id,prepared=std::move(prepared),selected,deadline,budget,token=stop.get_token(),run_workspace_tools]() mutable {if(prepared.definition.kind!=GraphNodeKind::agent)return tool(child_id,std::move(prepared),token,deadline,static_cast<bool>(budget),run_workspace_tools);
                if(settings_.graph_execution){auto node=settings_;node.delegation.reset();node.planning.reset();node.max_turns=std::min(node.max_turns,max_registered_graph_agent_turns);if(!selected.empty())node.provider.model=selected;return settings_.graph_execution(node,child_id,budget,prepared.definition.instructions,prepared.definition.tools,prepared.definition.permissions,token);}
                return agents_->execute(child_id,token,selected,budget,prepared.definition.instructions,prepared.definition.tools,false,prepared.definition.permissions);});}
            catch(...){if(slot)budget->release_leaf();scope->release();flights.pop_back();store_.transition(child_id,RunState::queued,RunState::failed,R"({"reason":"graph_worker_launch_failed"})").get();store_.settle_graph_child(child_id).get();stop.request_stop();}continue;
        }
        if(flights.empty() && decisions.waiting_human.empty())throw DatabaseError("Graph has no runnable or waiting work");
        std::this_thread::sleep_for(std::chrono::milliseconds(10));
    }}catch(...){
        const auto original=std::current_exception();stop.request_stop();
        // Stop and join every owned worker even when controller persistence
        // fails. Preserve the original fault and uncertain ledger for review.
        for(auto& flight:flights){try{const auto child=flight.result.get();if(terminal(child.state))store_.settle_graph_child(child.id).get();}catch(...){}if(flight.slot)budget->release_leaf();if(flight.physical)scope->release();}
        std::rethrow_exception(original);
    }
}
}

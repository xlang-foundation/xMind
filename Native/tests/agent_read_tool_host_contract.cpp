// Actual workspace reads, controller approvals and xlang3-backed SQLite.
// No model/provider, fake filesystem adapter or worker-placement claim.
#include "agentflow/agent_read_tool_host.hpp"
#include "agentflow/agent_guidance_tool_host.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/agent_permission_grants.hpp"
#include "agentflow/permission_waiter.hpp"
#include "agentflow/repository_instruction_context.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <future>
#include <iostream>
#include <random>
#include <thread>
#include <atomic>
using namespace agentflow;using namespace std::chrono_literals;using Json=nlohmann::json;
namespace {
void need(bool value,const char* reason){if(!value)throw std::runtime_error(reason);}
template<class Error,class Action>void rejects(Action action){try{action();}catch(const Error&){return;}throw std::runtime_error("Expected workspace read rejection");}
struct Directory {
    std::filesystem::path parent=std::filesystem::canonical(std::filesystem::temp_directory_path()),path=parent/("xmind-read-host-"+std::to_string(std::random_device{}()));
    Directory(){need(std::filesystem::create_directory(path),"Fixture needs a fresh owned directory");}
    ~Directory(){std::error_code error;const auto resolved=std::filesystem::weakly_canonical(path,error);if(!error&&resolved.parent_path()==parent&&resolved.filename().string().starts_with("xmind-read-host-"))std::filesystem::remove_all(path,error);}
};
void write(const std::filesystem::path& path,const std::string& text){std::ofstream file(path,std::ios::binary);file<<text;file.close();need(bool(file),"Fixture write failed");}
struct Task {
    std::stop_source stop;std::future<AgentReadToolResult> result;
    Task(AgentReadToolHost& host,AgentWorkspaceInvocation call):result(std::async(std::launch::async,[this,&host,call=std::move(call)]{return host.invoke(call,stop.get_token());})){}
    ~Task(){stop.request_stop();if(result.valid())result.wait();}
};
Operation pending(PersistenceService& store,Task* task=nullptr,const char* stage="read"){const auto until=std::chrono::steady_clock::now()+5s;while(std::chrono::steady_clock::now()<until){for(const auto& op:store.operations("run").get())if(op.state==OperationState::awaiting_approval)return op;if(task&&task->result.wait_for(0s)==std::future_status::ready){const auto value=task->result.get();throw std::runtime_error(std::string(stage)+" completed before approval: "+value.output_json);}std::this_thread::sleep_for(5ms);}throw std::runtime_error(std::string(stage)+" approval not observed");}
void language_owner_contract(const std::filesystem::path& primary,const std::filesystem::path& secondary,const char* modules,const char* pure){
    WorkspaceTools workspace(primary.string()),attached(secondary.string());const auto primary_id=workspace.identity(),attached_id=attached.identity();
    WorkspaceToolSet members(primary_id,9,{{primary_id,workspace.root_path()},{attached_id,attached.root_path()}});
    RepositoryInstructionContext root(workspace,workspace.repository_instructions(".")),other(attached,attached.repository_instructions("."));root.prepare();other.prepare();
    const auto database=(primary.parent_path()/"language.sqlite").string();std::string approved,withheld;std::atomic_size_t dispatched{0};
    {
        PersistenceService store(database,{modules,pure});store.create_session("session","Language owner authority fixture").get();store.start_prompt_run("run","session",R"({"content":"owned language queries"})").get();store.transition("run",RunState::queued,RunState::running).get();
        AgentReadToolOwnerContext owner;owner.run_id="run";owner.primary_workspace=&workspace;owner.workspace_members=&members;owner.repository_context=[&](std::size_t index){return index==0?&root:&other;};owner.offered_tool=is_agent_read_tool;owner.deadline=std::chrono::steady_clock::now()+30s;
        const auto call=[&](const std::string& id,const std::string& folder,const std::string& path){AgentWorkspaceInvocation c;c.run_id="run";c.attempt_id="language-attempt";c.call_id=id;c.workspace_id=primary_id;c.workspace_revision=9;c.folder_id=folder;c.tool_name="language_server";c.arguments_json=Json{{"server_id","registered-owner-fixture"},{"method","hover"},{"path",path},{"folder_id",folder}}.dump();return c;};
        auto unavailable=make_agent_read_tool_host(store,store,owner);rejects<ToolAccessDenied>([&]{unavailable->invoke(call("unavailable",primary_id,"module.rs"));});
        // An explicit recording capability tests owner admission, not LSP
        // semantics. The separate Rust Analyzer contract runs the real server.
        owner.language_server_query=[&](const AgentWorkspaceInvocation& c,std::stop_token stop){need(!stop.stop_requested(),"Cancelled query reached trusted dispatch");need(c.folder_id==Json::parse(c.arguments_json).at("folder_id").get<std::string>(),"Trusted query lost the bound folder");++dispatched;return R"({"recording_owner_dispatch":true})";};
        auto direct=make_agent_read_tool_host(store,store,owner);auto c=call("ordinary",primary_id,"module.rs");need(direct->invoke(c).success&&dispatched==1,"Ordinary language query must reach its owned capability");rejects<ToolAccessDenied>([&]{direct->invoke(c);});
        c=call("foreign-folder",primary_id,"module.rs");c.folder_id=attached_id;rejects<ToolAccessDenied>([&]{direct->invoke(c);});c=call("foreign-revision",primary_id,"module.rs");c.workspace_revision=10;rejects<ToolAccessDenied>([&]{direct->invoke(c);});need(dispatched==1,"Unowned language query reached dispatch");
        auto hidden_owner=owner;hidden_owner.offered_tool=[](const std::string&){return false;};auto hidden=make_agent_read_tool_host(store,store,hidden_owner);rejects<ToolAccessDenied>([&]{hidden->invoke(call("hidden",primary_id,"module.rs"));});
        owner.inherited_permission_layers={{{"language_server","blocked.rs","deny"}}};owner.permission_rules={{"language_server","**","ask"},{"language_server","blocked.rs","allow"}};
        need(agent_permission_effect(owner.permission_rules,"language_server","src/module.rs")==AgentPermissionEffect::ask,"Nested language fixture must require actual approval");
        auto asked=make_agent_read_tool_host(store,store,owner);rejects<AgentPermissionDenied>([&]{asked->invoke(call("denied",primary_id,"blocked.rs"));});need(store.operations("run").get().empty()&&dispatched==1,"Inherited denial must precede query approval and dispatch");
        {Task task(*asked,call("approve-attached",attached_id,"module.rs"));const auto op=pending(store,&task,"attached language query");approved=op.id;need(op.spec.workspace==attached_id&&op.spec.tool=="language_server","Language approval must bind actual folder and tool");AgentPermissionGrantStore grants(store);const auto request=grants.request(op.id);need(request&&request->workspace_id==attached_id&&request->policy_binding==agent_permission_policy_binding(owner.inherited_permission_layers,owner.permission_rules),"Language grant lost layered policy or folder identity");grants.reply("session",op.id,OperationDecision::allow,true);need(task.result.get().success&&dispatched==2,"Approved attached query did not dispatch exactly once");}
        need(asked->invoke(call("reuse-attached",attached_id,"module.rs")).success&&dispatched==3,"Exact saved language grant must be reusable");
        {Task task(*asked,call("primary-needs-own-grant",primary_id,"module.rs"));const auto op=pending(store,&task,"primary language query");need(op.spec.workspace==primary_id,"Attached query grant crossed into primary folder");store.decide_operation(op.id,OperationDecision::deny,"fixture-controller").get();rejects<PermissionDenied>([&]{task.result.get();});need(dispatched==3,"Denied language query reached dispatch");}
        std::filesystem::create_directory(secondary/"src");write(secondary/"src"/"AGENTS.md","Nested language guidance must reach the next request.\n");
        const auto stale=direct->invoke(call("nested-undelivered",attached_id,"src/module.rs"));need(!stale.success&&Json::parse(stale.output_json)["error"]["code"]=="repository_instructions_required"&&dispatched==3,"Undelivered attached guidance must withhold language queries");need(other.prepare().find("Nested language guidance")!=std::string::npos,"Requested language scope guidance was not prepared");need(direct->invoke(call("nested-delivered",attached_id,"src/module.rs")).success&&dispatched==4,"Delivered attached guidance must permit the query");
        {Task task(*asked,call("guidance-changes-during-approval",attached_id,"src/module.rs"));const auto op=pending(store,&task,"changing language guidance");withheld=op.id;write(secondary/"src"/"AGENTS.md","Changed language guidance during approval.\n");store.decide_operation(op.id,OperationDecision::allow,"fixture-controller").get();const auto result=task.result.get();need(!result.success&&Json::parse(result.output_json)["error"]["code"]=="repository_instructions_required"&&dispatched==4,"Guidance changed during approval must prevent query dispatch");need(store.operation(op.id).get().state==OperationState::failed,"Withheld language approval must retire its receipt");}
        std::stop_source stop;stop.request_stop();rejects<ToolCancelled>([&]{direct->invoke(call("cancelled",primary_id,"module.rs"),stop.get_token());});auto expired_owner=owner;expired_owner.deadline=std::chrono::steady_clock::now()-1s;auto expired=make_agent_read_tool_host(store,store,expired_owner);rejects<ToolCancelled>([&]{expired->invoke(call("expired",primary_id,"module.rs"));});
        need(dispatched==4&&store.operations("run").get().size()==4,"Rejected language calls changed dispatch or receipt count");store.transition("run",RunState::running,RunState::completed).get();rejects<ToolAccessDenied>([&]{direct->invoke(call("retired",primary_id,"module.rs"));});
    }
    {PersistenceService reopened(database,{modules,pure});need(reopened.operation(approved).get().state==OperationState::succeeded&&reopened.operation(withheld).get().state==OperationState::failed&&reopened.operations("run").get().size()==4,"Language approval receipts must survive xlang3 SQLite reopen without dispatch replay");const auto grants=AgentPermissionGrantStore(reopened).list("session");need(grants.grants.size()==1&&grants.grants.front().workspace_id==attached_id,"Only actual attached language grant may persist");}
}
void dispatch_authority_contract(const std::filesystem::path& parent,const char* modules,const char* pure){
    WorkspaceTools workspace(parent.string());
    RepositoryInstructionContext guidance(workspace,workspace.repository_instructions("."));guidance.prepare();
    PersistenceService store((parent/"dispatch.sqlite").string(),{modules,pure});
    store.create_session("dispatch-session","Dispatch authority").get();store.start_prompt_run("run","dispatch-session",R"({"content":"dispatch authority"})").get();store.transition("run",RunState::queued,RunState::running).get();
    std::atomic_bool admitted{true};std::size_t checks=0,dispatched=0;std::stop_source stopped;
    AgentReadToolOwnerContext owner;owner.run_id="run";owner.primary_workspace=&workspace;owner.repository_context=[&](std::size_t){return &guidance;};owner.offered_tool=is_agent_read_tool;owner.deadline=std::chrono::steady_clock::now()+30s;
    owner.language_server_query=[&](const AgentWorkspaceInvocation&,std::stop_token){++dispatched;return R"({"recording_owner_dispatch":true})";};
    owner.authorize_dispatch=[&](const AgentWorkspaceInvocation& call){++checks;need(call.run_id=="run"&&call.workspace_id==workspace.identity()&&call.tool_name=="language_server","Dispatch authority lost the owned envelope");if(!admitted.load())throw ToolAccessDenied("Fixture lease revoked");if(call.call_id=="cancel-in-check")stopped.request_stop();};
    const auto call=[&](const std::string& id){AgentWorkspaceInvocation c;c.run_id="run";c.attempt_id="dispatch-attempt";c.call_id=id;c.workspace_id=workspace.identity();c.workspace_revision=1;c.folder_id=c.workspace_id;c.tool_name="language_server";c.arguments_json=R"({"server_id":"fixture","method":"hover","path":"same.txt"})";return c;};
    auto direct=make_agent_read_tool_host(store,store,owner);
    need(direct->invoke(call("allowed")).success&&checks==1&&dispatched==1,"Admitted dispatch must check authority exactly once");
    admitted=false;rejects<ToolAccessDenied>([&]{direct->invoke(call("revoked-direct"));});need(checks==2&&dispatched==1,"Revoked authority must precede unasked dispatch");
    admitted=true;owner.permission_rules={{"language_server","**","ask"}};auto asked=make_agent_read_tool_host(store,store,owner);
    {Task task(*asked,call("revoked-during-approval"));const auto op=pending(store,&task,"dispatch revocation");need(checks==2&&dispatched==1,"Authority must be checked at dispatch rather than while awaiting approval");admitted=false;store.decide_operation(op.id,OperationDecision::allow,"fixture-controller").get();rejects<ToolAccessDenied>([&]{task.result.get();});need(checks==3&&dispatched==1&&store.operation(op.id).get().state==OperationState::failed,"Approved call must fail without dispatch after authority revocation");}
    admitted=true;rejects<ToolCancelled>([&]{direct->invoke(call("cancel-in-check"),stopped.get_token());});need(checks==4&&dispatched==1,"Cancellation during authority check must prevent dispatch");
    auto expired_owner=owner;expired_owner.permission_rules.clear();expired_owner.deadline=std::chrono::steady_clock::now()+100ms;
    expired_owner.authorize_dispatch=[&](const AgentWorkspaceInvocation&){++checks;std::this_thread::sleep_until(expired_owner.deadline+1ms);};
    auto expires=make_agent_read_tool_host(store,store,expired_owner);rejects<ToolCancelled>([&]{expires->invoke(call("expires-in-check"));});need(checks==5&&dispatched==1,"Deadline elapsed during authority check must prevent dispatch");
    store.transition("run",RunState::running,RunState::completed).get();
}
void guidance_owner_contract(const std::filesystem::path& parent,const char* modules,const char* pure){
    const auto first=parent/"guidance-primary",second=parent/"guidance-attached";
    std::filesystem::create_directories(first/".agents"/"skills"/"inspect");std::filesystem::create_directories(second/"guide");
    write(first/"AGENTS.md","Primary guidance only.\n");write(second/"AGENTS.md","Attached root guidance only.\n");write(second/"guide"/"AGENTS.md","Attached nested guidance only.\n");
    write(first/".agents"/"skills"/"inspect"/"SKILL.md","---\nname: inspect\ndescription: Actual owner skill\n---\nActual selected skill body.\n");
    WorkspaceTools workspace(first.string()),attached(second.string());const auto primary_id=workspace.identity(),attached_id=attached.identity();
    WorkspaceToolSet members(primary_id,11,{{primary_id,workspace.root_path()},{attached_id,attached.root_path()}});
    RepositoryInstructionContext root(workspace,workspace.repository_instructions(".")),other(attached,attached.repository_instructions("."));root.prepare();
    {
        std::filesystem::create_directories(second/"guide"/"nested"/"leaf");
        RepositoryInstructionContext inherited(attached,attached.repository_instructions("."));
        inherited.prepare();
        need(!inherited.ready("guide"),"New project guidance must first reach the model");
        inherited.prepare();
        need(inherited.ready("guide/nested/leaf"),"Identical descendant guidance forced a redundant model request");
        const auto condition=inherited.precondition("guide/nested/leaf");
        const auto binding=Json::parse(condition.metadata_json);
        need(binding.at("directory")=="guide/nested/leaf"&&binding.at("sources").size()==2,
             "Inherited guidance lost the actual target or the parent sources");
        write(second/"guide"/"nested"/"AGENTS.md","Changed guidance for children.\n");
        rejects<ToolGuidanceChanged>([&]{condition.verify({});});
        need(!inherited.ready("guide/nested/leaf"),"New intermediate instructions were skipped");
        inherited.prepare();
        need(inherited.ready("guide/nested/leaf"),"Updated descendant instructions were not delivered");
    }
    PersistenceService store((parent/"guidance.sqlite").string(),{modules,pure});store.create_session("guidance-session","Owned native guidance").get();store.start_prompt_run("guidance-run","guidance-session",R"({"content":"read admitted guidance"})").get();store.transition("guidance-run",RunState::queued,RunState::running).get();
    AgentGuidanceToolOwnerContext owner;owner.run_id="guidance-run";owner.primary_workspace=&workspace;owner.workspace_members=&members;owner.repository_context=[&](std::size_t index){return index==0?&root:&other;};owner.offered_tool=is_agent_guidance_tool;owner.deadline=std::chrono::steady_clock::now()+30s;owner.base_instruction_bytes=100;
    const auto call=[&](const std::string& id,const std::string& folder,const std::string& tool,Json args){AgentWorkspaceInvocation value;value.run_id="guidance-run";value.attempt_id="guidance-attempt";value.call_id=id;value.workspace_id=primary_id;value.workspace_revision=11;value.folder_id=folder;value.tool_name=tool;value.arguments_json=args.dump();return value;};
    unsigned guidance_dispatches=0;
    owner.authorize_dispatch=[&](const AgentWorkspaceInvocation&){++guidance_dispatches;};
    auto host=make_agent_guidance_tool_host(store,owner);const auto original=call("attached-sources",attached_id,"read_repository_instructions",{{"directory","guide"},{"folder_id",attached_id}});
    auto invalid=original;invalid.protocol_version=2;rejects<std::invalid_argument>([&]{host->invoke(invalid);});invalid=original;invalid.run_id="foreign";rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.workspace_revision=12;rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.folder_id="foreign";rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.arguments_json=R"({"directory":"guide"})";rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.arguments_json=Json{{"directory","guide"},{"folder_id",primary_id}}.dump();rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.arguments_json=R"({"directory":".","directory":"guide"})";rejects<std::invalid_argument>([&]{host->invoke(invalid);});
    const auto unknown=call("unknown-folder","guidance-attached","read_repository_instructions",{{"directory","guide"},{"folder_id","guidance-attached"}});
    const auto unknown_result=host->invoke(unknown);
    const auto unknown_error=Json::parse(unknown_result.output_json);
    need(!unknown_result.success&&unknown_error.size()==1&&unknown_error.at("error").size()==2&&
         unknown_error.at("error").at("code")=="invalid_workspace_folder"&&
         unknown_result.output_json.find("guidance-attached")==std::string::npos,
         "An unknown matching folder ID needs fixed correction without repository data");
    const auto name_without_directory=call("name-without-directory","guidance-attached","read_repository_instructions",{{"folder_id","guidance-attached"}});
    const auto missing_directory_result=host->invoke(name_without_directory);
    need(!missing_directory_result.success&&missing_directory_result.output_json==unknown_result.output_json,
         "An unknown folder label without a directory must explain both required arguments");
    for(const auto* directory:{"D:/outside/workspace","d:drive-relative","/rooted","\\\\host\\share"}){
        const auto rooted=call(std::string("rooted-")+directory,primary_id,"read_repository_instructions",{{"directory",directory}});
        const auto rooted_result=host->invoke(rooted);
        const auto rooted_error=Json::parse(rooted_result.output_json);
        need(!rooted_result.success&&rooted_error.size()==1&&rooted_error.at("error").size()==2&&
             rooted_error.at("error").at("code")=="workspace_relative_path_required"&&
             rooted_error.at("error").at("message").get<std::string>().find(directory)==std::string::npos,
             "A rooted directory needs fixed correction without repository data");
        rejects<ToolAccessDenied>([&]{host->invoke(rooted);});
    }
    need(guidance_dispatches==0,"Invalid workspace guidance requests must not dispatch");
    const auto selected=host->invoke(original);const auto sources=Json::parse(selected.output_json);need(selected.success&&sources["folder_id"]==attached_id&&sources["workspace_id"]==primary_id&&sources["workspace_revision"]==11&&sources["sources"].size()==2,"Explicit guidance must read the actual admitted attached root and nested scope");
    need(sources["sources"][0]["content"]=="Attached root guidance only.\n"&&sources["sources"][1]["content"]=="Attached nested guidance only.\n","Guidance must never silently use the primary folder");const auto delivered=other.prepare();need(delivered.find("Attached nested guidance only.")!=std::string::npos,"Discovered attached scope must be available for the next provider request");rejects<ToolAccessDenied>([&]{host->invoke(original);});
    const auto listed=host->invoke(call("catalogue",primary_id,"list_skills",Json::object()));need(listed.success&&Json::parse(listed.output_json)["skills"].size()==1,"Owned skill discovery must read the actual primary catalogue");
    const auto loaded=host->invoke(call("activate",primary_id,"load_skill",{{"id","inspect"}}));need(loaded.success&&Json::parse(loaded.output_json)["effect_permission"]==false,"Skill activation is guidance, not effect authority");
    const auto waiting=host->invoke(call("undelivered-skill",primary_id,"load_skill",{{"id","inspect"}}));need(!waiting.success&&Json::parse(waiting.output_json)["error"]["code"]=="repository_instructions_required","A skill changed within a tool batch must wait for model delivery");
    std::filesystem::create_directory(first/"nested");write(first/"nested"/"AGENTS.md","Primary nested guidance while skill delivery is pending.\n");
    need(host->invoke(call("guidance-during-skill-activation",primary_id,"read_repository_instructions",{{"directory","nested"}})).success,"Guidance discovery must remain available while skill delivery is pending");
    const auto combined=root.prepare();need(combined.find("Actual selected skill body.")!=std::string::npos&&combined.find("Primary nested guidance while skill delivery is pending.")!=std::string::npos,"The next provider request must retain both the selected skill and explicitly discovered nested guidance");
    rejects<std::invalid_argument>([&]{host->invoke(call("extra-list-field",primary_id,"list_skills",{{"ignored",true}}));});rejects<ToolAccessDenied>([&]{host->invoke(call("attached-skill",attached_id,"list_skills",{{"folder_id",attached_id}}));});
    auto denied_owner=owner;denied_owner.inherited_permission_layers={{{"list_skills","*","deny"}}};denied_owner.permission_rules={{"list_skills","*","allow"}};auto denied=make_agent_guidance_tool_host(store,denied_owner);rejects<AgentPermissionDenied>([&]{denied->invoke(call("inherited-denial",primary_id,"list_skills",Json::object()));});
    auto denied_read_owner=owner;
    denied_read_owner.inherited_permission_layers={{{"read_repository_instructions","*","deny"}}};
    auto denied_read=make_agent_guidance_tool_host(store,denied_read_owner);
    const auto before_denial=guidance_dispatches;
    rejects<AgentPermissionDenied>([&]{denied_read->invoke(unknown);});
    rejects<AgentPermissionDenied>([&]{denied_read->invoke(call("denied-rooted",primary_id,"read_repository_instructions",{{"directory","D:/outside/workspace"}}));});
    need(guidance_dispatches==before_denial,"Permission denials must precede workspace guidance correction");
    auto hidden_owner=owner;hidden_owner.offered_tool=[](const std::string&){return false;};auto hidden=make_agent_guidance_tool_host(store,hidden_owner);rejects<ToolAccessDenied>([&]{hidden->invoke(call("not-offered",primary_id,"list_skills",Json::object()));});
    std::stop_source stopped;stopped.request_stop();rejects<ToolCancelled>([&]{host->invoke(call("cancelled-guidance",primary_id,"list_skills",Json::object()),stopped.get_token());});auto expired_owner=owner;expired_owner.deadline=std::chrono::steady_clock::now()-1ms;auto expired=make_agent_guidance_tool_host(store,expired_owner);rejects<ToolCancelled>([&]{expired->invoke(call("expired-guidance",primary_id,"list_skills",Json::object()));});
    need(store.operations("guidance-run").get().empty(),"Guidance discovery and rejected requests must not manufacture effect proposals");store.transition("guidance-run",RunState::running,RunState::completed).get();rejects<ToolAccessDenied>([&]{host->invoke(call("retired-guidance",primary_id,"list_skills",Json::object()));});
}
}
int main(int argc,char** argv){if(argc!=3)return 2;try{
    Directory directory;const auto primary=directory.path/"primary",secondary=directory.path/"attached";
    std::filesystem::create_directory(primary);std::filesystem::create_directory(secondary);std::filesystem::create_directory(primary/"private");
    std::filesystem::create_directory(primary/"all-your-base");
    write(primary/"all-your-base"/"exercise.txt","primary exercise marker\n");
    write(primary/"same.txt","primary bytes\n");write(secondary/"same.txt","attached bytes\n");write(primary/"secret.txt","denied secret\n");write(primary/"private"/"hidden.txt","restricted listing\n");write(secondary/"guidance.txt","not disclosed under stale guidance\n");
    WorkspaceTools workspace(primary.string()),attached(secondary.string());const auto workspace_id=workspace.identity(),attached_id=attached.identity();
    WorkspaceToolSet members(workspace_id,7,{{workspace_id,workspace.root_path()},{attached_id,attached.root_path()}});
    RepositoryInstructionContext root_context(workspace,workspace.repository_instructions(".")),attached_context(attached,attached.repository_instructions("."));root_context.prepare();attached_context.prepare();
    const auto database=(directory.path/"state.sqlite").string();std::string approved_id,withheld_id;
    {
        PersistenceService store(database,{argv[1],argv[2]});store.create_session("session","Actual workspace read owner").get();store.start_prompt_run("run","session",R"({"content":"bound reads"})").get();store.transition("run",RunState::queued,RunState::running).get();
        AgentReadToolOwnerContext owner;owner.run_id="run";owner.primary_workspace=&workspace;owner.workspace_members=&members;owner.repository_context=[&](std::size_t index){return index==0?&root_context:&attached_context;};owner.offered_tool=is_agent_read_tool;owner.deadline=std::chrono::steady_clock::now()+30s;
        const auto call=[&](const std::string& id,const std::string& folder,const std::string& tool,Json args){AgentWorkspaceInvocation value;value.run_id="run";value.attempt_id="attempt-1";value.call_id=id;value.workspace_id=workspace_id;value.workspace_revision=7;value.folder_id=folder;value.tool_name=tool;value.arguments_json=args.dump();return value;};
        {
            unsigned dispatches=0;
            auto listing_owner=owner;
            listing_owner.authorize_dispatch=[&](const AgentWorkspaceInvocation&){++dispatches;};
            auto listings=make_agent_read_tool_host(store,store,listing_owner);
            const auto misbound=call("misbound-listing","all-your-base","list_files",{{"folder_id","all-your-base"},{"path","."}});
            const Json expected={{"error",{
                {"code","invalid_workspace_folder"},
                {"message",R"(Use a registered workspace folder ID in folder_id, or omit folder_id to select the primary folder. Use path for a relative directory. Use path "." to list the selected folder root.)"}
            }}};
            const auto corrected=[&](const AgentReadToolResult& value){
                return !value.success&&Json::parse(value.output_json)==expected;
            };
            need(corrected(listings->invoke(misbound)),"An exercise directory used as a folder ID needs the fixed correction");
            const auto other_guess=call("other-guessed-listing","unregistered-guess","list_files",{{"folder_id","unregistered-guess"},{"path","unshared/path"}});
            need(corrected(listings->invoke(other_guess)),"The fixed correction must omit guesses, registered IDs and requested paths");

            auto inherited_owner=listing_owner;
            inherited_owner.inherited_permission_layers={{{"list_files","*","deny"}}};
            inherited_owner.permission_rules={{"list_files","*","allow"}};
            auto inherited=make_agent_read_tool_host(store,store,inherited_owner);
            rejects<AgentPermissionDenied>([&]{inherited->invoke(misbound);});
            auto selected_owner=listing_owner;
            selected_owner.permission_rules={{"list_files","*","deny"}};
            auto selected=make_agent_read_tool_host(store,store,selected_owner);
            rejects<AgentPermissionDenied>([&]{selected->invoke(misbound);});

            auto ask_owner=listing_owner;
            ask_owner.permission_rules={{"list_files","*","ask"}};
            auto ask=make_agent_read_tool_host(store,store,ask_owner);
            {
                Task task(*ask,misbound);
                need(task.result.wait_for(5s)==std::future_status::ready&&corrected(task.result.get()),
                    "An unknown folder must return guidance before requesting controller approval");
            }

            auto mismatched=misbound;
            mismatched.call_id="binding-mismatch";
            mismatched.folder_id=workspace_id;
            rejects<ToolAccessDenied>([&]{listings->invoke(mismatched);});
            auto stale=misbound;
            ++stale.workspace_revision;
            rejects<ToolAccessDenied>([&]{listings->invoke(stale);});
            auto missing_selector=misbound;
            missing_selector.call_id="unknown-envelope-without-selector";
            missing_selector.arguments_json=R"({"path":"."})";
            rejects<ToolAccessDenied>([&]{listings->invoke(missing_selector);});
            rejects<ToolAccessDenied>([&]{listings->invoke(call("matching-unknown-read-folder","all-your-base","read_file",{{"folder_id","all-your-base"},{"path","exercise.txt"}}));});
            rejects<ToolAccessDenied>([&]{listings->invoke(call("attached-without-selector",attached_id,"list_files",{{"path","."}}));});
            rejects<ToolAccessDenied>([&]{listings->invoke(call("known-folder-traversal",attached_id,"list_files",{{"folder_id",attached_id},{"path","../primary"}}));});
            AgentPermissionGrantStore grants(store);
            const auto grant_state=grants.list("session");
            need(dispatches==0&&grant_state.grants.empty()&&grants.pending("session").empty()&&store.operations("run").get().empty(),
                "Invalid selectors, denied policies and traversal must not dispatch or create approvals or grants");

            const auto check_listing=[&](const AgentWorkspaceInvocation& invocation,const std::string& folder,const std::string& entry){
                const auto result=listings->invoke(invocation);
                const auto value=Json::parse(result.output_json);
                need(result.success&&value.at("workspace_id")==workspace_id&&value.at("folder_id")==folder&&value.at("workspace_revision")==7&&
                    std::any_of(value.at("entries").begin(),value.at("entries").end(),[&](const auto& item){return item.at("name")==entry;}),
                    "A corrected listing must return actual entries only from its selected workspace folder");
            };
            check_listing(call("omitted-primary-list",workspace_id,"list_files",{{"path","."}}),workspace_id,"all-your-base");
            check_listing(call("corrected-exercise-list",workspace_id,"list_files",{{"path","all-your-base"}}),workspace_id,"exercise.txt");
            check_listing(call("explicit-attached-list",attached_id,"list_files",{{"folder_id",attached_id},{"path","."}}),attached_id,"guidance.txt");
            auto reused_selector_call=misbound;
            reused_selector_call.call_id="omitted-primary-list";
            rejects<ToolAccessDenied>([&]{listings->invoke(reused_selector_call);});
            need(dispatches==3&&store.operations("run").get().empty(),"Only the three valid listings must dispatch");
        }
        auto host=make_agent_read_tool_host(store,store,owner);const auto original=call("actual-primary",workspace_id,"read_file",{{"path","same.txt"}});
        auto invalid=original;invalid.protocol_version=2;rejects<std::invalid_argument>([&]{host->invoke(invalid);});invalid=original;invalid.run_id="foreign";rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.workspace_revision=8;rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.folder_id="foreign";rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.folder_id=attached_id;rejects<ToolAccessDenied>([&]{host->invoke(invalid);});invalid=original;invalid.arguments_json=R"({"path":"same.txt","path":"secret.txt"})";rejects<std::invalid_argument>([&]{host->invoke(invalid);});
        const auto first=host->invoke(original);need(first.success&&Json::parse(first.output_json)["content"]=="primary bytes\n","Owner must read actual primary bytes");rejects<ToolAccessDenied>([&]{host->invoke(original);});
        const auto actual_attached=host->invoke(call("actual-attached",attached_id,"read_file",{{"path","same.txt"},{"folder_id",attached_id}}));need(actual_attached.success&&Json::parse(actual_attached.output_json)["content"]=="attached bytes\n","Attached read must not fall back to the primary folder");need(store.operations("run").get().empty(),"Unasked reads and rejected envelopes must not create approvals");
        owner.inherited_permission_layers={{{"read_file","secret.txt","deny"},{"*","private/**","deny"}}};owner.permission_rules={{"read_file","*","ask"},{"read_file","secret.txt","allow"}};
        auto asked=make_agent_read_tool_host(store,store,owner);rejects<AgentPermissionDenied>([&]{asked->invoke(call("denied",workspace_id,"read_file",{{"path","secret.txt"}}));});rejects<AgentPermissionDenied>([&]{asked->invoke(call("restricted-directory",workspace_id,"list_files",{{"path","."}}));});need(store.operations("run").get().empty(),"Inherited denial must precede approval and data dispatch");
        auto read_attached=call("asked-attached",attached_id,"read_file",{{"path","same.txt"},{"folder_id",attached_id}});
        {Task task(*asked,read_attached);const auto op=pending(store);approved_id=op.id;need(op.spec.workspace==attached_id&&op.spec.arguments_json==read_attached.arguments_json,"Approval must bind the actual folder and arguments");rejects<ToolAccessDenied>([&]{asked->invoke(read_attached);});AgentPermissionGrantStore grants(store);const auto request=grants.request(op.id);need(request&&request->workspace_id==attached_id&&request->policy_binding==agent_permission_policy_binding(owner.inherited_permission_layers,owner.permission_rules),"Backend must bind saved grant to original layered policy");grants.reply("session",op.id,OperationDecision::allow,true);const auto value=task.result.get();need(value.success&&Json::parse(value.output_json)["content"]=="attached bytes\n","Approved read must return actual attached bytes");}
        auto reused=read_attached;reused.call_id="reuse-attached-grant";need(asked->invoke(reused).success,"Exact attached grant must be reusable");need(store.operations("run").get().size()==2,"Reuse must retain a distinct durable approved read receipt");
        {Task task(*asked,call("primary-needs-approval",workspace_id,"read_file",{{"path","same.txt"}}));const auto op=pending(store);need(op.spec.workspace==workspace_id,"Attached grant must not authorize the same path in primary");store.decide_operation(op.id,OperationDecision::deny,"fixture-controller").get();rejects<PermissionDenied>([&]{task.result.get();});}
        {Task task(*asked,call("guidance-changes-while-waiting",attached_id,"read_file",{{"path","guidance.txt"},{"folder_id",attached_id}}));const auto op=pending(store);withheld_id=op.id;write(secondary/"AGENTS.md","Changed attached guidance must reach the next model request.\n");store.decide_operation(op.id,OperationDecision::allow,"fixture-controller").get();const auto result=task.result.get();need(!result.success&&Json::parse(result.output_json)["error"]["code"]=="repository_instructions_required"&&result.output_json.find("not disclosed")==std::string::npos,"Changed guidance during approval must withhold file bytes");need(store.operation(op.id).get().state==OperationState::failed,"Claimed stale-guidance read must retire as failed");}
        std::stop_source stopped;stopped.request_stop();rejects<ToolCancelled>([&]{asked->invoke(call("cancelled",workspace_id,"read_file",{{"path","same.txt"}}),stopped.get_token());});
        auto hidden_owner=owner;hidden_owner.offered_tool=[](const std::string&){return false;};auto hidden=make_agent_read_tool_host(store,store,hidden_owner);rejects<ToolAccessDenied>([&]{hidden->invoke(call("not-offered",workspace_id,"read_file",{{"path","same.txt"}}));});need(store.operations("run").get().size()==4,"Rejected calls must not create extra operations");store.transition("run",RunState::running,RunState::completed).get();rejects<ToolAccessDenied>([&]{asked->invoke(call("retired",workspace_id,"read_file",{{"path","same.txt"}}));});
    }
    {PersistenceService reopened(database,{argv[1],argv[2]});need(reopened.operation(approved_id).get().state==OperationState::succeeded&&reopened.operation(withheld_id).get().state==OperationState::failed&&reopened.operations("run").get().size()==4,"Read receipts must survive actual xlang3 SQLite reopen without replay");const auto grants=AgentPermissionGrantStore(reopened).list("session");need(grants.grants.size()==1&&grants.grants.front().workspace_id==attached_id,"Only the selected attached-folder grant may persist");}
    language_owner_contract(primary,secondary,argv[1],argv[2]);
    dispatch_authority_contract(primary,argv[1],argv[2]);
    guidance_owner_contract(directory.path,argv[1],argv[2]);
    std::cout<<"workspace read and owned language-query authority contracts passed\n";return 0;
}catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}}

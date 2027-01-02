// Actual native files, backend permissions and xlang3 SQLite. Run admission,
// controller decisions and model-call identities are explicit test inputs.
#include "agentflow/agent_file_tool_host.hpp"
#include "agentflow/agent_worker_file_host.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include "agentflow/patch_tool.hpp"
#include "nlohmann/json.hpp"
#include <filesystem>
#include <fstream>
#include <future>
#include <iostream>
#include <random>
#include <thread>
#include <atomic>
using namespace agentflow;using namespace std::chrono_literals;using Json=nlohmann::json;
namespace {
void need(bool value,const char* message){if(!value)throw std::runtime_error(message);}
template<class Error,class Action>void rejects(Action action){try{action();}catch(const Error&){return;}throw std::runtime_error("Expected file-host rejection");}
struct Directory{
    std::filesystem::path parent=std::filesystem::canonical(std::filesystem::temp_directory_path()),path=parent/("xmind-file-host-"+std::to_string(std::random_device{}()));
    Directory(){need(std::filesystem::create_directory(path),"Owned fixture must be fresh");}
    ~Directory(){std::error_code error;const auto resolved=std::filesystem::weakly_canonical(path,error);if(!error&&resolved.parent_path()==parent&&resolved.filename().string().starts_with("xmind-file-host-"))std::filesystem::remove_all(path,error);}
};
void write(const std::filesystem::path& path,const std::string& text){std::ofstream file(path,std::ios::binary|std::ios::trunc);file<<text;file.close();need(bool(file),"Fixture write failed");}
std::string read(const std::filesystem::path& path){std::ifstream file(path,std::ios::binary);need(bool(file),"Actual file missing");return {std::istreambuf_iterator<char>(file),{}};}
struct Task{
    std::stop_source stop;std::string label;std::future<AgentFileToolResult> result;
    Task(AgentFileToolHost& host,AgentFileToolInvocation call):label(call.call_id),result(std::async(std::launch::async,[this,&host,call=std::move(call)]{return host.invoke(call,stop.get_token());})){}
    ~Task(){stop.request_stop();if(result.valid())result.wait();}
};
Operation pending(PersistenceService& store,std::size_t previous,Task* task=nullptr){const auto deadline=std::chrono::steady_clock::now()+5s;while(std::chrono::steady_clock::now()<deadline){const auto operations=store.operations("run").get();if(operations.size()>previous){for(const auto& operation:operations)if(operation.state==OperationState::awaiting_approval)return operation;}if(task&&task->result.wait_for(0ms)==std::future_status::ready){const auto result=task->result.get();throw std::runtime_error("File task "+task->label+" returned before expected approval: "+result.output_json);}std::this_thread::sleep_for(5ms);}throw std::runtime_error("Actual approval proposal deadline");}
void wire_contract(){
    AgentFileToolInvocation call;call.run_id="wire-run";call.attempt_id="wire-attempt";call.call_id="provider-call";
    call.workspace_id="wire-workspace";call.folder_id="wire-folder";call.workspace_revision=9007199254740991LL;
    call.tool_name="create_file";call.arguments_json="{ \"path\" : \"a.txt\", \"content\" : \"hello\\n\" }";
    const auto wire=call.serialize();const auto value=Json::parse(wire);
    need(AgentFileToolInvocation::parse(wire).serialize()==wire&&AgentFileToolInvocation::parse(wire).arguments_json==call.arguments_json,"File wire must preserve every admitted value and exact argument bytes");
    for(const auto* field:{"operation_id","approval_id","root","owner_policy"}){auto extra=value;extra[field]="forged";rejects<std::invalid_argument>([&]{AgentFileToolInvocation::parse(extra.dump());});}
    for(auto it=value.begin();it!=value.end();++it){auto missing=value;missing.erase(it.key());rejects<std::invalid_argument>([&]{AgentFileToolInvocation::parse(missing.dump());});auto wrong=value;wrong[it.key()]=Json::array();rejects<std::invalid_argument>([&]{AgentFileToolInvocation::parse(wrong.dump());});}
    for(const auto& revision:std::vector<Json>{0,-1,1.0,9007199254740992ULL,18446744073709551615ULL}){auto wrong=value;wrong["workspace_revision"]=revision;rejects<std::invalid_argument>([&]{AgentFileToolInvocation::parse(wrong.dump());});}
    for(const auto& version:std::vector<Json>{0,2,1.0,18446744073709551615ULL}){auto wrong=value;wrong["protocol_version"]=version;rejects<std::invalid_argument>([&]{AgentFileToolInvocation::parse(wrong.dump());});}
    rejects<std::invalid_argument>([&]{AgentFileToolInvocation::parse(wire.substr(0,wire.size()-1)+",\"run_id\":\"wire-run\"}");});
    auto invalid=call;invalid.call_id=std::string("bad\0id",6);rejects<std::invalid_argument>([&]{invalid.serialize();});
    invalid=call;invalid.tool_name="run_process";rejects<std::invalid_argument>([&]{invalid.serialize();});
    call.arguments_json=std::string(4*1024*1024,'x');need(AgentFileToolInvocation::parse(call.serialize()).arguments_json==call.arguments_json,"File wire must retain the native argument byte limit");
    call.arguments_json.push_back('x');rejects<std::invalid_argument>([&]{call.serialize();});
    std::cout<<"Strict file invocation wire preserves exact arguments and rejects forged authority, duplicates, invalid types and out-of-range values.\n";
}
void inherited_guidance_contract(){
    Directory directory;
    const auto project=directory.path/"project";
    const auto child=project/"child";
    std::filesystem::create_directories(child);
    write(project/"AGENTS.md","parent rules");
    WorkspaceTools workspace(directory.path.string());
    {
        const auto sibling=project/"sibling";
        std::filesystem::create_directories(sibling);
        RepositoryInstructionContext deep(workspace,workspace.repository_instructions("."));
        deep.prepare();
        need(!deep.ready("project/child"),"First deep read cannot dispatch before guidance");
        const auto rules=deep.prepare();
        need(rules.find("parent rules")!=std::string::npos&&deep.ready("project/child")&&
             deep.ready("project/sibling"),"Deep discovery must expose the owning scope to siblings");
        const auto first=deep.precondition("project/sibling");
        first.verify({});
        need(deep.prepare()==rules,"A verified sibling must not change the prefix");
        write(child/"AGENTS.md","child only");
        need(!deep.ready("project/child"),"A newly introduced child rule must block the read");
        need(deep.prepare().find("child only")!=std::string::npos&&deep.ready("project/child"),
             "A narrower chain must be published before use");
        first.verify({});
        need(std::filesystem::remove(child/"AGENTS.md"),"Expected narrower chain");
        need(!deep.ready("project/child"),"Do not inherit past a removed child rule");
        need(deep.prepare().find("child only")==std::string::npos,"Removed rules must leave the prompt");
        write(project/"AGENTS.md","changed rules");
        rejects<ToolGuidanceChanged>([&]{first.verify({});});
        need(!deep.ready("project/sibling"),"Stale inherited rules must block a sibling read");
        need(deep.prepare().find("changed rules")!=std::string::npos,"Missing parent update");
        write(project/"AGENTS.md","parent rules");
    }
    RepositoryInstructionContext context(workspace,workspace.repository_instructions("."));
    context.request_scope("project");
    const auto original=context.prepare();
    context.request_scope("project/child");
    need(context.prepare()==original,"Inherited guidance should preserve the model prefix");
    need(Json::parse(context.metadata()).at("scopes").size()==3,"Inherited directory must remain monitored");
    const auto inherited=context.precondition("project/child");
    inherited.verify({});
    const auto added=child/"AGENTS.md";
    write(added,"local rules");
    rejects<ToolGuidanceChanged>([&]{inherited.verify({});});
    need(!context.ready("project/child"),"New rules must block dispatch until delivered");
    const auto changed=context.prepare();
    need(changed.find("local rules")!=std::string::npos&&changed.find("project/child")!=std::string::npos,
         "New child guidance must reach the model");
    const auto specific=context.precondition("project/child");
    need(std::filesystem::remove(added),"Expected child instruction file");
    rejects<ToolGuidanceChanged>([&]{specific.verify({});});
    const auto restored=context.prepare();
    need(restored.find("local rules")==std::string::npos&&restored.find("project/child")!=std::string::npos&&
         restored.find("parent rules")!=std::string::npos,"Removal must explicitly replace the child scope");
    context.precondition("project/child").verify({});
}
void repository_guidance_render_contract(){
    Directory directory;
    const auto nested=directory.path/"nested";
    need(std::filesystem::create_directory(nested),"Guidance fixture directory must be fresh");
    WorkspaceTools workspace(directory.path.string());
    RepositoryInstructionContext context(workspace,workspace.repository_instructions("."));
    context.request_scope("nested");
    const auto empty=context.prepare();
    const auto empty_metadata=context.metadata();
    need(empty==std::string("\n\nNo repository instruction files for these scopes. This snapshot replaces earlier guidance for them.\n")+
        R"({"scopes":[{"directory":".","source_order":[]},{"directory":"nested","source_order":[]}],"sources":[]})","An empty snapshot must replace prior guidance and retain both scopes");
    need(Json::parse(empty_metadata)==Json::parse(
        R"({"scopes":[{"directory":".","sources":[]},{"directory":"nested","sources":[]}],"snapshot":"before_model_request"})"),
        "Empty model text must retain the existing snapshot metadata");
    const auto empty_condition=context.precondition("nested");

    const auto instructions=nested/"AGENTS.md";
    write(instructions,"");
    need(!context.ready("nested")&&context.metadata()==empty_metadata,
        "Adding even a zero-byte instruction must wait for a new model window");
    rejects<ToolGuidanceChanged>([&]{empty_condition.verify({});});
    const auto mixed=context.prepare();
    need(context_digest(mixed)=="705a1627b0ba2b21aadce5c610a08b5924baf71b3bcd659a76c2c72c21376aa1",
        "A mixed snapshot with a zero-byte instruction file must retain the original render bytes");
    const auto populated_condition=context.precondition("nested");
    populated_condition.verify({});

    need(std::filesystem::remove(instructions),"Fixture must remove its own guidance file");
    need(!context.ready("nested"),"Removing instructions must wait for the replacement window");
    rejects<ToolGuidanceChanged>([&]{populated_condition.verify({});});
    need(context.prepare()==empty&&context.metadata()==empty_metadata&&context.ready("nested"),
        "Removing guidance must deliver the compact replacement with the original scope metadata");
    context.precondition("nested").verify({});
}
#include "agent_worker_file_host_fixture.hpp"
}
int main(int argc,char** argv){if(argc!=3)return 2;try{
    wire_contract();
    repository_guidance_render_contract();
    inherited_guidance_contract();
    durable_file_host_contract({argv[1],argv[2]});
    durable_file_result_failure_contract({argv[1],argv[2]});
    Directory directory;const auto primary=directory.path/"primary",secondary=directory.path/"secondary";std::filesystem::create_directory(primary);std::filesystem::create_directory(secondary);
    WorkspaceTools workspace(primary.string()),attached(secondary.string());const auto workspace_id=workspace.identity(),attached_id=attached.identity();
    WorkspaceToolSet members(workspace_id,7,{{workspace_id,workspace.root_path()},{attached_id,attached.root_path()}});
    RepositoryInstructionContext root_context(workspace,workspace.repository_instructions(".")),attached_context(attached,attached.repository_instructions("."));root_context.prepare();attached_context.prepare();
    const auto database=(directory.path/"state.sqlite").string();std::string created_operation;
    {
        PersistenceService store(database,{argv[1],argv[2]});store.create_session("session","Actual file-host fixture").get();store.start_prompt_run("run","session",R"({"content":"file-host fixture"})").get();store.transition("run",RunState::queued,RunState::running).get();
        AgentFileToolOwnerContext owner;owner.run_id="run";owner.primary_workspace=&workspace;owner.workspace_members=&members;owner.repository_context=[&](std::size_t index){return index==0?&root_context:&attached_context;};owner.allowed_tools={"edit_file","create_file","apply_patch","restore_operation"};
        owner.permission_layers={{{"create_file","blocked.txt","deny"},{"create_file","blocked-dir/*","deny"},{"apply_patch","blocked.txt","deny"}},{{"*","*","allow"}}};
        auto host=make_agent_file_tool_host(store,owner);
        const auto call=[&](const std::string& id,const std::string& tool,Json args){AgentFileToolInvocation value;value.run_id="run";value.attempt_id="model-turn-1";value.call_id=id;value.workspace_id=workspace_id;value.workspace_revision=7;value.folder_id=workspace_id;value.tool_name=tool;value.arguments_json=args.dump();return value;};
        auto creation=call("create-\xe9\x9b\xaa","create_file",{{"path","actual.txt"},{"content","created\n"}});
        auto invalid=creation;invalid.protocol_version=2;rejects<std::invalid_argument>([&]{host->invoke(invalid);});
        invalid=creation;invalid.run_id="foreign";rejects<ToolAccessDenied>([&]{host->invoke(invalid);});
        invalid=creation;invalid.workspace_revision=8;rejects<ToolAccessDenied>([&]{host->invoke(invalid);});
        invalid=creation;invalid.workspace_id=attached_id;rejects<ToolAccessDenied>([&]{host->invoke(invalid);});
        invalid=creation;invalid.folder_id=attached_id;rejects<ToolAccessDenied>([&]{host->invoke(invalid);});
        invalid=creation;invalid.arguments_json=Json{{"path","actual.txt"},{"content","bad"},{"folder_id",attached_id}}.dump();rejects<ToolAccessDenied>([&]{host->invoke(invalid);});
        invalid=creation;invalid.arguments_json=R"({"path":"one.txt","path":"two.txt","content":"bad"})";rejects<std::invalid_argument>([&]{host->invoke(invalid);});
        invalid=creation;invalid.arguments_json=std::string(4*1024*1024+1,' ');rejects<std::invalid_argument>([&]{host->invoke(invalid);});
        auto authority=call("foreign-authority","apply_patch",{{"patches",Json::array({Json{{"folder_id",workspace_id},{"patch_text","*** Begin Patch\n*** Add File: foreign.txt\n+must not write\n*** End Patch\n"}}})},{"root","C:/outside"}});rejects<std::invalid_argument>([&]{host->invoke(authority);});
        auto narrowed=owner;narrowed.allowed_tools={"edit_file"};auto edit_only=make_agent_file_tool_host(store,std::move(narrowed));rejects<ToolAccessDenied>([&]{edit_only->invoke(creation);});
        std::stop_source stopped;stopped.request_stop();rejects<ToolCancelled>([&]{host->invoke(creation,stopped.get_token());});
        need(store.operations("run").get().empty()&&!std::filesystem::exists(primary/"actual.txt")&&!std::filesystem::exists(secondary/"actual.txt"),"Invalid/foreign/cancelled requests cannot propose or write");
        rejects<AgentPermissionDenied>([&]{host->invoke(call("blocked","create_file",{{"path","blocked.txt"},{"content","denied"}}));});need(store.operations("run").get().empty(),"A later allow layer cannot erase inherited denial");
        rejects<AgentPermissionDenied>([&]{host->invoke(call("blocked-patch","apply_patch",{{"patch_text","*** Begin Patch\n*** Add File: blocked.txt\n+denied\n*** End Patch\n"}}));});need(store.operations("run").get().empty(),"Prepared patch paths must retain inherited denial before approval");
        {
            const auto result=host->invoke(call("missing-parent","create_file",{{"path","package/new.py"},{"content","VALUE = 1\n"}}));
            const auto error=Json::parse(result.output_json).at("error");
            need(!result.success&&error.at("code")=="file_unavailable"&&error.at("message").get<std::string>().find("create_parents=true")!=std::string::npos,"Missing creation parents must explain the explicit recovery option");
            need(store.operations("run").get().empty()&&!std::filesystem::exists(primary/"package"),"A missing-parent hint cannot propose or create directories/files");
            rejects<AgentPermissionDenied>([&]{host->invoke(call("denied-parent","create_file",{{"path","blocked-dir/new.py"},{"content","denied"}}));});
            rejects<ToolAccessDenied>([&]{host->invoke(call("outside-parent","create_file",{{"path","../outside/new.py"},{"content","denied"}}));});
            need(store.operations("run").get().empty(),"Recovery hints cannot bypass resource or workspace authorization");
        }
        {
            Task task(*host,creation);const auto proposal=pending(store,0);created_operation=proposal.id;need(!std::filesystem::exists(primary/"actual.txt"),"Actual creation requires approval");
            const auto bound=Json::parse(proposal.spec.arguments_json);need(bound["folder_id"]==workspace_id&&bound["workspace_revision"]==7,"Owner must bind its exact admitted folder/revision");
            rejects<ToolAccessDenied>([&]{host->invoke(creation);});need(store.operations("run").get().size()==1,"Duplicate pending call cannot produce a second proposal");
            store.decide_operation(proposal.id,OperationDecision::allow,"fixture-controller").get();need(task.result.get().success&&read(primary/"actual.txt")=="created\n","Approved owner dispatch must create actual bytes");
        }
        rejects<ToolAccessDenied>([&]{host->invoke(creation);});need(store.operations("run").get().size()==1,"Completed call cannot be replayed inside this owner");
        {
            const auto expect_literal_mismatch=[&](const std::string& id,const std::string& old_text){
                const auto result=host->invoke(call(id,"edit_file",{{"path","actual.txt"},{"old_text",old_text},{"new_text","edited"}}));
                const auto expected=R"({"error":{"code":"edit_literal_mismatch","message":"The supplied old_text did not match the expected number of exact occurrences. No edit was proposed or applied. Use a short, unique substring copied verbatim from the current file, including whitespace."}})";
                need(!result.success&&result.output_json==expected,"Literal mismatch must return precise fixed recovery guidance");
            };
            expect_literal_mismatch("edit-extra-space","created \n");
            expect_literal_mismatch("edit-ambiguous","e");
            rejects<ToolContentConflict>([&]{
                host->invoke(call("edit-no-op","edit_file",{{"path","actual.txt"},{"old_text","created"},{"new_text","created"}}));
            });
            need(store.operations("run").get().size()==1&&read(primary/"actual.txt")=="created\n",
                 "Rejected literal edits must neither propose approval nor change the file");
        }
        {
            auto edit=call("edit","edit_file",{{"path","actual.txt"},{"old_text","created"},{"new_text","edited"}});Task task(*host,edit);const auto proposal=pending(store,1);store.decide_operation(proposal.id,OperationDecision::allow,"fixture-controller").get();need(task.result.get().success&&read(primary/"actual.txt")=="edited\n","Shared owner must execute the real approved edit");
            auto restore=call("restore","restore_operation",{{"operation_id",proposal.id}});Task reverse(*host,restore);const auto inverse=pending(store,2);store.decide_operation(inverse.id,OperationDecision::allow,"fixture-controller").get();need(reverse.result.get().success&&read(primary/"actual.txt")=="created\n","Restore must use the approved durable before image");
        }
        {
            write(primary/"drift.txt","current\n");
            const auto count=store.operations("run").get().size();
            Task task(*host,call("edit-drift","edit_file",{{"path","drift.txt"},{"old_text","current"},{"new_text","edited"}}));
            const auto proposal=pending(store,count);
            write(primary/"drift.txt","changed\n");
            store.decide_operation(proposal.id,OperationDecision::allow,"fixture-controller").get();
            rejects<ToolContentConflict>([&]{task.result.get();});
            const auto saved=store.operation(proposal.id).get();
            need(saved.state==OperationState::failed&&Json::parse(saved.result_json).at("reason")=="stale_edit_precondition"&&
                 read(primary/"drift.txt")=="changed\n","Approval-time drift must retain its existing conflict and leave newer bytes intact");
        }
        {
            const std::string observed="top\r\n    same\r\n    same\r\nbottom";
            const std::string revised="top\r\n    same\r\n    changed\r\nbottom";
            write(primary/"observed.txt",observed);
            const auto count=store.operations("run").get().size();
            const auto range=[&](const std::string& id,std::size_t start,std::size_t end){
                return call(id,"edit_file",{{"path","observed.txt"},{"observed_lines",{{"start",start},{"end",end}}},{"new_text","    changed\r\n"}});
            };
            const auto missing=host->invoke(range("observed-undelivered",3,3));
            need(!missing.success&&Json::parse(missing.output_json)["error"]["code"]=="edit_read_required",
                 "Observed edit must require a backend-verified read");
            std::size_t lookups=0;
            auto observed_owner=owner;
            observed_owner.observed_edit_content=[&](const AgentFileToolInvocation& invocation)->std::optional<std::string>{
                ++lookups;
                need(invocation.folder_id==workspace_id&&invocation.workspace_revision==7,
                     "Observation lookup must receive the authorized workspace scope");
                return observed;
            };
            auto observed_host=make_agent_file_tool_host(store,std::move(observed_owner));
            write(primary/"observed.txt","changed on disk\r\n");
            const auto stale=observed_host->invoke(range("observed-stale",3,3));
            need(!stale.success&&Json::parse(stale.output_json)["error"]["code"]=="edit_observation_stale"&&
                 store.operations("run").get().size()==count&&read(primary/"observed.txt")=="changed on disk\r\n",
                 "Changed observation must create no approval or file effect");
            write(primary/"observed.txt",observed);
            rejects<std::invalid_argument>([&]{observed_host->invoke(range("observed-out-of-range",5,5));});
            need(store.operations("run").get().size()==count,"Invalid coordinates must not create approval");
            Task task(*observed_host,range("observed-approved",3,3));
            const auto proposal=pending(store,count);
            const auto args=Json::parse(proposal.spec.arguments_json);
            need(proposal.spec.tool=="replace_file"&&args.at("before_content")==observed&&args.at("after_content")==revised&&
                 read(primary/"observed.txt")==observed,"Line edit must propose only the selected exact bytes");
            store.decide_operation(proposal.id,OperationDecision::allow,"fixture-controller").get();
            need(task.result.get().success&&read(primary/"observed.txt")==revised&&lookups==3,
                 "Authorized line edit must preserve bytes outside its exact selected lines");

            const auto large=std::string(4097,'x')+"\r\nlast";
            write(primary/"observed-large.txt",large);
            auto large_owner=owner;
            large_owner.observed_edit_content=[&](const AgentFileToolInvocation&)->std::optional<std::string>{return large;};
            auto large_host=make_agent_file_tool_host(store,std::move(large_owner));
            rejects<ToolEditNeedsPatch>([&]{
                large_host->invoke(call("observed-large","edit_file",{{"path","observed-large.txt"},
                    {"observed_lines",{{"start",1},{"end",2}}},{"new_text","short"}}));
            });
            need(store.operations("run").get().size()==count+1&&read(primary/"observed-large.txt")==large,
                 "Observed lines must retain the existing large whole-file replacement limit");
        }
        const auto before_guidance=store.operations("run").get().size();write(primary/"AGENTS.md","Synthetic changed guidance must reach the next model context.\n");
        auto guided=call("guidance","create_file",{{"path","after-guide.txt"},{"content","fresh\n"}});const auto missing=host->invoke(guided);need(!missing.success&&Json::parse(missing.output_json)["error"]["code"]=="repository_instructions_required"&&store.operations("run").get().size()==before_guidance,"Undelivered guidance cannot create a proposal");
        need(root_context.prepare().find("Synthetic changed guidance")!=std::string::npos,"Owner must expose newly discovered guidance to the next model context");guided.attempt_id="model-turn-2";
        {Task task(*host,guided);const auto proposal=pending(store,before_guidance);store.decide_operation(proposal.id,OperationDecision::allow,"fixture-controller").get();need(task.result.get().success&&read(primary/"after-guide.txt")=="fresh\n","Fresh model attempt after guidance delivery can create an approved file");}
        const auto before_patch=store.operations("run").get().size();auto patch=call("multi-folder","apply_patch",{{"patches",Json::array({Json{{"folder_id",workspace_id},{"patch_text","*** Begin Patch\n*** Add File: multi-primary.txt\n+primary\n*** End Patch\n"}},Json{{"folder_id",attached_id},{"patch_text","*** Begin Patch\n*** Add File: multi-attached.txt\n+attached\n*** End Patch\n"}}})}});
        {Task task(*host,patch);const auto first=pending(store,before_patch);store.decide_operation(first.id,OperationDecision::allow,"fixture-controller").get();const auto second=pending(store,before_patch+1);store.decide_operation(second.id,OperationDecision::deny,"fixture-controller").get();const auto result=task.result.get();const auto report=Json::parse(result.output_json);need(!result.success&&report["state"]=="partial"&&report["succeeded_files"]==1&&read(primary/"multi-primary.txt")=="primary\n"&&!std::filesystem::exists(secondary/"multi-attached.txt"),"Cross-folder partial result must retain only the actual approved first effect");}
        {
            std::atomic<bool> authority=true;std::atomic<std::size_t> checks=0;auto guarded_owner=owner;
            guarded_owner.before_effect=[&](const AgentFileToolInvocation& captured,const std::string& effect_id,std::stop_token token){const auto effect=store.operation(effect_id).get();need(effect.id==effect_id&&effect.state==OperationState::executing&&effect.spec.run_id==captured.run_id&&effect.spec.workspace==workspace_id,"Live authority must bind the exact claimed native operation");need(captured.run_id=="run"&&captured.workspace_id==workspace_id&&captured.workspace_revision==7&&captured.call_id.starts_with("authority-")&&!token.stop_requested(),"Live authority callback must retain the exact owned invocation");++checks;if(!authority)throw ToolAccessDenied("Fixture file owner authority was revoked");};
            auto guarded=make_agent_file_tool_host(store,std::move(guarded_owner));
            const auto revoked=[&](AgentFileToolInvocation invocation,const auto& observe,bool patch=false){const auto count=store.operations("run").get().size(),before=checks.load();Task task(*guarded,std::move(invocation));const auto proposal=pending(store,count,&task);need(checks==before,"Owner authority check must wait for actual approval");const auto payload=Json::parse(proposal.spec.arguments_json);need(!payload.contains("before_effect"),"Private owner callback cannot enter the approval payload");authority=false;store.decide_operation(proposal.id,OperationDecision::allow,"fixture-controller").get();if(patch){const auto result=task.result.get();need(!result.success&&Json::parse(result.output_json)["state"]=="not_applied","Revoked patch authority must stop before its first file effect");}else rejects<ToolAccessDenied>([&]{task.result.get();});authority=true;const auto saved=store.operation(proposal.id).get();need(checks==before+1&&saved.state==OperationState::failed&&Json::parse(saved.result_json)["reason"]=="owner_authority_unavailable_before_effect","Authority loss must retain one truthful failed no-effect receipt");observe();};
            revoked(call("authority-create","create_file",{{"path","authority-create.txt"},{"content","must not exist\n"}}),[&]{need(!std::filesystem::exists(primary/"authority-create.txt"),"Revoked owner cannot create a file");});
            revoked(call("authority-edit","edit_file",{{"path","actual.txt"},{"old_text","created\n"},{"new_text","must not replace\n"}}),[&]{need(read(primary/"actual.txt")=="created\n","Revoked owner cannot modify an existing file");});
            revoked(call("authority-patch","apply_patch",{{"patch_text","*** Begin Patch\n*** Add File: authority-patch-a.txt\n+must not exist\n*** Add File: authority-patch-b.txt\n+must not exist\n*** End Patch\n"}}),[&]{need(!std::filesystem::exists(primary/"authority-patch-a.txt")&&!std::filesystem::exists(primary/"authority-patch-b.txt"),"Refreshed patch guidance cannot lose live owner authority");},true);
            std::string seed_id;{const auto count=store.operations("run").get().size();Task seed(*guarded,call("authority-seed","create_file",{{"path","authority-restore.txt"},{"content","retain this file\n"}}));const auto proposal=pending(store,count,&seed);seed_id=proposal.id;store.decide_operation(seed_id,OperationDecision::allow,"fixture-controller").get();need(seed.result.get().success,"Valid live owner must retain normal approved file creation");}
            revoked(call("authority-restore","restore_operation",{{"operation_id",seed_id}}),[&]{need(read(primary/"authority-restore.txt")=="retain this file\n","Revoked owner cannot apply an approved inverse operation");},true);
            {const auto count=store.operations("run").get().size(),before=checks.load();Task task(*guarded,call("authority-partial","apply_patch",{{"patch_text","*** Begin Patch\n*** Add File: authority-partial-a.txt\n+actual first effect\n*** Add File: authority-partial-b.txt\n+must not exist\n*** End Patch\n"}}));const auto first=pending(store,count,&task);need(checks==before,"Patch authority cannot run before first approval");store.decide_operation(first.id,OperationDecision::allow,"fixture-controller").get();const auto second=pending(store,count+1,&task);need(checks==before+1&&read(primary/"authority-partial-a.txt")=="actual first effect\n","First actual approved effect must remain before later revocation");authority=false;store.decide_operation(second.id,OperationDecision::allow,"fixture-controller").get();const auto result=task.result.get();authority=true;need(!result.success&&Json::parse(result.output_json)["state"]=="partial"&&checks==before+2&&!std::filesystem::exists(primary/"authority-partial-b.txt")&&store.operation(first.id).get().state==OperationState::succeeded&&store.operation(second.id).get().state==OperationState::failed,"Each refreshed patch file must independently revalidate authority and retain actual partial outcomes");}
            std::cout<<"Native file-effect authority verified after approval for create, edit, restore and refreshed patches; revocation blocks each pending effect and preserves a prior actual partial patch without replay."<<std::endl;
        }
        {
            root_context.prepare();
            const auto count=store.operations("run").get().size();
            Task task(*host,call("explicit-parent-creation","create_file",{{"path","package/new.py"},{"content","VALUE = 1\n"},{"create_parents",true}}));
            const auto proposal=pending(store,count,&task);const auto bound=Json::parse(proposal.spec.arguments_json);
            need(bound.at("create_directories")==Json::array({"package"})&&!std::filesystem::exists(primary/"package"),"Explicit recovery must bind missing directories in the approval before effects");
            store.decide_operation(proposal.id,OperationDecision::allow,"fixture-controller").get();
            need(task.result.get().success&&read(primary/"package/new.py")=="VALUE = 1\n","Only the newly approved proposal may create the parent and file");
        }
        store.transition("run",RunState::running,RunState::completed).get();rejects<ToolAccessDenied>([&]{host->invoke(call("retired","create_file",{{"path","retired.txt"},{"content","must not write"}}));});need(!std::filesystem::exists(primary/"retired.txt"),"A retired owner cannot dispatch more file work");store.close();
    }
    {PersistenceService store(database,{argv[1],argv[2]});need(store.operation(created_operation).get().state==OperationState::succeeded&&store.run("run").get().state==RunState::completed&&read(primary/"actual.txt")=="created\n","xlang3 SQLite restart must preserve the actual file outcome and retired owner");store.close();}
    std::cout<<"Native file-tool owner passed actual approved create/edit/restore, scoped membership and policy rejection, pending/completed call replay rejection, guidance delivery, cross-folder partial effects and xlang3 SQLite restart. No worker IPC/process placement, provider or GUI acceptance.\n";return 0;
}catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}}

#include "agentflow/process_executor.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include "nlohmann/json.hpp"
#define NOMINMAX
#include <windows.h>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <thread>
using namespace agentflow;using namespace std::chrono_literals;using Json=nlohmann::json;
namespace {
void require(bool v,const char* reason){if(!v)throw std::runtime_error(reason);}
template<class E,class F>void rejects(F f){try{f();}catch(const E&){return;}throw std::runtime_error("Expected process executor rejection did not occur");}
std::int64_t now(){return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();}
std::string file(const std::filesystem::path& p){std::ifstream in(p,std::ios::binary);return {std::istreambuf_iterator<char>(in),{}};}
std::string unhex(const std::string& value) {
    require(value.size()%2==0,"Journal hex must preserve whole bytes");std::string bytes;
    for(std::size_t i=0;i<value.size();i+=2)bytes.push_back(static_cast<char>(std::stoul(value.substr(i,2),nullptr,16)));
    return bytes;
}
std::pair<std::string,std::string> output(PersistenceService& store,const std::string& operation,const std::string& run="run") {
    std::string channels[2];std::size_t events=0;
    for(const auto& event:store.events(run).get())if(event.kind=="process.output") {
        const auto value=Json::parse(event.json);if(value["operation_id"]!=operation)continue;
        require(value["encoding"]=="hex" && (value["channel"]=="stdout" || value["channel"]=="stderr"),"Journal must identify raw bytes and their channel");
        auto& bytes=channels[value["channel"]=="stderr"?1:0];const auto chunk=unhex(value["data"].get<std::string>());
        require(value["offset"]==bytes.size() && value["retained_bytes"]==chunk.size() && !chunk.empty() && chunk.size()<=4096,"Journal offsets and chunks must be contiguous and bounded");bytes+=chunk;++events;
    }
    require(events<=82 && channels[0].size()+channels[1].size()<=65536,"One operation must bound durable retained output and event count");
    return {channels[0],channels[1]};
}
std::pair<std::string,std::string> full_output(PersistenceService& store,const std::string& operation) {
    std::string channels[2];
    for(int channel=0;channel<2;++channel){std::uint64_t offset=0;const auto name=channel?"stderr":"stdout";for(;;){const auto page=store.read_process_output(operation,name,offset,262144).get();require(page.artifact.state=="complete"&&page.channel==name&&page.offset==offset&&page.total_bytes==(channel?page.artifact.stderr_bytes:page.artifact.stdout_bytes),"Full process output artifact must expose stable paginated metadata");channels[channel]+=page.bytes;offset+=page.bytes.size();if(offset==page.total_bytes)break;require(!page.bytes.empty(),"Full process output page must advance its offset");}}
    return {std::move(channels[0]),std::move(channels[1])};
}
struct Task {
    std::stop_source stop;std::future<std::string> result;
    Task(ProcessExecutor& executor,std::string id,std::string args,std::string run="run",std::int64_t expiry=0,bool background=false)
        :result(std::async(std::launch::async,[this,&executor,id=std::move(id),args=std::move(args),run=std::move(run),expiry,background]{return executor.invoke(id,run,args,expiry?expiry:now()+600000,stop.get_token(),{},background);})) {}
    ~Task(){stop.request_stop();if(result.valid())result.wait();}
};
Operation proposed(PersistenceService& store,const std::string& id) {
    const auto deadline=std::chrono::steady_clock::now()+5s;
    while(std::chrono::steady_clock::now()<deadline){try{const auto p=store.operation(id).get();require(p.state==OperationState::awaiting_approval,"Command must await actual approval");return p;}catch(const NotFound&){std::this_thread::sleep_for(10ms);}}
    throw std::runtime_error("Process approval proposal deadline");
}
std::string args(const std::string& mode,const std::string& marker,const std::string& workdir=".",bool background=false) {
    return Json{{"profile","fixture"},{"arguments",Json::array({mode,marker})},{"workdir",workdir},{"background",background}}.dump();
}
void owner(PersistenceService& store,const std::string& run="run",const std::string& session="session"){
    store.create_session(session,"Actual approved process contract").get();store.start_prompt_run(run,session,R"({"content":"actual native process fixture"})").get();store.transition(run,RunState::queued,RunState::running).get();
}
}
int main(int argc,char** argv){const bool background_only=argc==11&&std::string(argv[10])=="--background-only";if(argc!=10&&!background_only)return 2;try{
    const auto started=std::chrono::steady_clock::now();
    const auto phase=[&](const char* name){std::cerr<<"[process-contract] phase="<<name<<" elapsed_ms="<<std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now()-started).count()<<'\n'<<std::flush;};
    phase("workspace-setup");
    const auto root=std::filesystem::u8path(argv[3]);const std::vector<std::string> imports{argv[4],argv[5]};
    const std::vector<ProcessProfile> profiles{{"fixture",argv[1],1,{argv[2]},10s}};WorkspaceTools workspace(root.string());
    std::filesystem::create_directory(root/"sub");std::filesystem::create_directories(root/".config");std::filesystem::create_directories(root/"sub"/".config");const auto database=(root.parent_path()/"process-state.sqlite").string();
    {
        phase("repository-open");
        PersistenceService store(database,imports);owner(store);ProcessExecutor executor(store,workspace,root.string(),profiles);
        phase("background-nonzero-exit");
        owner(store,"exit-run","exit-session");
        Task exit_task(executor,"exit-job",args("bytes","exit.txt",".",true),"exit-run",0,true);
        proposed(store,"exit-job");
        store.decide_operation("exit-job",OperationDecision::allow,"actual-fixture-controller").get();
        const auto job=Json::parse(exit_task.result.get());
        const auto observed=Json::parse(executor.wait("exit-run",Json{{"job_id",job.at("job_id")},{"timeout_ms",5000}}.dump()));
        require(observed.at("state")=="succeeded"&&observed.at("result").at("exit_code")==7&&
                observed.at("result").at("process_tree_retired")==true,
                "A nonzero background exit must settle and retain the real status");
        executor.join_run("exit-run");
        store.transition("exit-run",RunState::running,RunState::completed).get();
        if(background_only)return 0;
        phase("request-validation");
        rejects<ToolAccessDenied>([&]{ProcessExecutor foreign(store,workspace,(root/"sub").string(),profiles);});
        phase("aliased-root-approval");
        {
            ProcessExecutor aliased(store,workspace,root.string()+"\\.",profiles);
            Task approved_alias(aliased,"approved-alias",args("normal","approved-alias.txt"));
            proposed(store,"approved-alias");
            require(!std::filesystem::exists(root/"approved-alias.txt"),"An equivalent root alias cannot bypass process approval");
            store.decide_operation("approved-alias",OperationDecision::allow,"actual-fixture-controller").get();
            const auto alias_result=Json::parse(approved_alias.result.get());
            require(alias_result["exit_code"]==0&&file(root/"approved-alias.txt")=="actual child effect"&&store.operation("approved-alias").get().state==OperationState::succeeded,"An approved equivalent root alias must execute in the bound native workspace");
        }
        phase("request-validation");
        const auto definition=Json::parse(executor.definition().input_schema_json);require(definition["properties"]["profile"]["enum"]==Json::array({"fixture"}),"Model schema must expose registered IDs only");
        require(definition["properties"]["timeout_ms"]["maximum"]==10000,"Model timeout schema must use the registered profile limit");
        require(definition["properties"]["arguments"].contains("description")&&definition["properties"]["arguments"]["description"].get<std::string>().find("Do not repeat the profile's executable")!=std::string::npos,"Literal argument contract must explain the backend-prepended executable");
        {const auto name=std::filesystem::u8path(argv[1]).filename().u8string();const std::string public_name(reinterpret_cast<const char*>(name.data()),name.size());require(executor.definition().description.find("executable_name="+public_name)!=std::string::npos&&executor.definition().description.find(argv[1])==std::string::npos,"Model must see the registered executable filename without its private path");}
        require(executor.definition().description.find("fixture: max_timeout_ms=10000, approval=required")!=std::string::npos,"Model must see its profile's actual timeout and approval policy");
        {auto mixed=profiles;auto shorter=profiles.front();shorter.id="shorter";shorter.max_timeout=5s;shorter.auto_approve=true;mixed.push_back(shorter);ProcessExecutor varied(store,workspace,root.string(),mixed);
            require(Json::parse(varied.definition().input_schema_json)["properties"]["timeout_ms"]["maximum"]==10000&&varied.definition().description.find("shorter: max_timeout_ms=5000, approval=preauthorized")!=std::string::npos,"Mixed profiles must advertise their separate limits without inventing a larger budget");}
        for(const auto source:{R"({"profile":"unknown","arguments":[]})",R"({"profile":"fixture","arguments":[],"executable":"spoof"})",R"({"profile":"fixture","arguments":[],"environment":{"SECRET":"spoof"}})",R"({"profile":"fixture","profile":"fixture","arguments":[]})",R"({"profile":"fixture","arguments":[],"timeout_ms":10001})"})
            rejects<std::invalid_argument>([&]{executor.invoke("invalid","run",source,now()+600000);});
        rejects<ToolAccessDenied>([&]{executor.invoke("invalid","run",args("normal","escape.txt",".."),now()+600000);});rejects<NotFound>([&]{store.operation("invalid").get();});
        for(const auto* directory:{".config","./.CONFIG",".config.",".config ","sub/.config"}){
            rejects<ToolAccessDenied>([&]{executor.invoke("private-workdir","run",args("normal","private-effect.txt",directory),now()+600000);});
            rejects<NotFound>([&]{store.operation("private-workdir").get();});
        }
        require(!std::filesystem::exists(root/".config"/"private-effect.txt")&&!std::filesystem::exists(root/"sub"/".config"/"private-effect.txt"),"Private workdir rejection cannot propose or dispatch a process effect");
        phase("approval-denial");
        Task denied(executor,"denied",args("normal","denied.txt"));proposed(store,"denied");store.decide_operation("denied",OperationDecision::deny,"actual-fixture-controller").get();rejects<PermissionDenied>([&]{denied.result.get();});require(!std::filesystem::exists(root/"denied.txt"),"Denied command must not run effect");
        phase("approval-cancellation");
        Task cancelled(executor,"cancelled",args("normal","cancelled.txt"));proposed(store,"cancelled");cancelled.stop.request_stop();rejects<PermissionCancelled>([&]{cancelled.result.get();});require(!std::filesystem::exists(root/"cancelled.txt"),"Cancelled approval must not run effect");
        phase("approval-expiry");
        Task expired(executor,"expired",args("normal","expired.txt"),"run",now()+1000);proposed(store,"expired");rejects<PermissionExpired>([&]{expired.result.get();});require(!std::filesystem::exists(root/"expired.txt") && store.operation("expired").get().state==OperationState::expired,"Actual expiry must stop dispatch");
        phase("stale-directory");
        Task stale(executor,"stale",args("normal","stale.txt","sub"));proposed(store,"stale");std::filesystem::rename(root/"sub",root/"old-sub");std::filesystem::create_directory(root/"sub");store.decide_operation("stale",OperationDecision::allow,"actual-fixture-controller").get();rejects<ProcessBeforeDispatchError>([&]{stale.result.get();});require(store.operation("stale").get().state==OperationState::failed && !std::filesystem::exists(root/"sub/stale.txt") && !std::filesystem::exists(root/"old-sub/stale.txt"),"Directory replacement after approval must preserve no-dispatch outcome");
        phase("approved-dispatch");
        Task allowed(executor,"allowed",args("normal","allowed.txt","sub"));const auto proposal=proposed(store,"allowed");const auto payload=Json::parse(proposal.spec.arguments_json);
        require(payload["profile_id"]=="fixture" && payload["profile_revision"]==1 && payload["executable"]==argv[1] && payload["arguments"]==Json::array({argv[2],"normal","allowed.txt"}) && payload["workdir"]=="sub" && !payload["directory_id"].get<std::string>().empty() && proposal.spec.resources==std::vector<std::string>{"process-profile:fixture"},"Proposal must retain exact command, identity and stable profile resource");
        require(!std::filesystem::exists(root/"sub/allowed.txt"),"Awaiting command must not execute");store.decide_operation("allowed",OperationDecision::allow,"actual-fixture-controller").get();const auto result=Json::parse(allowed.result.get());
        require(result["exit_code"]==0 && result["termination"]=="exited" && result["process_tree_retired"]==true && result["independently_verified"]==false && file(root/"sub/allowed.txt")=="actual child effect","Approved command must return actual result without claiming independent effect verification");
        require(Json::parse(result["stdout"]["data"].get<std::string>())["inherited"]==false && store.operation("allowed").get().state==OperationState::succeeded,"Actual output and successful journal required");
        require(output(store,"allowed")==std::pair{result["stdout"]["data"].get<std::string>(),result["stderr"]["data"].get<std::string>()},"Durable channels must equal actual observed output bytes");
        rejects<Conflict>([&]{executor.invoke("allowed","run",args("normal","duplicate.txt"),now()+600000);});require(!std::filesystem::exists(root/"duplicate.txt"),"Duplicate operation must not dispatch again");
        phase("trusted-module-path-policy");
        const auto module_one=root/"module one",module_two=root/"module-two";std::filesystem::create_directory(module_one);std::filesystem::create_directory(module_two);
        auto configured=profiles;configured.front().powershell_module_paths={module_one.string(),module_two.string()};
        configured.front().path_extensions={module_one.string(),module_two.string()};
        ProcessExecutor module_executor(store,workspace,root.string(),configured);
        const auto module_path=module_one.string()+";"+module_two.string();
        require(module_executor.definition().input_schema_json.find(module_path)==std::string::npos,"Trusted module directories must not become model-selected parameters");
        auto injected=Json::parse(args("module-path","injected-module.txt"));injected["powershell_module_paths"]=Json::array({module_two.string()});
        rejects<std::invalid_argument>([&]{module_executor.invoke("injected-module","run",injected.dump(),now()+600000);});rejects<NotFound>([&]{store.operation("injected-module").get();});
        injected.erase("powershell_module_paths");injected["path_extensions"]=Json::array({module_one.string()});
        rejects<std::invalid_argument>([&]{module_executor.invoke("injected-path","run",injected.dump(),now()+600000);});
        rejects<NotFound>([&]{store.operation("injected-path").get();});
        Task module_task(module_executor,"module-bound",args("module-path","module-bound.txt"));const auto module_proposal=proposed(store,"module-bound");const auto module_payload=Json::parse(module_proposal.spec.arguments_json);
        require(module_payload.at("path_extensions")==configured.front().path_extensions,"Approval must bind additional tool directories in order");
        require(module_payload.at("environment")==Json::array({{{"name","PSModulePath"},{"value",module_path}}})&&!std::filesystem::exists(root/"module-bound.txt"),"Approval must bind the exact backend-selected module order before dispatch");
        store.decide_operation("module-bound",OperationDecision::allow,"actual-fixture-controller").get();const auto module_result=Json::parse(module_task.result.get());
        require(module_result["exit_code"]==0&&Json::parse(module_result["stdout"]["data"].get<std::string>())["modulePath"]==module_path&&file(root/"module-bound.txt")==Json(module_path).dump(),"Actual approved child must receive and observe the selected module path");
        require(store.operation("module-bound").get().state==OperationState::succeeded,"Actual module-path result must retain its successful journal");
        require(Json::parse(module_result.at("stdout").at("data").get<std::string>()).at("appended")==true,
                "The real child PATH must retain the inherited prefix followed by trusted directories");
        Task ordinary_module(executor,"module-default",args("module-path","module-default.txt"));const auto default_proposal=proposed(store,"module-default");require(Json::parse(default_proposal.spec.arguments_json).at("environment").empty(),"Unconfigured profiles must keep their existing environment behavior");
        store.decide_operation("module-default",OperationDecision::allow,"actual-fixture-controller").get();const auto default_result=Json::parse(ordinary_module.result.get());require(default_result["exit_code"]==0&&Json::parse(default_result["stdout"]["data"].get<std::string>())["modulePath"].is_null(),"Ordinary child must not receive an injected module path");
        phase("xlang3-workspace-import-path");
        std::filesystem::create_directories(root/".xlang3-site");
        {std::ofstream module(root/".xlang3-site"/"xmind_process_probe.py");module<<"VALUE = 'xlang3-workspace-package-visible'\n";require(bool(module),"xlang3 package-path fixture must be created");}
        ProcessProfile xlang_profile{"xlang3",argv[7],1,{"-c"},10s};xlang_profile.xlang3_library=argv[5];
        ProcessExecutor xlang_executor(store,workspace,root.string(),{xlang_profile});
        const auto site_file=(std::filesystem::u8path(argv[5])/L"site.py").generic_string();
        const auto xlang_request=Json{{"profile","xlang3"},{"arguments",Json::array({"import os, site, xmind_process_probe; assert os.path.normcase(os.path.realpath(site.__file__)) == os.path.normcase(os.path.realpath("+Json(site_file).dump()+")); print(xmind_process_probe.VALUE)"})},{"workdir","."}}.dump();
        Task xlang_task(xlang_executor,"xlang3-import-path",xlang_request);const auto xlang_record=proposed(store,"xlang3-import-path");const auto xlang_payload=Json::parse(xlang_record.spec.arguments_json);
        require(xlang_payload["arguments"][0]=="-B"&&xlang_payload["arguments"][1]=="-c","xlang3 executions must disable writes into the paired runtime package");
        Json xlang_environment=Json::object();for(const auto& entry:xlang_payload.at("environment")){const auto name=entry.at("name").get<std::string>();require(!xlang_environment.contains(name),"Approved child environment cannot contain duplicate names");xlang_environment[name]=entry.at("value");}
        require(xlang_environment.size()==3&&xlang_environment.contains("PYTHONPATH")&&xlang_environment.value("XLANG3_PYTHON_LIB","")==argv[5]&&xlang_environment.value("PYTHONDONTWRITEBYTECODE","")=="1","Approved xlang3 process proposal must bind its workspace import path, pure library and inherited bytecode policy");
        const auto xlang_path=xlang_environment.at("PYTHONPATH").get<std::string>();
        require(xlang_path.find(".xlang3-site")!=std::string::npos&&xlang_path.find("modules")!=std::string::npos,"Approved xlang3 process proposal must bind the paired runtime and workspace package search paths");
        store.decide_operation("xlang3-import-path",OperationDecision::allow,"actual-fixture-controller").get();
        const auto xlang_result=Json::parse(xlang_task.result.get());require(xlang_result["exit_code"]==0&&xlang_result["stdout"]["data"]=="xlang3-workspace-package-visible\r\n"&&store.operation("xlang3-import-path").get().state==OperationState::succeeded, ("Paired xlang3 process must import a pure-Python dependency from the workspace target: "+xlang_result.dump()).c_str());
        require(!std::filesystem::exists(root/".xlang3-site"/"__pycache__"),"xlang3 process runs must not create bytecode in the workspace package target");
        ProcessExecutor installer(store,workspace,root.string(),{{"xlang3",argv[7],1,{},10s}});
        const std::vector<Json> unsafe_installs{Json::array({"-m","pip","install","pytest"}),Json::array({"-m","pip","install","--prefix",".xlang3-site","pytest"}),Json::array({"-m","pip","install","--user","pytest"}),Json::array({"-m","pip","install","--target","../outside","pytest"}),Json::array({"-m","pip","install","--target","C:/outside","pytest"})};
        for(std::size_t index=0;index<unsafe_installs.size();++index){const auto id="unsafe-pip-install-"+std::to_string(index);const auto request=Json{{"profile","xlang3"},{"arguments",unsafe_installs[index]}}.dump();rejects<ToolAccessDenied>([&]{installer.invoke(id,"run",request,now()+600000);});rejects<NotFound>([&]{store.operation(id).get();});}
        phase("trusted-process-profile");
        ProcessExecutor trusted_executor(store,workspace,root.string(),{{"trusted-fixture",argv[1],1,{argv[2]},10s,{},true}});
        const auto trusted_arguments=Json{{"profile","trusted-fixture"},{"arguments",Json::array({"normal","trusted-approved.txt"})},{"workdir","."}}.dump();
        AgentProcessToolHost& trusted_host=trusted_executor;
        const AgentProcessInvocation trusted_invocation{1,"trusted-approved","run",workspace.identity(),1,workspace.identity(),trusted_arguments,now()+600000,false};
        const auto trusted_result=Json::parse(trusted_host.invoke(trusted_invocation));
        const auto trusted_operation=store.operation("trusted-approved").get();
        require(trusted_result["exit_code"]==0&&file(root/"trusted-approved.txt")=="actual child effect"&&trusted_operation.state==OperationState::succeeded&&trusted_operation.decision_actor=="trusted-process-profile:trusted-fixture","A root run without a membership snapshot must execute its explicitly trusted primary-folder process once and durably record the grant");
        ProcessExecutor ordinary_executor(store,workspace,root.string(),profiles);
        Task ordinary_after_trust(ordinary_executor,"ordinary-after-trust",args("normal","ordinary-after-trust.txt"));proposed(store,"ordinary-after-trust");store.decide_operation("ordinary-after-trust",OperationDecision::deny,"actual-fixture-controller").get();rejects<PermissionDenied>([&]{ordinary_after_trust.result.get();});
        phase("attached-workspace-dispatch");
        const auto attached_root=root/"attached";std::filesystem::create_directories(attached_root);WorkspaceTools attached_tools(attached_root.string());
        WorkspaceToolSet membership(workspace.identity(),2,{{workspace.identity(),workspace.root_path()},{attached_tools.identity(),attached_tools.root_path()}});
        store.append_event("run","agent.workspace_membership",Json{{"workspace_id",membership.workspace_id()},{"revision",membership.revision()},{"primary_folder_id",workspace.identity()},{"folders",Json::array({{{"folder_id",workspace.identity()},{"root",workspace.root_path()}},{{"folder_id",attached_tools.identity()},{"root",attached_tools.root_path()}}})},{"snapshot","run_admission"}}.dump()).get();
        auto attached_request=Json::parse(args("normal","attached-effect.txt"));attached_request["folder_id"]=attached_tools.identity();
        const auto attached_invocation=[&](const std::string& operation,const std::string& arguments,const std::string& folder){return AgentProcessInvocation{1,operation,"run",membership.workspace_id(),membership.revision(),folder,arguments,now()+600000,false};};
        auto stale_revision=attached_invocation("attached-stale-revision",args("normal","unauthorized.txt"),attached_tools.identity());--stale_revision.workspace_revision;
        rejects<ToolAccessDenied>([&]{executor.invoke(stale_revision);});
        auto expired_invocation=attached_invocation("attached-expired",args("normal","unauthorized.txt"),attached_tools.identity());expired_invocation.expires_unix_ms=now()-1;
        rejects<std::invalid_argument>([&]{executor.invoke(expired_invocation);});
        auto empty_operation=attached_invocation("",args("normal","unauthorized.txt"),attached_tools.identity());
        rejects<std::invalid_argument>([&]{executor.invoke(empty_operation);});
        rejects<ToolAccessDenied>([&]{executor.invoke(attached_invocation("attached-missing-folder",args("normal","unauthorized.txt"),attached_tools.identity()));});
        rejects<ToolAccessDenied>([&]{executor.invoke(attached_invocation("attached-wrong-folder",(Json{{"profile","fixture"},{"arguments",Json::array({"normal","unauthorized.txt"})},{"folder_id",workspace.identity()}}).dump(),attached_tools.identity()));});
        rejects<NotFound>([&]{store.operation("attached-stale-revision").get();});rejects<NotFound>([&]{store.operation("attached-expired").get();});rejects<NotFound>([&]{store.operation("attached-missing-folder").get();});rejects<NotFound>([&]{store.operation("attached-wrong-folder").get();});
        auto attached_future=std::async(std::launch::async,[&]{return executor.invoke(attached_invocation("attached-allowed",attached_request.dump(),attached_tools.identity()));});
        const auto attached_proposal=proposed(store,"attached-allowed");const auto attached_payload=Json::parse(attached_proposal.spec.arguments_json);
        require(attached_proposal.spec.workspace==membership.workspace_id()&&attached_payload["workspace_id"]==membership.workspace_id()&&attached_payload["workspace_revision"]==2&&attached_payload["folder_id"]==attached_tools.identity()&&attached_payload["target_workspace_id"]==attached_tools.identity()&&attached_payload["workdir"]==".","Attached process approval must capture the exact admitted workspace and folder revision");
        require(!std::filesystem::exists(attached_root/"attached-effect.txt"),"Attached process must await approval");store.decide_operation("attached-allowed",OperationDecision::allow,"actual-fixture-controller").get();
        const auto attached_result=Json::parse(attached_future.get());require(attached_result["exit_code"]==0&&attached_result["process_tree_retired"]==true&&file(attached_root/"attached-effect.txt")=="actual child effect"&&!std::filesystem::exists(root/"attached-effect.txt")&&store.operation("attached-allowed").get().state==OperationState::succeeded,"Approved process must execute only in the explicitly selected attached folder");
        phase("powershell-argument-description");
        {
            constexpr auto private_operand="PRIVATE-FIXTURE-PREFIX-OPERAND";
            ProcessExecutor hints(store,workspace,root.string(),{
                {"shell-alias",argv[6],1,{"-nOlOgO","-NoProfile","-nOnInTeRaCtIvE","-cOmMaNd"},10s},
                {"command-only",argv[6],1,{"-Command"},10s},
                {"powershell",argv[1],1,{"-Command"},10s},
                {"file-shell",argv[6],1,{"-NoProfile","-File",private_operand},10s},
                {"prefilled-shell",argv[6],1,{"-Command",private_operand},10s},
                {"operand-shell",argv[6],1,{"-ExecutionPolicy",private_operand,"-Command"},10s},
                {"encoded-shell",argv[6],1,{"-EncodedCommand",private_operand},10s},
                {"duplicate-switch",argv[6],1,{"-NoProfile","-NoProfile","-Command"},10s},
                {"unbound-shell",argv[6],1,{},10s}
            });
            const auto tool=hints.definition();
            const auto has_script_slot=[&](const std::string& id){
                const auto start=tool.description.find(" "+id+": ");
                require(start!=std::string::npos,"The registered profile entry must be visible");
                const auto end=tool.description.find(';',start);
                require(end!=std::string::npos,"The profile entry must have a boundary");
                return tool.description.substr(start,end-start).find("one complete PowerShell script as arguments[0]")!=std::string::npos;
            };
            require(has_script_slot("shell-alias")&&has_script_slot("command-only"),"Recognize the exact PowerShell command slot for registered aliases");
            for(const auto* id:{"powershell","file-shell","prefilled-shell","operand-shell","encoded-shell","duplicate-switch","unbound-shell"})
                require(!has_script_slot(id),"An unverified script slot must not receive a PowerShell script hint");
            require(tool.description.find(private_operand)==std::string::npos&&tool.input_schema_json.find(private_operand)==std::string::npos&&
                    tool.description.find(argv[6])==std::string::npos,
                    "The tool definition must keep prefix operands and executable paths private");
        }
        phase("cmake-argument-description");
        {
            const auto check_guidance=[&](std::vector<ProcessProfile> profiles,bool expect_cmake,bool expect_ctest){
                ProcessExecutor hints(store,workspace,root.string(),std::move(profiles));
                const auto full=hints.definition().description;
                const auto compact=hints.compact_coding_definition().description;
                for(const auto* help:{&full,&compact}){
                    require(help->find("set workdir to that project directory")!=std::string::npos&&
                            help->find("Zero tests discovered is not a pass")!=std::string::npos,
                            "Process guidance must preserve project scope and require real test results");
                }
                require((full.find("Use the cmake profile for CMake projects")!=std::string::npos)==expect_cmake&&
                        (full.find("['-S','.','-B','<build-dir>']")!=std::string::npos)==expect_cmake&&
                        (full.find("['--build','<build-dir>','--config','<configuration>']")!=std::string::npos)==expect_cmake&&
                        (compact.find("For CMake projects, use cmake")!=std::string::npos)==expect_cmake,
                        "CMake guidance requires the stock ID, canonical executable, and no fixed arguments");
                require((full.find("Use the ctest profile for suites registered with CTest")!=std::string::npos)==expect_ctest&&
                        (full.find("--test-dir")!=std::string::npos)==expect_ctest&&
                        (compact.find("Use ctest for CTest suites")!=std::string::npos)==expect_ctest&&
                        (compact.find("--test-dir")!=std::string::npos)==expect_ctest&&
                        (compact.find("Verify counts from CTest output")!=std::string::npos)==expect_ctest&&
                        (full.find("Verify counts from CTest output")!=std::string::npos)==expect_ctest,
                        "CTest guidance requires the stock ID, canonical executable, and no fixed arguments");
            };
            check_guidance({{"cmake",argv[8],1,{},10s},{"ctest",argv[8],1,{},10s}},true,false);
            check_guidance({{"cmake",argv[9],1,{},10s},{"ctest",argv[9],1,{},10s}},false,true);
            check_guidance({{"configure-alias",argv[8],1,{},10s},{"test-alias",argv[9],1,{},10s}},false,false);
            check_guidance({{"cmake",argv[8],1,{"--version"},10s},{"ctest",argv[9],1,{"--version"},10s}},false,false);
        }
        phase("cmake-process-environment");
        {
            const auto probe=root/"cmake-process-env.cmake";
            {
                std::ofstream script(probe,std::ios::binary);
                script<<R"cmake(file(WRITE "${CMAKE_CURRENT_LIST_DIR}/${probe_output}" "$ENV{MSBUILDDISABLENODEREUSE}")
)cmake";
                require(bool(script),"CMake environment probe must be written");
            }
            ProcessExecutor cmake_executor(store,workspace,root.string(),
                {{"cmake",argv[8],1,{},10s},{"configure-alias",argv[8],1,{},10s}});
            const auto check_environment=[&](const std::string& profile,const std::string& id,const Json& expected_environment,
                const std::string& expected_value){
                const auto output_path=id+".txt";
                const auto arguments=Json::array({"-Dprobe_output="+output_path,"-P",probe.filename().string()});
                const auto request=Json{{"profile",profile},{"arguments",arguments},{"workdir","."}}.dump();
                Task task(cmake_executor,id,request);
                const auto proposal=proposed(store,id);
                const auto approved=Json::parse(proposal.spec.arguments_json);
                require(approved.at("environment")==expected_environment,
                        "Reviewed CMake environment must match the owned process node reuse policy");
                require(approved.at("arguments")==arguments&&approved.at("workdir")=="."&&
                        approved.at("timeout_ms")==10000&&!std::filesystem::exists(root/output_path),
                        "CMake must preserve the reviewed command and budget and await controller approval");
                store.decide_operation(id,OperationDecision::allow,"actual-fixture-controller").get();
                const auto result=Json::parse(task.result.get());
                require(result.at("exit_code")==0&&result.at("termination")=="exited"&&
                        result.at("process_tree_retired")==true&&store.operation(id).get().state==OperationState::succeeded&&
                        std::filesystem::is_regular_file(root/output_path)&&file(root/output_path)==expected_value,
                        "The actual CMake child must receive only the environment bound to its reviewed profile");
            };
            check_environment("cmake","cmake-no-node-reuse",
                Json::array({{{"name","MSBUILDDISABLENODEREUSE"},{"value","1"}}}),"1");
            check_environment("configure-alias","cmake-profile-alias",
                Json::array({{{"name","MSBUILDDISABLENODEREUSE"},{"value","1"}}}),"1");
        }
        phase("approved-powershell-shell");
        const auto shell_effect=root/"powershell-shell-effect.txt";
        wchar_t windows_directory[32768]{};const auto windows_length=GetWindowsDirectoryW(windows_directory,static_cast<UINT>(std::size(windows_directory)));
        require(windows_length&&windows_length<std::size(windows_directory),"Actual system directory is required for shell environment verification");
        const auto system_drive=std::filesystem::path(std::wstring(windows_directory,windows_length)).root_name().string();
        if(!SetEnvironmentVariableW(L"XMIND_PROCESS_SECRET_SENTINEL",L"must-not-reach-child"))throw std::runtime_error("Cannot set process-environment isolation fixture");
        const auto shell_script="[IO.File]::WriteAllText('"+shell_effect.string()+"','actual approved shell effect'); [Console]::Out.Write(\"$([bool]$env:PATH)|$([bool]$env:XMIND_PROCESS_SECRET_SENTINEL)|$env:SystemDrive|$([Environment]::ExpandEnvironmentVariables('%SystemDrive%\\ProgramData'))|\"); node --version";
        ProcessExecutor shell_executor(store,workspace,root.string(),{{"powershell",argv[6],1,{"-NoLogo","-NoProfile","-NonInteractive","-Command"},10s}});
        phase("block-cpython-launches");
        const std::vector<std::string> blocked_scripts{"python.exe -m pip install pytest; python.exe -m pytest -q","& 'C:\\Python314\\python.exe' -m pytest -q","py -3.14 -m pip install pytest"};
        for(std::size_t i=0;i<blocked_scripts.size();++i) {
            const auto& script=blocked_scripts[i];const auto blocked_id="blocked-cpython-"+std::to_string(i);
            const auto request=Json{{"profile","powershell"},{"arguments",Json::array({"-NoLogo","-NoProfile","-NonInteractive","-Command",script})},{"workdir","."}}.dump();
            rejects<ToolAccessDenied>([&]{shell_executor.invoke(blocked_id,"run",request,now()+600000);});
            rejects<NotFound>([&]{store.operation(blocked_id).get();});
        }
        const auto direct_python=root/"python.exe";std::filesystem::copy_file(argv[1],direct_python);
        ProcessExecutor direct_python_executor(store,workspace,root.string(),{{"direct-python",direct_python.string(),1,{},10s}});
        const auto direct_request=Json{{"profile","direct-python"},{"arguments",Json::array()},{"workdir","."}}.dump();
        rejects<ToolAccessDenied>([&]{direct_python_executor.invoke("blocked-direct-cpython","run",direct_request,now()+600000);});
        rejects<NotFound>([&]{store.operation("blocked-direct-cpython").get();});
        const auto shell_request=Json{{"profile","powershell"},{"arguments",Json::array({shell_script})},{"workdir","."}}.dump();
        Task shell(shell_executor,"powershell-shell",shell_request);const auto shell_proposal=proposed(store,"powershell-shell");const auto shell_payload=Json::parse(shell_proposal.spec.arguments_json);
        require(shell_payload["profile_id"]=="powershell"&&shell_payload["executable"]==argv[6]&&shell_payload["arguments"]==Json::array({"-NoLogo","-NoProfile","-NonInteractive","-Command",shell_script})&&shell_payload["workdir"]==".","Shell approval must bind the trusted PowerShell executable, fixed parser flags and exact reviewed command text");
        require(!std::filesystem::exists(shell_effect),"A shell command must not execute before approval");store.decide_operation("powershell-shell",OperationDecision::allow,"actual-fixture-controller").get();
        const auto shell_result=Json::parse(shell.result.get());SetEnvironmentVariableW(L"XMIND_PROCESS_SECRET_SENTINEL",nullptr);const auto shell_output=shell_result["stdout"]["data"].get<std::string>();const auto expected_shell_prefix="True|False|"+system_drive+"|"+system_drive+"\\ProgramData|v";require(shell_result["exit_code"]==0&&shell_result["termination"]=="exited"&&shell_output.starts_with(expected_shell_prefix)&&file(shell_effect)=="actual approved shell effect"&&store.operation("powershell-shell").get().state==OperationState::succeeded,"Approved PowerShell must expand the actual SystemDrive and resolve node while excluding unrelated secret environment variables");
        require(output(store,"powershell-shell")==std::pair{shell_result["stdout"]["data"].get<std::string>(),shell_result["stderr"]["data"].get<std::string>()},"PowerShell result channels must be durably journalled");
        phase("binary-output");
        Task binary(executor,"binary",args("bytes","unused.txt"));proposed(store,"binary");store.decide_operation("binary",OperationDecision::allow,"actual-fixture-controller").get();const auto bytes=Json::parse(binary.result.get());
        require(bytes["exit_code"]==7 && bytes["stdout"]["encoding"]=="hex" && bytes["stdout"]["data"]=="ff00fe0a" && bytes["stderr"]["data"]=="800d00" && store.operation("binary").get().state==OperationState::succeeded,"Nonzero exit and invalid raw bytes must be explicitly encoded and journalled");
        require(output(store,"binary")==std::pair{std::string("\xff\0\xfe\n",4),std::string("\x80\r\0",3)},"Durable replay must preserve invalid UTF-8 and NUL bytes");
        phase("streamed-output");
        Task streamed(executor,"streamed",args("stream-wait","streamed.txt"));proposed(store,"streamed");store.decide_operation("streamed",OperationDecision::allow,"actual-fixture-controller").get();
        const auto streaming_deadline=std::chrono::steady_clock::now()+5s;
        while(output(store,"streamed").first.empty() && std::chrono::steady_clock::now()<streaming_deadline)std::this_thread::sleep_for(10ms);
        require(output(store,"streamed").first=="Actual streamed output 🌍\n" && streamed.result.wait_for(0ms)==std::future_status::timeout && store.operation("streamed").get().state==OperationState::executing,"Actual output must be journalled while the child remains running");
        const auto live_artifact=store.read_process_output("streamed","stdout",0,65536).get();require(live_artifact.artifact.state=="capturing"&&live_artifact.bytes=="Actual streamed output 🌍\n","Full-output pages must be readable while a process is still running");
        {std::ofstream acknowledge(root/"streamed.txt.ack");acknowledge<<"actual output observed before exit";require(bool(acknowledge),"Actual fixture acknowledgement must be written");}
        const auto streamed_result=Json::parse(streamed.result.get());require(output(store,"streamed").first==streamed_result["stdout"]["data"].get<std::string>(),"Final buffered output must be flushed before result acknowledgement");
        phase("background-process");owner(store,"background-run","background-session");
        Task background(executor,"background",args("stream-wait","background.txt",".",true),"background-run",0,true);proposed(store,"background");
        const auto background_proposal=store.operation("background").get();require(Json::parse(background_proposal.spec.arguments_json)["background"]==true,"Approval must bind the asynchronous execution mode");
        store.decide_operation("background",OperationDecision::allow,"actual-fixture-controller").get();const auto started_job=Json::parse(background.result.get());
        require(started_job["job_id"]=="background"&&started_job["state"]=="running"&&store.operation("background").get().state==OperationState::executing,"Background start must return while the exact process operation remains claimed");
        rejects<ToolAccessDenied>([&]{executor.wait("another-run",Json{{"job_id","background"}}.dump());});
        const auto early_wait=Json::parse(executor.wait("background-run",Json{{"job_id","background"},{"timeout_ms",10}}.dump()));require(early_wait["state"]=="running","Waiting must report a still-running owned job without releasing its profile resource");
        const auto background_deadline=std::chrono::steady_clock::now()+2s;while(!std::filesystem::exists(root/"background.txt")&&std::chrono::steady_clock::now()<background_deadline)std::this_thread::sleep_for(10ms);
        require(std::filesystem::exists(root/"background.txt"),"Background child must dispatch after approval");
        while(output(store,"background","background-run").first.empty()&&std::chrono::steady_clock::now()<background_deadline)std::this_thread::sleep_for(10ms);
        require(output(store,"background","background-run").first=="Actual streamed output 🌍\n","Background stdout must stream into the durable run journal");
        store.transition("background-run",RunState::running,RunState::failed,R"({"reason":"fixture_client_cancelled_run"})").get();
        {std::ofstream acknowledge(root/"background.txt.ack");acknowledge<<"actual background output observed";require(bool(acknowledge),"Background child acknowledgement must be written");}
        const auto joined=executor.join_run("background-run");require(joined.size()==1,"Run join must observe each actual background result once");
        const auto completed_job=Json::parse(joined.front());require(completed_job["state"]=="succeeded"&&completed_job["result"]["exit_code"]==0&&store.operation("background").get().state==OperationState::succeeded,"Wait/join must publish actual exit and output result");
        require(output(store,"background","background-run").first=="Actual streamed output 🌍\nActual final output\n","Owned process output must remain durably appendable after a client-cancelled run becomes terminal");
        require(executor.join_run("background-run").empty(),"Completed background operations must not replay from a second join");
        phase("persistent-service");owner(store,"service-run","service-session");
        ProcessExecutor service_executor(store,workspace,root.string(),{{"service-fixture",argv[1],1,{argv[2]},60s,{},true}});
        const auto too_short=Json{{"profile","service-fixture"},{"arguments",Json::array({"handle","persistent.txt","persistent.stop"})},{"background",true},{"persistent",true},{"timeout_ms",1000}}.dump();
        rejects<std::invalid_argument>([&]{service_executor.invoke("service-too-short","service-run",too_short,now()+600000,{}, {},true);});rejects<NotFound>([&]{store.operation("service-too-short").get();});
        const auto service_args=Json{{"profile","service-fixture"},{"arguments",Json::array({"handle","persistent.txt","persistent.stop"})},{"background",true},{"persistent",true}}.dump();
        const auto service_started=Json::parse(service_executor.invoke("persistent-service","service-run",service_args,now()+600000,{}, {},true));
        require(service_started["state"]=="running"&&service_started["persistent"]==true&&store.operation("persistent-service").get().state==OperationState::executing,"Persistent start must return while the backend owns the trusted service child");
        require(service_executor.join_run("service-run").empty(),"Final response must not join a persistent service");
        const auto service_root=store.complete_run("service-run",R"({"content":"Started the local service"})").get();require(service_root.state==RunState::completed&&store.operation("persistent-service").get().state==OperationState::executing,"Persistent service must remain owned after its agent response completes");
        store.start_prompt_run("service-stop-run","service-session",R"({"content":"inspect and stop the service"})").get();store.transition("service-stop-run",RunState::queued,RunState::running).get();Json startup;const auto startup_deadline=std::chrono::steady_clock::now()+5s;
        do{startup=Json::parse(service_executor.wait("service-stop-run",Json{{"job_id","persistent-service"},{"timeout_ms",100}}.dump()));if(startup.contains("stdout")&&startup["stdout"]["data"].get<std::string>().find("READY")!=std::string::npos)break;std::this_thread::sleep_for(10ms);}while(std::chrono::steady_clock::now()<startup_deadline);
        require(startup["state"]=="running"&&startup.contains("stdout")&&startup["stdout"]["data"].get<std::string>().find("READY")!=std::string::npos,"A later same-session run must inspect the live service startup output");
        const auto workspace_command=Json{{"profile","service-fixture"},{"arguments",Json::array({"normal","service-work.txt"})}}.dump();const auto workspace_result=Json::parse(service_executor.invoke("service-work","service-stop-run",workspace_command,now()+600000,{}, {},true));
        require(workspace_result["exit_code"]==0&&file(root/"service-work.txt")=="actual child effect","A live development service must not lock the process profile against ordinary workspace commands");
        rejects<ToolAccessDenied>([&]{service_executor.stop("background-run",Json{{"job_id","persistent-service"}}.dump());});
        const auto stopped=Json::parse(service_executor.stop("service-stop-run",Json{{"job_id","persistent-service"}}.dump()));
        require(stopped["state"]=="succeeded"&&stopped["result"]["service_stopped"]==true&&store.operation("persistent-service").get().state==OperationState::succeeded,"An exact same-session stop must observe the retired service process tree");
        require(!std::filesystem::exists(root/"persistent.txt"),"Stopped service fixture must not continue after its backend owner retires it");
        store.complete_run("service-stop-run",R"({"content":"Stopped the local service"})").get();
        phase("background-cancellation");const auto cancel_root=root.parent_path()/"cancel-workspace";std::filesystem::create_directory(cancel_root);WorkspaceTools cancel_workspace(cancel_root.string());ProcessExecutor cancel_executor(store,cancel_workspace,cancel_root.string(),{{"cancel-fixture",argv[1],1,{argv[2]},10s}});owner(store,"background-cancel-run","background-cancel-session");
        auto cancel_arguments=Json::parse(args("cancel-effect","background-cancel-effect.txt",".",true));cancel_arguments["profile"]="cancel-fixture";
        Task cancelled_background(cancel_executor,"background-cancel",cancel_arguments.dump(),"background-cancel-run",0,true);proposed(store,"background-cancel");store.decide_operation("background-cancel",OperationDecision::allow,"actual-fixture-controller").get();
        const auto cancel_started=Json::parse(cancelled_background.result.get());require(cancel_started["state"]=="running","Cancelled background work must first return its actual job identity");
        const auto cancel_deadline=std::chrono::steady_clock::now()+2s;while(!std::filesystem::exists(cancel_root/"background-cancel-effect.txt")&&std::chrono::steady_clock::now()<cancel_deadline)std::this_thread::sleep_for(10ms);
        require(std::filesystem::exists(cancel_root/"background-cancel-effect.txt"),"Cancellation fixture must record its real pre-cancel effect");cancelled_background.stop.request_stop();
        while(store.operation("background-cancel").get().state==OperationState::executing&&std::chrono::steady_clock::now()<cancel_deadline)std::this_thread::sleep_for(10ms);require(store.operation("background-cancel").get().state!=OperationState::executing,"Cancellation must durably retire the background process before its owner proceeds");
        const auto cancelled_job=Json::parse(cancel_executor.wait("background-cancel-run",Json{{"job_id",cancel_started["job_id"]}}.dump()));
        require(cancelled_job["state"]=="uncertain"&&cancelled_job["result"]["termination"]=="cancelled"&&cancelled_job["result"]["process_tree_retired"]==true&&store.operation("background-cancel").get().state==OperationState::uncertain,"Cancellation must retire the actual child and quarantine its unverified pre-cancel effects");
        store.transition("background-cancel-run",RunState::running,RunState::failed,R"({"reason":"fixture_owner_cancelled"})").get();
        phase("output-flood");
        Task flood(executor,"flood",args("flood","flood.txt"));proposed(store,"flood");store.decide_operation("flood",OperationDecision::allow,"actual-fixture-controller").get();const auto flooded=Json::parse(flood.result.get());const auto retained=output(store,"flood");
        require(flooded["stdout"]["byte_count"]==512*1024 && flooded["stderr"]["byte_count"]==512*1024 && flooded["truncated"]==true && retained.first.size()+retained.second.size()==65536,"Actual high-volume output must drain beyond the bounded durable capture");
        require(retained==std::pair{flooded["stdout"]["data"].get<std::string>(),flooded["stderr"]["data"].get<std::string>()},"Truncated replay must match the exact retained result channels");
        const auto complete=full_output(store,"flood");require(complete.first==std::string(512*1024,'o')&&complete.second==std::string(512*1024,'e'),"Complete output artifact must preserve all actual stdout and stderr beyond bounded events and model output");
        {
            phase("changed-executable");
            const auto copy=root/"changed-node.exe";std::filesystem::copy_file(std::filesystem::u8path(argv[1]),copy);
            ProcessExecutor bound(store,workspace,root.string(),{{"changed-fixture",copy.string(),1,{argv[2]},10s}});
            auto request=Json::parse(args("normal","changed-executable-effect.txt"));request["profile"]="changed-fixture";
            Task changed(bound,"changed-executable",request.dump());const auto pending=proposed(store,"changed-executable");require(!Json::parse(pending.spec.arguments_json)["executable_id"].get<std::string>().empty(),"Executable binding must be included in the reviewed proposal");
            {std::ofstream mutation(copy,std::ios::binary|std::ios::app);mutation<<"actual fixture binary mutation";require(bool(mutation),"Actual binary mutation must succeed while approval is pending");}
            store.decide_operation("changed-executable",OperationDecision::allow,"actual-fixture-controller").get();rejects<ProcessBeforeDispatchError>([&]{changed.result.get();});require(store.operation("changed-executable").get().state==OperationState::failed && !std::filesystem::exists(root/"changed-executable-effect.txt"),"Changed actual executable must not use an earlier grant");
        }
        phase("result-journal-fault");
        store.transition("run",RunState::running,RunState::completed).get();owner(store,"fault-run","fault-session");
        {XlangSqlite inject(database,imports);inject.execute("CREATE TRIGGER reject_process_success BEFORE UPDATE OF state ON operations WHEN NEW.id='storage-fault' AND NEW.state='succeeded' BEGIN SELECT RAISE(ABORT,'actual fixture process journal fault'); END");}
        Task fault(executor,"storage-fault",args("normal","fault.txt"),"fault-run");proposed(store,"storage-fault");store.decide_operation("storage-fault",OperationDecision::allow,"actual-fixture-controller").get();rejects<ProcessOutcomeUnrecorded>([&]{fault.result.get();});require(file(root/"fault.txt")=="actual child effect" && store.operation("storage-fault").get().state==OperationState::executing,"Actual effect must survive unrecorded result with claim retained");phase("result-fault-close");store.close();
    }
    {
        phase("restart-recovery");
        PersistenceService reopened(database,imports);require(reopened.operation("storage-fault").get().state==OperationState::uncertain && reopened.run("fault-run").get().state==RunState::failed && file(root/"fault.txt")=="actual child effect","Restart must quarantine effect and never replay/erase it");
        require(output(reopened,"binary")==std::pair{std::string("\xff\0\xfe\n",4),std::string("\x80\r\0",3)},"Output journal must survive actual SQLite close/reopen without byte loss");
        require(full_output(reopened,"flood")==std::pair{std::string(512*1024,'o'),std::string(512*1024,'e')},"Complete process artifact must survive SQLite close/reopen without truncation");
        phase("cross-workspace-quarantine");
        const auto other=root.parent_path()/"other-workspace";std::filesystem::create_directory(other);WorkspaceTools second(other.string());ProcessExecutor executor(reopened,second,other.string(),profiles);owner(reopened,"blocked-run","blocked-session");
        Task blocked(executor,"blocked",args("normal","blocked.txt"),"blocked-run");
        rejects<WorkspaceEffectUncertain>([&]{blocked.result.get();});
        const auto prevented=reopened.operation("blocked").get();
        require(prevented.state==OperationState::cancelled&&prevented.decision_actor.empty(),"Quarantined profile prompted for approval");
        require(!std::filesystem::exists(other/"blocked.txt"),"Stable profile resource must quarantine another workspace after uncertain dispatch");phase("recovery-close");reopened.close();
    }
    {
        phase("output-journal-fault");
        const auto directory=root.parent_path()/"output-fault";std::filesystem::create_directory(directory);const auto db=(root.parent_path()/"output-fault.sqlite").string();
        WorkspaceTools target(directory.string());PersistenceService store(db,imports);owner(store);ProcessExecutor executor(store,target,directory.string(),profiles);
        {XlangSqlite inject(db,imports);inject.execute("CREATE TRIGGER reject_process_output BEFORE INSERT ON events WHEN NEW.kind='process.output' BEGIN SELECT RAISE(ABORT,'actual fixture output journal fault'); END");}
        Task fault(executor,"output-fault",args("normal","effect.txt"));proposed(store,"output-fault");store.decide_operation("output-fault",OperationDecision::allow,"actual-fixture-controller").get();rejects<ProcessEffectUncertain>([&]{fault.result.get();});
        require(file(directory/"effect.txt")=="actual child effect" && store.operation("output-fault").get().state==OperationState::uncertain && output(store,"output-fault").first.empty(),"A real failed output journal must preserve actual effects and quarantine without fabricated output");phase("output-fault-close");store.close();
    }
    for(const auto mode:{"timeout","cancel"}) {
        phase(mode);
        const auto directory=root.parent_path()/mode;std::filesystem::create_directory(directory);WorkspaceTools workspace2(directory.string());PersistenceService store((root.parent_path()/(std::string(mode)+".sqlite")).string(),imports);owner(store);ProcessExecutor executor(store,workspace2,directory.string(),profiles);
        auto request=Json::parse(args(std::string(mode)=="timeout"?"tree":"cancel-effect","effect.txt"));if(std::string(mode)=="timeout")request["timeout_ms"]=1500;
        Task effect(executor,"interrupted",request.dump());proposed(store,"interrupted");store.decide_operation("interrupted",OperationDecision::allow,"actual-fixture-controller").get();
        if(std::string(mode)=="cancel"){const auto until=std::chrono::steady_clock::now()+5s;while(file(directory/"effect.txt")!="actual effect before cancellation" && std::chrono::steady_clock::now()<until)std::this_thread::sleep_for(10ms);require(file(directory/"effect.txt")=="actual effect before cancellation","Observe actual dispatch before cancelling");effect.stop.request_stop();}
        rejects<ProcessEffectUncertain>([&]{effect.result.get();});const auto operation=store.operation("interrupted").get();const auto result=Json::parse(operation.result_json);
        if(!(operation.state==OperationState::uncertain && result["termination"]==(std::string(mode)=="timeout"?"timed_out":"cancelled") && result["process_tree_retired"]==true && result["independently_verified"]==false))throw std::runtime_error("Interrupted process lifecycle evidence failed: state="+to_string(operation.state)+" result="+operation.result_json);
        if(std::string(mode)=="cancel")require(file(directory/"effect.txt")=="actual effect before cancellation","Cancellation must not claim rollback or remove effect");phase("interruption-close");store.close();
    }
    phase("complete");
    std::cout<<"Native process executor passed actual approved child effects, deny/cancel/expiry, exact profiles/arguments/workdir, trusted-profile grant audit, real PowerShell PATH inheritance with secret isolation, stale directory, explicit binary output/nonzero exit, duplicate rejection, real result-storage fault, uncertain restart and cross-workspace profile quarantine, timeout and post-effect cancellation. Shell discovery/semantics parity and model/server/editor integration remain separate.\n";return 0;
}catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}}

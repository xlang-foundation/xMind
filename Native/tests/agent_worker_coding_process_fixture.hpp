#include "agentflow/agent_worker_read_executor.hpp"
#include "agentflow/execution_platform.hpp"
#include "model_process_failure_feedback_fixture.hpp"
namespace worker_coding_process_fixture {
using namespace agentflow;using Json=nlohmann::json;using namespace std::chrono_literals;
inline void parent(PersistenceService& store,const std::shared_ptr<const BoundProcessExecutable>& image,const std::string& endpoint,const std::filesystem::path& folder,const std::vector<std::string>& imports){
    using worker_coding_fixture::check;using worker_coding_fixture::write;using worker_coding_fixture::bytes;
    const auto directory=folder/"coding-command";check(std::filesystem::create_directory(directory),"Production command worker needs a fresh workspace");const auto marker="CODING_COMMAND_"+std::to_string(std::random_device{}());write(directory/"input.txt",marker+"\n");write(directory/"AGENTS.md","CODING_COMMAND_GUIDANCE\n");
    AgentSettings settings;settings.provider={endpoint+"/coding_command","worker-rpc-fixture",Capability::supported,Capability::supported};settings.provider.output_limit=Capability::supported;settings.max_output_tokens=64;settings.workspace=directory.string();settings.approved_edits=true;settings.a2a_enabled=false;settings.run_timeout=20s;settings.credential=CredentialReference{"worker","rpc-model","provider:chat"};settings.provider_identity=ProviderExecutionIdentity{"worker-profile","controlled-route","openai",7};
    settings.planning.emplace();
    ProcessProfile profile{"xlang3",(std::filesystem::u8path(imports.at(0)).parent_path()/"xlang3.exe").string(),1,{},10s};profile.xlang3_library=imports.at(1);settings.process_profiles={profile};
    AgentDefinitionStore(store).apply("agents:\n  - id: coding.command\n    mode: primary\n    placement: process\n    model_id: worker-rpc-fixture\n    instructions: Execute the admitted native coding command.\n    tools: [read_file, create_file, run_process]\n    permissions:\n      - action: '*'\n        resource: '**'\n        effect: allow\n");
    const std::string id="rpc-coding-command",session="rpc-session-coding-command";store.create_session(session,"Actual product coding command worker").get();unsigned factories=0;ExecutionPlatform service(store,settings,1,2,[&](PersistenceService& actual,const AgentSettings& captured){++factories;check(captured.process_profiles.size()==1,"Process profile must remain backend-owned");return make_agent_worker_coding_executor(actual,captured,image);});service.select_session_agent(session,service.agent_definitions().front(),0);service.submit(id,session,"Read, create and run the approved coding command. "+marker);
    std::set<std::string> approved;
    unsigned command_approvals=0;
    const auto deadline=std::chrono::steady_clock::now()+15s;
    while(std::chrono::steady_clock::now()<deadline&&!service.idle()){
        for(const auto& operation:store.operations(id).get()){
            if(operation.state!=OperationState::awaiting_approval)continue;
            check(approved.insert(operation.id).second,"Each production operation must be approved only once");
            if(operation.spec.tool=="create_file")check(!std::filesystem::exists(directory/"created.txt"),"Creation must await approval");
            if(operation.spec.tool=="run_process"){
                if(++command_approvals==1)check(!std::filesystem::exists(directory/"command.txt"),"Command must await approval");
                else check(command_approvals==2&&bytes(directory/"command.txt")==marker+"\n","The nonzero command must follow the original successful command");
            }
            store.decide_operation(operation.id,OperationDecision::allow,"production-coding-controller").get();
        }
        std::this_thread::sleep_for(5ms);
    }
    check(service.idle()&&service.healthy()&&factories==1&&approved.size()==3&&command_approvals==2,"One production worker must physically drain after three actual approvals");
    check(store.run(id).get().state==RunState::completed&&bytes(directory/"created.txt")==marker+"\n"&&bytes(directory/"command.txt")==marker+"\n","Production coding command must preserve the actual created and copied bytes");
    const auto history=store.run_history(id).get();
    const auto budget=store.root_budget(id).get();
    check(history.size()==7&&budget.model_calls_reserved==2,"Production coding worker must commit one mixed four-tool turn then actual completion");
    check(budget.spec.policy_id=="native.dynamic-plan","Production coding command must use the native planning budget");
    model_process_failure_feedback_fixture::check_sealed_coding_catalogue(store,id,*settings.workspace,profile);
    const auto events=store.events(id).get();
    bool capabilities_finalized=false,segment_opened=false,failed_command_returned=false;
    unsigned repository_scopes=0;
    for(const auto& event:events){
        if(event.kind=="plan.capabilities.finalized")capabilities_finalized=true;
        if(event.kind=="budget.segment.opened"){
            check(capabilities_finalized&&Json::parse(event.json).at("ordinal")==1,
                  "The first native planning segment must open after capability finalization");
            segment_opened=true;
        }
        if(event.kind=="worker.process.returned"&&Json::parse(event.json).at("call_id")=="command-process-failed")
            failed_command_returned=true;
        if(event.kind=="agent.repository_scope"){
            const auto scope=Json::parse(event.json);
            ++repository_scopes;
            check(segment_opened,"Model dispatch must occur inside the native planning segment");
            if(repository_scopes==1)
                check(!failed_command_returned&&!scope.contains("process_failure_feedback"),
                      "The first model dispatch must have no process failure feedback before execution");
            else
                check(repository_scopes==2&&failed_command_returned&&scope.at("process_failure_feedback")==true,
                      "The next model dispatch after the nonzero exit must admit process failure feedback");
        }
    }
    check(repository_scopes==2,"Both planning-owned model requests must record their admitted context");
    const auto check_process=[&](const char* call,std::size_t position,int exit_code){
        const auto claim=std::find_if(events.begin(),events.end(),[&](const auto& event){
            return event.kind=="worker.process.claimed"&&Json::parse(event.json).at("call_id")==call;
        });
        check(claim!=events.end(),"Each actual coding command must have a durable process claim");
        const auto attempt=Json::parse(claim->json).at("attempt_id").get<std::string>();
        const auto process=store.agent_worker_process_claim(id,attempt,call).get();
        const auto message=Json::parse(history[position].json);
        check(process.state=="returned"&&process.success&&process.operation_ids.size()==1&&history[position].role=="tool"&&
              message.at("tool_call_id")==call&&message.at("content")==process.actual_output_json,
              "Canonical history must retain each exact native process result");
        const auto operation=store.operation(process.operation_ids.front()).get();
        const auto output=Json::parse(process.actual_output_json);
        check(operation.state==OperationState::succeeded&&operation.result_json==process.actual_output_json&&
              output.at("termination")=="exited"&&output.at("exit_code")==exit_code&&!output.contains("native_process_feedback"),
              "Observed foreground exit and exact unannotated result must survive in the native operation and history");
    };
    check_process("command-process",4,0);
    check_process("command-process-failed",5,7);
    check(Json::parse(history.back().json).at("content")=="Production command complete."&&store.operations(id).get().size()==3,"Actual model completion must follow exact mixed native results");
    const auto admitted=std::find_if(events.begin(),events.end(),[](const auto& event){return event.kind=="worker.lease.admitted";});check(admitted!=events.end(),"Production command requires an actual child");const auto lease=store.agent_worker_lease(Json::parse(admitted->json).at("generation").get<std::string>()).get();check(lease.state=="retired"&&lease.spec.pid!=GetCurrentProcessId(),"Production command worker must retire its distinct process identity");std::cout<<"Unified xmind coding command worker verified actual read/create/run_process, successful and nonzero foreground exits, three controller approvals, exact canonical continuation and physical retirement."<<std::endl;
}
}

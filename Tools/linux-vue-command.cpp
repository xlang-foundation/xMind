// Diskless Linux fixture. Run the unmodified Vue build through xMind's
// workspace command path, including persistence and an exact test approval.
#include "posix_validation.hpp"
#include "foreground_guard.hpp"
#include "posix_workspace_files.hpp"
#include "agentflow/persistence_service.hpp"
#include <future>
#include <iostream>

using namespace agentflow;
using namespace std::chrono_literals;
using Json = nlohmann::json;

int main(int argc,char** argv) try {
    if(argc==2 && std::string_view(argv[1])==foreground_guard_arg)return foreground_guard_main();
    const bool unit=argc==2 && std::string_view(argv[1])=="--unit";
    if(argc!=1&&!unit)return 2;
    const std::string run=unit?"tests":"build";
    const std::string operation=unit?"vitest":"compile";
    const std::vector<std::string> args=unit?
        std::vector<std::string>{"node_modules/vitest/vitest.mjs","run","packages/","--project","unit*",
            "--maxWorkers=2","--reporter=dot","--reporter=json","--outputFile.json=/tmp/unit.json"}:
        std::vector<std::string>{"scripts/build.js"};
    const std::string root="/tmp/vue-benchmark";
    PosixWorkspaceFiles files(root);
    PersistenceService store("/tmp/vue.sqlite",{"/","/stdlib"});
    PosixValidation runner("",{true,files.root_path(),files.identity(),"0123456789abcdef0123456789abcdef"},"/stdlib");
    if(!unit)store.create_session("vue","Vue full build").get();
    else if(store.run("build").get().state!=RunState::completed)return 1;
    store.start_prompt_run(run,"vue",Json{{"content",unit?"Run Vue unit tests":"Build Vue using node scripts/build.js"}}.dump()).get();
    store.transition(run,RunState::queued,RunState::running).get();
    const auto expiry=std::chrono::duration_cast<std::chrono::milliseconds>(
        (std::chrono::system_clock::now()+60s).time_since_epoch()).count();
    auto work=std::async(std::launch::async,[&]{
        return runner.command(store,run,operation,"node",args,expiry,{});
    });
    bool approved=false;
    while(work.wait_for(10ms)!=std::future_status::ready){
        try {
            const auto op=store.operation(operation).get();
            const auto plan=Json::parse(op.spec.arguments_json);
            const bool exact=op.state==OperationState::awaiting_approval &&
                plan.at("executable")=="/usr/bin/node" && plan.at("arguments")==args &&
                plan.at("workdir")==root && plan.at("environment")==Json::array();
            store.decide_operation(operation,exact?OperationDecision::allow:OperationDecision::deny,"local-owner").get();
            if(!exact)throw std::runtime_error("Unexpected node proposal");
            approved=true;
            std::cout<<"Approved node "<<args.front()<<std::endl;
            break;
        }catch(const NotFound&){}
    }
    const auto result=Json::parse(work.get());
    std::cout<<"Vue command receipt "<<result<<std::endl;
    if(!approved || result.at("exit_code")!=0 || result.at("termination")!="exited" ||
       result.at("process_tree_retired")!=true || result.at("output_artifact").at("state")!="complete")return 1;
    if(unit){
        const auto output=result.at("stdout").at("data").get<std::string>();
        const auto counts=output.find("Test Files");
        if(counts==std::string::npos)return 1;
        std::cout<<output.substr(counts)<<std::endl;
    }
    store.transition(run,RunState::running,RunState::completed).get();
    return 0;
} catch(const std::exception& e){
    std::cerr<<"Vue command failure "<<e.what()<<std::endl;
    return 1;
}

#pragma once
#include "../apps/command_replay.hpp"

namespace agentflow {
inline void example_replay_contract(){
    using Json=nlohmann::json;
    for(std::string scenario:{"duplicate","repeat","batch","unbuilt","other","failure","rebuild","unknown","ordinary","read"}){
        CommandReplay guard;
        guard.observe_request(scenario=="ordinary"?"Compile and run the program.":
            scenario=="repeat"?"Build with self-tests. Run them twice, with an example in between.":
            "Build a program with built-in tests. Compile it, run its tests and demonstrate a valid input.");
        int launched=0, notices=0;
        auto check=[&](bool ok){
            if(!ok)throw std::runtime_error("example replay: "+scenario);
        };
        auto run=[&](std::string exe, Json args, bool single=true, int code=0, bool retired=true){
            ModelToolCall call{"id","run_command",Json{{"executable",exe},{"arguments",args}}.dump()};
            return guard.invoke(call,single,[&]{
                return Json{{"operation_id",std::to_string(++launched)},{"process_tree_retired",retired},
                    {"termination","exited"},{"exit_code",code},{"stdout","PRIVATE"}};
            },[&](const std::string& op,bool repeated){
                check(op=="2" && repeated==(notices==1));
                ++notices;
            });
        };
        auto observe=[&](std::string name){
            ModelToolCall call{"file",name,R"({"path":"probe.cpp"})"};
            guard.invoke(call,true,[]{return Json{{"operation_id","file"},{"path","probe.cpp"},
                {"file_id","f"},{"content_sha256",std::string(64,'a')}};},[](auto,auto){});
        };
        observe("create_file");
        auto compile=[&]{run("g++",{"-std=c++17","probe.cpp","-o","probe"});};
        if(scenario!="unbuilt")compile();
        run("./probe",Json::array());
        run(scenario=="other"?"./second":"./probe",{"sample"},scenario!="batch",scenario=="failure",scenario!="unknown");
        if(scenario=="rebuild")compile();
        if(scenario=="read")observe("read_file");
        check(!notices);
        const int before=launched;
        auto result=run("./probe",Json::array());
        if(scenario=="duplicate"){
            check(launched==before && notices==1 && result.at("executed")==false &&
                result.at("previous_operation_id")=="2" && result.at("previous_exit_code")==0 &&
                !result.contains("exit_code") && result.dump().find("PRIVATE")==std::string::npos);
            run("./probe",Json::array());
            check(launched==before && notices==2);
        }else check(launched==before+1 && notices==0);
    }
}
}

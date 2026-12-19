#include "agentflow/xlang_python.hpp"
#include "agentflow/agent_worker.hpp"
#include "nlohmann/json.hpp"
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <thread>
#include <chrono>
#include <future>
#ifndef _WIN32
#include <unistd.h>
#include <fstream>
#include <cstdlib>
#include <cerrno>
#include <signal.h>
#include <spawn.h>
#include <sys/wait.h>
extern char** environ;

// A module can perform an effect before the SDK resolves the function.
// Failing to bind it must never implicitly authorize a second import.
static void verify_import_once(char** argv){
    std::string filename="worker_import_XXXXXX.py";
    const int fd=mkstemps(filename.data(),3);
    if(fd<0)throw std::runtime_error("Cannot create worker import fixture");
    close(fd);
    const auto marker=std::filesystem::absolute(filename+".log");
    struct Cleanup {
        std::filesystem::path module,marker;
        ~Cleanup(){unlink(module.c_str());unlink(marker.c_str());}
    } cleanup{filename,marker};
    std::ofstream(filename)<<"f = open("<<nlohmann::json(marker.string()).dump()
        <<", 'a')\nf.write('X')\nf.close()\n";
    agentflow::XlangPythonCallable broken(argv[2],argv[3],std::filesystem::current_path().string(),
        std::filesystem::path(filename).stem().string(),"missing_function",argv[1]);
    bool failed=false;
    agentflow::WorkerEffect effect;
    try{(void)broken.invoke_json_worker("{}",{},&effect);}
    catch(const std::runtime_error&){failed=true;}
    if(!effect.dispatched||!effect.group_retired)throw std::runtime_error("Failed initialization lacks a retired worker receipt");
    std::ifstream log(marker);
    std::string effects;
    std::getline(log,effects);
    if(!failed||effects!="X")throw std::runtime_error(
        "Expected exactly one failed module initialization, observed "+std::to_string(effects.size()));
}

static void verify_owner_loss(char** argv){
    int report[2];
    if(pipe(report))throw std::runtime_error("Cannot open owner test pipe");
    posix_spawn_file_actions_t actions;
    if(posix_spawn_file_actions_init(&actions)||
       posix_spawn_file_actions_adddup2(&actions,report[1],STDOUT_FILENO)||
       posix_spawn_file_actions_addclose(&actions,report[0]))
        throw std::runtime_error("Cannot configure owner test");
    char mode[]="--exit-with-worker";
    char* args[]={argv[0],argv[1],argv[2],argv[3],argv[4],mode,nullptr};
    pid_t owner;
    int error=posix_spawn(&owner,argv[0],&actions,nullptr,args,environ);
    posix_spawn_file_actions_destroy(&actions);
    close(report[1]);
    if(error)throw std::runtime_error("Cannot start owner test");
    pid_t worker=-1;
    auto bytes=read(report[0],&worker,sizeof(worker));
    close(report[0]);
    int status=0;
    if(waitpid(owner,&status,0)!=owner||!WIFEXITED(status)||WEXITSTATUS(status)!=0||
       bytes!=sizeof(worker)||worker<=0||worker==owner)
        throw std::runtime_error("Worker owner failed before forced exit");
    for(int i=0;i<150;++i){
        if(kill(worker,0)<0&&errno==ESRCH)return;
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
    }
    throw std::runtime_error("Private worker survived loss of its owner");
}
#endif

int main(int argc,char** argv){
    try{
#ifndef _WIN32
        if(argc==6&&std::string_view(argv[5])=="--exit-with-worker"){
            agentflow::XlangPythonCallable probe(argv[2],argv[3],argv[4],"agent_worker_fixture","isolation",argv[1]);
            const auto pid=nlohmann::json::parse(probe.invoke_json_worker("{}")).at("pid").get<pid_t>();
            // Bypass destructors to simulate loss of the controlling process.
            _exit(write(STDOUT_FILENO,&pid,sizeof(pid))==sizeof(pid)?0:1);
        }
#endif
        if(argc!=5)return 2;
#ifndef _WIN32
        verify_import_once(argv);
        verify_owner_loss(argv);
        if(setenv("XMIND_WORKER_TEST_SENTINEL","parent",1))throw std::runtime_error("Cannot set isolation sentinel");
        agentflow::XlangPythonCallable isolated(argv[2],argv[3],argv[4],"agent_worker_fixture","isolation",argv[1]);
        const auto identity=nlohmann::json::parse(isolated.invoke_json_worker("{}"));
        if(identity.at("pid").get<int>()<=0||identity["pid"]==getpid()||identity["inherited"]!="absent")
            throw std::runtime_error("Worker shared its parent process or inherited its environment");
        const auto pid=identity.at("pid").get<pid_t>();
        const auto crash_start=std::chrono::steady_clock::now();
        auto interrupted=std::async(std::launch::async,[&]{
            try{(void)isolated.invoke_json_worker(R"({"delay":true})");}
            catch(const std::runtime_error&){return true;}
            return false;
        });
        std::this_thread::sleep_for(std::chrono::milliseconds(300));
        if(kill(pid,SIGKILL)||!interrupted.get()||
           std::chrono::steady_clock::now()-crash_start>std::chrono::seconds(3))
            throw std::runtime_error("Lost worker was replayed or did not fail promptly");
        const auto replacement=nlohmann::json::parse(isolated.invoke_json_worker("{}"));
        if(replacement.at("pid")==pid)throw std::runtime_error("Lost worker was not replaced");
#endif
        agentflow::XlangPythonCallable callable(argv[2],argv[3],argv[4],"agent_worker_fixture","transform",argv[1]);
        const auto value=nlohmann::json::parse(callable.invoke_json_worker(R"({"text":"xMind","count":4})"));
        if(value!=nlohmann::json{{"result","worker:xMind"},{"count",5}})throw std::runtime_error("xlang3 worker returned the wrong result");
        agentflow::XlangPythonCallable echo(argv[2],argv[3],argv[4],"agent_worker_fixture","echo",argv[1]);
        const auto nested=nlohmann::json::parse(R"({"text":"\u96ea\u0000tail","items":[null,true,false,7,-3,1.25,{"empty":[],"map":{}}]})");
        if(nlohmann::json::parse(echo.invoke_json_worker(nested.dump()))!=nested)throw std::runtime_error("SDK callable IPC changed nested values, Unicode or embedded NUL text");
        agentflow::XlangPythonCallable reused(argv[2],argv[3],argv[4],"agent_worker_fixture","counter",argv[1]);
        const auto first=nlohmann::json::parse(reused.invoke_json_worker(R"({"value":"first"})"));
        const auto second=nlohmann::json::parse(reused.invoke_json_worker(R"({"value":"second"})"));
        if(first!=nlohmann::json{{"calls",1},{"max_active",1},{"value","first"}}||second!=nlohmann::json{{"calls",2},{"max_active",1},{"value","second"}})throw std::runtime_error("xlang3 tool worker was not reused across invocations");
        auto concurrent_a=std::async(std::launch::async,[&]{return nlohmann::json::parse(reused.invoke_json_worker(R"({"value":"parallel-a","delay_ms":150})"));});
        auto concurrent_b=std::async(std::launch::async,[&]{return nlohmann::json::parse(reused.invoke_json_worker(R"({"value":"parallel-b","delay_ms":150})"));});
        const auto parallel_a=concurrent_a.get(),parallel_b=concurrent_b.get();
        if(parallel_a["calls"]==parallel_b["calls"]||parallel_a["max_active"]!=1||parallel_b["max_active"]!=1)throw std::runtime_error("xlang3 tool worker did not serialize concurrent invocations");
        auto running=std::async(std::launch::async,[&]{
            return nlohmann::json::parse(reused.invoke_json_worker(R"({"value":"running","delay_ms":1000})"));
        });
        std::this_thread::sleep_for(std::chrono::milliseconds(150));
        std::stop_source queued;
        std::jthread stop_queued([&]{std::this_thread::sleep_for(std::chrono::milliseconds(100));queued.request_stop();});
        bool withdrawn=false;
        agentflow::WorkerEffect queued_effect;
        try{(void)reused.invoke_json_worker("{}",queued.get_token(),&queued_effect);}
        catch(const agentflow::XlangPythonCancelled&){withdrawn=true;}
        if(!withdrawn||queued_effect.dispatched||running.wait_for(std::chrono::milliseconds(0))!=std::future_status::timeout)
            throw std::runtime_error("Queued cancellation waited for or interrupted the active call");
        if(running.get()["calls"]!=5||nlohmann::json::parse(reused.invoke_json_worker("{}"))["calls"]!=6)
            throw std::runtime_error("Cancelled queued call ran or replaced its active worker");
        agentflow::XlangPythonCallable slow(argv[2],argv[3],argv[4],"agent_worker_fixture","slow",argv[1]);
        std::stop_source cancellation;std::jthread timer([&]{std::this_thread::sleep_for(std::chrono::milliseconds(500));cancellation.request_stop();});
        const auto start=std::chrono::steady_clock::now();bool cancelled=false;
        try{(void)slow.invoke_json_worker("{}",cancellation.get_token());}catch(const agentflow::XlangPythonCancelled&){cancelled=true;}
        timer.join();
        if(!cancelled||std::chrono::steady_clock::now()-start>std::chrono::seconds(3))throw std::runtime_error("xlang3 worker cancellation did not retire the child promptly");
        std::cout<<"xlang3 callable ran through xmind.PythonTools.Open and SDK object methods with native nested values; repeated calls reused one worker and cancellation retired its worker.\n";return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}

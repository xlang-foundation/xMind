#define NOMINMAX
#include "../src/windows_service_lifecycle.hpp"
#include <atomic>
#include <chrono>
#include <future>
#include <iostream>
#include <vector>

namespace {
using namespace agentflow::windows_service;
using namespace std::chrono_literals;
struct Recorder {
    std::vector<SERVICE_STATUS> statuses;
    int result=-1;
    bool accepted=false;
    DWORD fail=0;
    Lifecycle service{[this](SERVICE_STATUS& status){
        statuses.push_back(status);
        return status.dwCurrentState!=fail;
    }};
    template<class Owner> void run(Owner owner){
        service.run(owner,[this](bool requested,int code){
            accepted=requested;
            result=process_exit_code(requested,code);
        });
    }
    bool valid(std::initializer_list<DWORD> states,DWORD error) const {
        if(states.size()!=statuses.size()||statuses.empty())return false;
        DWORD previous=0,checkpoint=0;
        std::size_t index=0;
        for(const auto state:states){
            const auto& status=statuses[index++];
            const auto pending=state==SERVICE_START_PENDING||state==SERVICE_STOP_PENDING;
            checkpoint=pending?(previous==state?checkpoint+1:1):0;
            if(status.dwServiceType!=SERVICE_WIN32_OWN_PROCESS||status.dwCurrentState!=state||
               status.dwCheckPoint!=checkpoint||status.dwWaitHint!=(pending?60000:0)||
               status.dwControlsAccepted!=(state==SERVICE_RUNNING?SERVICE_ACCEPT_STOP|SERVICE_ACCEPT_SHUTDOWN:0)||
               status.dwWin32ExitCode!=(state==SERVICE_STOPPED?error:NO_ERROR))return false;
            previous=state;
        }
        return true;
    }
};
bool intentional_stop(DWORD command,int cleanup_code){
    Recorder log;
    std::promise<void> entered,release;
    auto started=entered.get_future(),resume=release.get_future();
    std::atomic<int> callbacks=0;
    std::atomic<bool> completed=false,off_handler=false;
    bool controls=false;
    log.run([&](std::stop_token stop,auto ready,auto progress){
        progress();
        if(log.service.control(command)!=ERROR_SERVICE_CANNOT_ACCEPT_CTRL)return 9;
        ready();
        progress(); // No fictitious checkpoint while running.
        const auto handler=std::this_thread::get_id();
        std::stop_callback shutdown(stop,[&]{
            ++callbacks;
            off_handler=std::this_thread::get_id()!=handler;
            entered.set_value();
            if(resume.wait_for(5s)!=std::future_status::ready)return;
            progress();
            completed=true;
        });
        controls=log.service.control(SERVICE_CONTROL_INTERROGATE)==NO_ERROR&&
                 log.service.control(SERVICE_CONTROL_PAUSE)==ERROR_CALL_NOT_IMPLEMENTED&&
                 log.service.control(command)==NO_ERROR&&
                 started.wait_for(5s)==std::future_status::ready&&off_handler&&!completed&&
                 log.service.control(command)==NO_ERROR;
        release.set_value();
        return cleanup_code;
    });
    return controls&&completed&&callbacks==1&&log.accepted&&log.result==(cleanup_code?1:0)&&
           log.valid({SERVICE_START_PENDING,SERVICE_START_PENDING,SERVICE_RUNNING,
                      SERVICE_STOP_PENDING,SERVICE_STOP_PENDING,SERVICE_STOPPED},NO_ERROR);
}
bool startup_and_crash(){
    for(const DWORD failure:{SERVICE_START_PENDING,SERVICE_RUNNING}){
        Recorder log;
        log.fail=failure;
        bool invoked=false,admitted=false;
        log.run([&](std::stop_token,auto ready,auto){
            invoked=true;
            ready();
            admitted=true;
            return 0;
        });
        if(admitted||log.accepted||log.result!=1||invoked!=(failure==SERVICE_RUNNING))return false;
        if(!invoked&&!log.valid({SERVICE_START_PENDING,SERVICE_STOPPED},ERROR_PROCESS_ABORTED))return false;
        if(invoked&&!log.valid({SERVICE_START_PENDING,SERVICE_RUNNING,SERVICE_STOPPED},ERROR_PROCESS_ABORTED))return false;
    }
    for(bool crash:{false,true}){
        Recorder log;
        log.run([&](std::stop_token,auto ready,auto){
            ready();
            if(crash)throw std::runtime_error("Unexpected owner failure");
            return 0;
        });
        if(log.accepted||log.result!=1||
           !log.valid({SERVICE_START_PENDING,SERVICE_RUNNING,SERVICE_STOPPED},ERROR_PROCESS_ABORTED))return false;
    }
    return true;
}
}

int main(){
    using namespace agentflow::windows_service;
    SERVICE_STATUS_PROCESS scm{};
    scm.dwProcessId=712;
    agentflow::ServerObservation owner{712,23,"ready",0};
    for(auto state:{SERVICE_STOPPED,SERVICE_STOP_PENDING,SERVICE_PAUSED,SERVICE_PAUSE_PENDING,SERVICE_CONTINUE_PENDING}){
        scm.dwCurrentState=state;
        if(decide(scm,owner)!=Decision::unavailable||decide(scm,owner,true)!=Decision::unavailable)return 1;
    }
    scm.dwCurrentState=SERVICE_STOPPED;
    scm.dwWin32ExitCode=ERROR_PROCESS_ABORTED;
    if(decide(scm,{})!=Decision::unavailable||decide(scm,{},true)!=Decision::wait)return 9;
    scm.dwWin32ExitCode=NO_ERROR;
    scm.dwCurrentState=SERVICE_START_PENDING;
    if(decide(scm,{})!=Decision::wait||decide(scm,owner)!=Decision::wait)return 2;
    scm.dwCurrentState=SERVICE_RUNNING;
    if(decide(scm,owner)!=Decision::attach||decide(scm,{})!=Decision::mismatch)return 3;
    owner.pid++;
    if(decide(scm,owner)!=Decision::mismatch||decide(scm,owner,true)!=Decision::mismatch)return 4;
    owner.pid=scm.dwProcessId;
    owner.state="stopping";
    if(decide(scm,owner)!=Decision::mismatch)return 5;
    if(!intentional_stop(SERVICE_CONTROL_STOP,0)||!intentional_stop(SERVICE_CONTROL_SHUTDOWN,1))return 6;
    if(!startup_and_crash())return 10;
    DWORD delay=0;
    for(size_t i=0;i+1<recovery.size();++i){
        if(recovery[i].Type!=SC_ACTION_RESTART||recovery[i].Delay<=delay)return 7;
        delay=recovery[i].Delay;
    }
    if(!delay||recovery.back().Type!=SC_ACTION_NONE)return 8;
    std::cout<<"SCM ownership, progress, nonblocking stop, cleanup failure and recovery passed\n";
}

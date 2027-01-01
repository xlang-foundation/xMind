#define NOMINMAX
#include "../src/windows_service_policy.hpp"
#include <iostream>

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
    if(exit_code(false,0)==NO_ERROR||exit_code(false,1)==NO_ERROR||
       exit_code(true,1)==NO_ERROR||exit_code(true,0)!=NO_ERROR)return 6;
    DWORD delay=0;
    for(size_t i=0;i+1<recovery.size();++i){
        if(recovery[i].Type!=SC_ACTION_RESTART||recovery[i].Delay<=delay)return 7;
        delay=recovery[i].Delay;
    }
    if(!delay||recovery.back().Type!=SC_ACTION_NONE)return 8;
    std::cout<<"SCM ownership, intentional shutdown and restart limit policy passed\n";
}

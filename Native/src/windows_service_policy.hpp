#pragma once
#include "agentflow/machine_server.hpp"
#include "agentflow/windows_service.hpp"
#include <windows.h>
#include <array>
#include <exception>

namespace agentflow::windows_service {
enum class Decision {wait, attach, unavailable, mismatch};
inline Decision decide(const SERVICE_STATUS_PROCESS& service,const std::optional<ServerObservation>& owner,
                       bool recovering_observer=false){
    // SCM reports STOPPED with a nonzero exit code between a failure and
    // its scheduled restart. Only an existing observer waits through it.
    if(recovering_observer&&service.dwCurrentState==SERVICE_STOPPED&&service.dwWin32ExitCode!=NO_ERROR)
        return Decision::wait;
    if(service.dwCurrentState==SERVICE_START_PENDING)return Decision::wait;
    if(service.dwCurrentState!=SERVICE_RUNNING)return Decision::unavailable;
    if(!owner||!service.dwProcessId||owner->pid!=service.dwProcessId||!owner->generation||owner->state!="ready")
        return Decision::mismatch;
    return Decision::attach;
}
struct Sample {
    Decision decision;
    std::optional<ServerObservation> owner;
    ServiceObservation service;
};
inline ServiceObservation describe(const SERVICE_STATUS_PROCESS& status){
    switch(status.dwCurrentState){
    case SERVICE_STOPPED:
        return {status.dwWin32ExitCode==NO_ERROR?ServicePhase::stopped:ServicePhase::failed,
                status.dwWin32ExitCode};
    case SERVICE_START_PENDING:return {ServicePhase::starting};
    case SERVICE_STOP_PENDING:return {ServicePhase::stopping};
    case SERVICE_RUNNING:return {ServicePhase::running};
    default:return {ServicePhase::unavailable};
    }
}
// The SDK observation may take several seconds. A service stop or replacement
// during that call invalidates the entire sample, including its web port.
template<class Query,class Probe>
Sample sample(Query query,Probe probe,bool recovering_observer){
    const auto before=query();
    if(before.dwCurrentState!=SERVICE_RUNNING)
        return {decide(before,{},recovering_observer),{},describe(before)};
    std::optional<ServerObservation> owner;
    std::exception_ptr failure;
    try{owner=probe();}catch(const std::exception&){failure=std::current_exception();}
    const auto after=query();
    if(after.dwCurrentState==SERVICE_RUNNING&&before.dwProcessId!=after.dwProcessId)
        return {Decision::wait,{},{ServicePhase::changing}};
    // A disconnect can coincide with replacement or a stop. Only discard
    // the error if SCM confirms that the service actually transitioned.
    if(failure&&after.dwCurrentState==SERVICE_RUNNING)std::rethrow_exception(failure);
    const auto decision=decide(after,owner,recovering_observer);
    if(decision==Decision::attach)return {decision,owner,describe(after)};
    return {decision,{},describe(after)};
}
// Windows repeats the last action when the counter exceeds the list.
inline constexpr std::array<SC_ACTION,4> recovery{{
    {SC_ACTION_RESTART,5000},{SC_ACTION_RESTART,30000},
    {SC_ACTION_RESTART,120000},{SC_ACTION_NONE,0}
}};
inline DWORD service_exit_code(bool accepted_stop){
    return accepted_stop?NO_ERROR:ERROR_PROCESS_ABORTED;
}
inline int process_exit_code(bool accepted_stop,int owner_code){
    return accepted_stop&&owner_code==0?0:1;
}
}

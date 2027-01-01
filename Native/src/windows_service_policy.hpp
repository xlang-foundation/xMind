#pragma once
#include "agentflow/machine_server.hpp"
#include <windows.h>
#include <array>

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
    if(!owner||!service.dwProcessId||owner->pid!=service.dwProcessId||owner->state!="ready")
        return Decision::mismatch;
    return Decision::attach;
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

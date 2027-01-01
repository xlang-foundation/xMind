#pragma once
#include "agentflow/machine_server.hpp"
#include <windows.h>
#include <array>

namespace agentflow::windows_service {
enum class Decision {wait, attach, unavailable, mismatch};
inline Decision decide(const SERVICE_STATUS_PROCESS& service,const std::optional<ServerObservation>& owner){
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
inline DWORD exit_code(bool requested,int code){
    return requested&&code==0?NO_ERROR:ERROR_PROCESS_ABORTED;
}
}

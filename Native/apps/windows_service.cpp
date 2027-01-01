#include "agentflow/windows_service.hpp"
#define NOMINMAX
#include <windows.h>
#include "../src/windows_service_policy.hpp"
#include <atomic>
#include <mutex>
#include <stdexcept>

namespace agentflow {
namespace {
wchar_t service_name[]=L"XMindServer";
SERVICE_STATUS_HANDLE handle=nullptr;
std::mutex status_mutex;
SERVICE_STATUS status{};
std::stop_source shutdown_request;
std::atomic<int> result{1};

bool report(DWORD state,DWORD error=NO_ERROR){
    std::lock_guard guard(status_mutex);
    if(status.dwCurrentState==SERVICE_STOPPED&&state!=SERVICE_START_PENDING)return false;
    if(status.dwCurrentState==SERVICE_STOP_PENDING&&state!=SERVICE_STOPPED)return false;
    status.dwServiceType=SERVICE_WIN32_OWN_PROCESS;
    status.dwCurrentState=state;
    status.dwControlsAccepted=state==SERVICE_RUNNING?SERVICE_ACCEPT_STOP|SERVICE_ACCEPT_SHUTDOWN:0;
    status.dwWin32ExitCode=error;
    const bool pending=state==SERVICE_START_PENDING||state==SERVICE_STOP_PENDING;
    status.dwWaitHint=pending?60000:0;
    status.dwCheckPoint=pending?status.dwCheckPoint+1:0;
    return SetServiceStatus(handle,&status)!=FALSE;
}
DWORD WINAPI control(DWORD command,DWORD,LPVOID,LPVOID){
    if(command==SERVICE_CONTROL_INTERROGATE)return NO_ERROR;
    if(command!=SERVICE_CONTROL_STOP&&command!=SERVICE_CONTROL_SHUTDOWN)
        return ERROR_CALL_NOT_IMPLEMENTED;
    report(SERVICE_STOP_PENDING);
    shutdown_request.request_stop();
    return NO_ERROR;
}
void WINAPI service_main(DWORD,LPWSTR*){
    handle=RegisterServiceCtrlHandlerExW(service_name,control,nullptr);
    if(!handle)return;
    int code=1;
    try{
        if(report(SERVICE_START_PENDING)){
            code=run_service_owner(shutdown_request.get_token(),[]{
                if(!report(SERVICE_RUNNING))throw std::runtime_error("Cannot publish xMind service readiness");
            });
        }
    }catch(...){code=1;}
    // An unexpected return must trigger configured SCM failure actions.
    const auto error=windows_service::exit_code(shutdown_request.stop_requested(),code);
    result.store(error==NO_ERROR?0:1);
    report(SERVICE_STOPPED,error);
}
}
int dispatch_windows_service(){
    SERVICE_TABLE_ENTRYW table[]={{service_name,service_main},{nullptr,nullptr}};
    if(!StartServiceCtrlDispatcherW(table))
        throw std::runtime_error("Only Windows Service Control Manager can launch xMind in service mode");
    return result.load();
}
}

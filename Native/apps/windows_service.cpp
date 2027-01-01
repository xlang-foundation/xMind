#include "agentflow/windows_service.hpp"
#define NOMINMAX
#include <windows.h>
#include "../src/windows_service_lifecycle.hpp"
#include "../src/windows_service_token.hpp"
#include <atomic>
#include <stdexcept>

namespace agentflow {
namespace {
wchar_t service_name[]=L"XMindServer";
SERVICE_STATUS_HANDLE handle=nullptr;
std::atomic<int> result{1};
windows_service::Lifecycle lifecycle([](SERVICE_STATUS& status){
    return SetServiceStatus(handle,&status)!=FALSE;
});
DWORD WINAPI control(DWORD command,DWORD,LPVOID,LPVOID){
    return lifecycle.control(command);
}
void WINAPI service_main(DWORD,LPWSTR*){
    handle=RegisterServiceCtrlHandlerExW(service_name,control,nullptr);
    if(!handle)return;
    lifecycle.run([](std::stop_token shutdown,const auto& ready,const auto& progress){
        try{
            windows_service::restrict_service_process();
        }catch(const std::exception&){
            if(auto log=RegisterEventSourceW(nullptr,service_name)){
                const wchar_t* detail=L"xMind could not restrict its service token. Check that the service runs as the non-administrative data owner.";
                ReportEventW(log,EVENTLOG_ERROR_TYPE,0,2,nullptr,1,0,&detail,nullptr);
                DeregisterEventSource(log);
            }
            throw;
        }
        return run_service_owner(shutdown,ready,progress);
    },[](bool stopped,int code){
        result.store(windows_service::process_exit_code(stopped,code));
        if(stopped&&code!=0){
            if(auto log=RegisterEventSourceW(nullptr,service_name)){
                const wchar_t* detail=L"xMind cleanup failed after a requested stop. Check interrupted work in Activity before resuming.";
                ReportEventW(log,EVENTLOG_ERROR_TYPE,0,1,nullptr,1,0,&detail,nullptr);
                DeregisterEventSource(log);
            }
        }
    });
}
}
int dispatch_windows_service(){
    SERVICE_TABLE_ENTRYW table[]={{service_name,service_main},{nullptr,nullptr}};
    if(!StartServiceCtrlDispatcherW(table))
        throw std::runtime_error("Only Windows Service Control Manager can launch xMind in service mode");
    return result.load();
}
}

#include "agentflow/windows_service.hpp"
#include "agentflow/machine_server.hpp"
#define NOMINMAX
#include <windows.h>
#include "windows_service_policy.hpp"
#include <chrono>
#include <stdexcept>
#include <thread>
#include <vector>
#include <string>

namespace agentflow {
namespace {
struct ServiceHandle {
    SC_HANDLE value;
    ~ServiceHandle(){if(value)CloseServiceHandle(value);}
};
}
void set_service_recovery(){
    // Explicit installer action. Never update policy during server startup.
    ServiceHandle scm{OpenSCManagerW(nullptr,nullptr,SC_MANAGER_CONNECT)};
    if(!scm.value)throw std::runtime_error("Cannot connect to Windows Services");
    ServiceHandle service{OpenServiceW(scm.value,L"XMindServer",
        SERVICE_CHANGE_CONFIG|SERVICE_QUERY_CONFIG|SERVICE_START)};
    if(!service.value)throw std::runtime_error("Cannot configure the installed xMind service");
    DWORD bytes=0;
    QueryServiceConfigW(service.value,nullptr,0,&bytes);
    if(!bytes||bytes>65536)throw std::runtime_error("Cannot read xMind service registration");
    std::vector<BYTE> buffer(bytes);
    auto config=reinterpret_cast<QUERY_SERVICE_CONFIGW*>(buffer.data());
    if(!QueryServiceConfigW(service.value,config,bytes,&bytes))
        throw std::runtime_error("Cannot read xMind service registration");
    std::wstring path(32768,L'\0');
    const auto n=GetModuleFileNameW(nullptr,path.data(),static_cast<DWORD>(path.size()));
    if(!n||n>=path.size())throw std::runtime_error("Cannot resolve the service executable");
    path.resize(n);
    const auto expected=L"\""+path+L"\" service";
    if(config->dwServiceType!=SERVICE_WIN32_OWN_PROCESS||!config->lpBinaryPathName||
            _wcsicmp(config->lpBinaryPathName,expected.c_str())!=0)
        throw std::runtime_error("Run this command from the registered xMind service image");
    auto actions=windows_service::recovery;
    SERVICE_FAILURE_ACTIONSW policy{3600,nullptr,nullptr,static_cast<DWORD>(actions.size()),actions.data()};
    SERVICE_FAILURE_ACTIONS_FLAG failures{TRUE};
    if(!ChangeServiceConfig2W(service.value,SERVICE_CONFIG_FAILURE_ACTIONS,&policy)||
       !ChangeServiceConfig2W(service.value,SERVICE_CONFIG_FAILURE_ACTIONS_FLAG,&failures))
        throw std::runtime_error("Windows could not apply all recovery settings. Check XMindServer recovery in Services.");
}
namespace {
enum class Check {startup,reconnect,verify,desktop};
std::optional<ServerObservation> installed_server(Check check,ServiceObservation* diagnostic=nullptr){
    const bool recovering_observer=check==Check::reconnect;
    ServiceHandle scm{OpenSCManagerW(nullptr,nullptr,SC_MANAGER_CONNECT)};
    if(!scm.value)throw std::runtime_error("Cannot check Windows service ownership");
    ServiceHandle service{OpenServiceW(scm.value,L"XMindServer",SERVICE_QUERY_STATUS)};
    if(!service.value){
        if(GetLastError()==ERROR_SERVICE_DOES_NOT_EXIST)
            return check==Check::desktop?observe_machine_server():std::nullopt;
        throw std::runtime_error("Cannot verify the installed xMind service");
    }
    const auto recovery_delay=recovering_observer?windows_service::recovery.at(windows_service::recovery.size()-2).Delay:0;
    const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(30)+std::chrono::milliseconds(recovery_delay);
    const auto query=[&]{
        SERVICE_STATUS_PROCESS info{};
        DWORD bytes=0;
        if(!QueryServiceStatusEx(service.value,SC_STATUS_PROCESS_INFO,
                reinterpret_cast<BYTE*>(&info),sizeof(info),&bytes))
            throw std::runtime_error("Cannot query the installed xMind service");
        return info;
    };
    for(;;){
        const auto result=windows_service::sample(query,observe_machine_server,recovering_observer);
        if(diagnostic&&result.decision!=windows_service::Decision::mismatch)*diagnostic=result.service;
        if(check==Check::verify||(check==Check::desktop&&result.decision!=windows_service::Decision::mismatch))
            return result.owner;
        switch(result.decision){
        case windows_service::Decision::attach:return result.owner;
        case windows_service::Decision::mismatch:
            throw std::runtime_error("The installed xMind service does not match the local IPC owner");
        case windows_service::Decision::unavailable:
            if(result.service.phase==ServicePhase::failed)
                throw std::runtime_error("XMindServer failed with Windows error "+
                    std::to_string(result.service.win32_exit_code)+". Check Windows Services and the Application log.");
            throw std::runtime_error("The installed xMind service is stopped or unavailable. Check XMindServer in Windows Services.");
        case windows_service::Decision::wait:break;
        }
        if(std::chrono::steady_clock::now()>=deadline){
            if(result.service.phase==ServicePhase::failed)
                throw std::runtime_error("XMindServer did not recover within the wait limit. Last Windows error "+
                    std::to_string(result.service.win32_exit_code)+". Check Windows Services and the Application log.");
            throw std::runtime_error("Windows is still starting xMind Server. No replacement was started.");
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(150));
    }
}
}
bool require_installed_server(bool recovering_observer){
    return locate_installed_server(recovering_observer).has_value();
}
std::optional<ServerObservation> locate_installed_server(bool recovering_observer){
    return installed_server(recovering_observer?Check::reconnect:Check::startup);
}
std::optional<ServerObservation> poll_installed_server(){
    return installed_server(Check::verify);
}
std::optional<ServerObservation> observe_desktop_server(){
    return installed_server(Check::desktop);
}
std::optional<ServerObservation> observe_desktop_status(ServiceObservation& service){
    service={};
    return installed_server(Check::desktop,&service);
}
}

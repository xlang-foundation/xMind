#include "agentflow/machine_server.hpp"
#include "agentflow/xmind_ipc_runtime.hpp"
#include "xlang3/xlang3.h"
#include "xlang3/cpp/runtime.h"
#include "xlang3/lrpc_deadline.h"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <mutex>
#include <stdexcept>
#include <thread>
#if defined(_WIN32)
#define NOMINMAX
#include <windows.h>
#else
#include <cerrno>
#include <fcntl.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace agentflow {
namespace {
using namespace std::chrono_literals;
using Clock=std::chrono::steady_clock;
constexpr auto startup_budget=30s;
constexpr auto discovery_budget=5s;
#if defined(_WIN32)
constexpr auto lock_name=L"Global\\xMind.Server";
#else
constexpr auto lock_name="/tmp/.xmind-server.lock";
#endif
struct MachineLock {
#if defined(_WIN32)
    // The default security descriptor belongs to the launching identity.
    // Refused access is a conflict and never permits a private fallback.
    HANDLE mutex=CreateMutexW(nullptr,FALSE,lock_name);
    bool owned=false;
    bool acquire(){
        if(!mutex)throw std::runtime_error("Cannot access the machine xMind owner lock");
        if(owned)throw std::logic_error("Recursive machine server startup");
        const auto result=WaitForSingleObject(mutex,0);
        if(result==WAIT_TIMEOUT)return false;
        if(result!=WAIT_OBJECT_0&&result!=WAIT_ABANDONED)throw std::runtime_error("Cannot acquire xMind owner lock");
        return owned=true;
    }
    ~MachineLock(){if(owned)ReleaseMutex(mutex);if(mutex)CloseHandle(mutex);}
#else
    int fd=-1;
    bool acquire(){
        constexpr auto path=lock_name;
        if(fd<0)fd=open(path,O_RDWR|O_CREAT|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK,0600);
        struct stat info{},entry{};
        if(fd<0||fstat(fd,&info)||!S_ISREG(info.st_mode)||info.st_uid!=geteuid()||
           info.st_nlink!=1||(info.st_mode&0077))
            throw std::runtime_error("Cannot access a protected machine xMind owner lock");
        if(flock(fd,LOCK_EX|LOCK_NB)){
            if(errno==EWOULDBLOCK)return false;
            throw std::runtime_error("Cannot acquire xMind owner lock");
        }
        if(lstat(path,&entry)||entry.st_ino!=info.st_ino||entry.st_dev!=info.st_dev)
            throw std::runtime_error("Machine lock was replaced");
        return true;
    }
    ~MachineLock(){if(fd>=0)close(fd);}
#endif
};
bool owner_lock_held(){
#if defined(_WIN32)
    const auto mutex=OpenMutexW(SYNCHRONIZE|MUTEX_MODIFY_STATE,FALSE,lock_name);
    if(!mutex){
        if(GetLastError()==ERROR_FILE_NOT_FOUND)return false;
        throw std::runtime_error("Cannot verify the machine xMind owner lock");
    }
    const auto result=WaitForSingleObject(mutex,0);
    if(result==WAIT_OBJECT_0||result==WAIT_ABANDONED)ReleaseMutex(mutex);
    CloseHandle(mutex);
    if(result==WAIT_TIMEOUT)return true;
    if(result==WAIT_OBJECT_0||result==WAIT_ABANDONED)return false;
    throw std::runtime_error("Cannot inspect the machine xMind owner lock");
#else
    MachineLock probe;
    probe.fd=open(lock_name,O_RDWR|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK);
    if(probe.fd<0){
        if(errno==ENOENT)return false;
        throw std::runtime_error("Cannot verify the machine xMind owner lock");
    }
    return !probe.acquire();
#endif
}
bool own_process(std::uint32_t pid){
#if defined(_WIN32)
    return pid==GetCurrentProcessId();
#else
    return pid==static_cast<std::uint32_t>(getpid());
#endif
}
void wait_before_retry(Clock::time_point deadline,std::chrono::milliseconds& delay){
    const auto now=Clock::now();
    if(now>=deadline)throw std::runtime_error("The xMind owner did not become ready. No replacement started.");
    std::this_thread::sleep_until(std::min(now+delay,deadline));
    delay=std::min(delay*2,300ms);
}
enum class Phase { starting, ready, stopping };
struct Discovery {
    std::mutex gate;
    WorkspaceOpener open;
    std::string protected_locator;
    std::atomic<Phase> phase{Phase::starting};
    std::atomic<std::uint16_t> web{0};
    std::int64_t ApiVersion()const{return machine_service_version;}
    std::string Status()const{
        switch(phase.load()){
        case Phase::starting:return "starting";
        case Phase::ready:return "ready";
        default:return "stopping";
        }
    }
    std::int64_t WebPort()const{return web.load();}
    std::string WorkspaceLocator(){
        std::lock_guard lock(gate);
        return phase==Phase::ready?protected_locator:std::string{};
    }
    bool OpenWorkspace(std::string key,std::string ticket){
        std::lock_guard lock(gate);
        return phase==Phase::ready&&open&&key.size()==64&&ticket.size()==64&&open(key,ticket);
    }
    BEGIN_PACKAGE(Discovery)
        APISET().AddFunc<0>("ApiVersion",&Discovery::ApiVersion);
        APISET().AddFunc<0>("Status",&Discovery::Status);
        APISET().AddFunc<0>("WebPort",&Discovery::WebPort);
        APISET().AddFunc<0>("WorkspaceLocator",&Discovery::WorkspaceLocator);
        APISET().AddFunc<2>("OpenWorkspace",&Discovery::OpenWorkspace);
    END_PACKAGE
};
Discovery& discovery(){static Discovery service;return service;}
std::optional<ServerObservation> observe_until(Clock::time_point deadline){
    const auto address="lrpc:"+std::to_string(machine_server_port);
    X::Runtime runtime;
    const auto probe=[&]{
        X3LrpcEndpointInfo info{};info.size=sizeof(info);
        if(x3_runtime_probe_remote(runtime.get(),address.c_str(),100,&info)!=X3_STATUS_OK)
            throw std::runtime_error("Cannot probe xMind server ownership");
        return info;
    };
    const auto before=probe();
    if(!before.pid)return {};
    const auto limit=std::min(deadline,Clock::now()+discovery_budget);
    const auto remaining=std::chrono::ceil<std::chrono::milliseconds>(limit-Clock::now());
    if(remaining<=0ms)throw std::runtime_error("xMind server discovery timed out");
    const auto changed=[&]{
        const auto after=probe();
        return before.pid!=after.pid||before.session_id!=after.session_id;
    };
    try{
        X::LrpcDeadline scope(static_cast<std::uint32_t>(remaining.count()));
        const auto host=runtime.ImportRemote("xmind_host",address.c_str());
        const auto call=[&](const char* name){
            X::Value value;
            if(!host[name].Call(std::vector<X::Value>{},value))
                throw std::runtime_error("The machine IPC endpoint did not answer the xMind discovery request");
            return value;
        };
        const auto version=call("ApiVersion");
        if(!version.IsInt64()||version.ToInt64()!=machine_service_version)
            throw std::runtime_error("Incompatible xMind service version");
        const auto status=call("Status"),port=call("WebPort");
        if(!status.IsString()||!port.IsInt64())throw std::runtime_error("Invalid xMind discovery response types");
        const auto state=status.ToString();
        const auto web=port.ToInt64();
        if((state!="starting"&&state!="ready"&&state!="stopping")||web<0||web>65535||!before.session_id)
            throw std::runtime_error("Invalid xMind discovery metadata");
        if(!own_process(before.pid)&&!owner_lock_held())
            throw std::runtime_error("The xMind IPC endpoint has no machine owner lock");
        if(changed())return {};
        return ServerObservation{before.pid,before.session_id,state,static_cast<std::uint16_t>(web)};
    }catch(const std::exception&){
        // A peer that exited during the read no longer owns its generation.
        // A live, incompatible or silent peer must never trigger a fallback.
        if(changed())return {};
        // A transport can report disconnect just before the OS marks the
        // process dead. Recheck identity once, without repeating the call.
        // This also accounts for early wakeups of millisecond transport waits.
        if(Clock::now()<limit){
            std::this_thread::sleep_until(std::min(limit,Clock::now()+50ms));
            if(changed())return {};
        }
        if(Clock::now()>=limit)
            throw std::runtime_error("xMind discovery timed out waiting for the existing owner");
        throw;
    }
}
}
std::optional<ServerObservation> observe_machine_server(){
    return observe_until(Clock::now()+discovery_budget);
}
std::optional<ServerObservation> wait_for_machine_server(){
    const auto deadline=Clock::now()+startup_budget;
    auto delay=25ms;
    for(;;){
        const auto owner=observe_until(deadline);
        if(owner&&(owner->state=="ready"||own_process(owner->pid)))return owner;
        if(!owner&&!owner_lock_held())return {};
        wait_before_retry(deadline,delay);
    }
}
bool acquire_machine_server(){
    static MachineLock lock;
    const auto deadline=Clock::now()+startup_budget;
    auto delay=25ms;
    while(!lock.acquire()){
        if(const auto owner=observe_until(deadline);owner&&owner->state=="ready")return false;
        wait_before_retry(deadline,delay);
    }
    auto& service=discovery();
    configure_xmind_ipc_port(machine_server_port);
    auto& runtime=xmind_ipc_runtime();
    auto package=runtime.RegisterPackage("xmind_host",service);
    runtime.RegisterRemoteObject("xmind_host",package);
    (void)xmind_ipc_port();
    return true;
}
void publish_machine_ready(){discovery().phase=Phase::ready;}
void publish_machine_stopping(){discovery().phase=Phase::stopping;discovery().web=0;}
void publish_machine_web_port(std::uint16_t port){discovery().web=port;}
void set_machine_workspace_opener(WorkspaceOpener open,std::string protected_locator){
    auto& service=discovery();std::lock_guard lock(service.gate);service.open=std::move(open);
    service.protected_locator=std::move(protected_locator);
}
std::string machine_workspace_locator(const ServerObservation& owner){
    const auto endpoint="lrpc:"+std::to_string(machine_server_port);
    X::Runtime runtime;
    const auto verify=[&]{
        X3LrpcEndpointInfo info{};info.size=sizeof(info);
        if(x3_runtime_probe_remote(runtime.get(),endpoint.c_str(),1000,&info)!=X3_STATUS_OK||
           info.pid!=owner.pid||info.session_id!=owner.generation)
            throw std::runtime_error("The xMind server changed during workspace discovery");
    };
    verify();
    X::LrpcDeadline scope(5000);
    auto host=runtime.ImportRemote("xmind_host",endpoint.c_str());
    X::Value result;
    if(!host["WorkspaceLocator"].Call(std::vector<X::Value>{},result)||!result.IsString())
        throw std::runtime_error("This server does not support managed workspace discovery");
    verify();
    return result.ToString();
}
bool request_machine_workspace(const ServerObservation& owner,const std::string& key,const std::string& ticket){
    const auto endpoint="lrpc:"+std::to_string(machine_server_port);
    X::Runtime runtime;
    X3LrpcEndpointInfo info{};info.size=sizeof(info);
    if(x3_runtime_probe_remote(runtime.get(),endpoint.c_str(),1000,&info)!=X3_STATUS_OK||
       info.pid!=owner.pid||info.session_id!=owner.generation)return false;
    X::LrpcDeadline scope(30000);
    auto host=runtime.ImportRemote("xmind_host",endpoint.c_str());
    X::Value result;
    return host["OpenWorkspace"].Call({X::Value(runtime,key),X::Value(runtime,ticket)},result)&&result.ToInt64()!=0;
}
}

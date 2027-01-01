#define NOMINMAX
#include "../src/windows_service_lifecycle.hpp"
#include "../src/windows_service_token.hpp"
#include "../src/windows_tray_link.hpp"
#include <atomic>
#include <chrono>
#include <future>
#include <iostream>
#include <vector>

namespace {
using namespace agentflow::windows_service;
using namespace std::chrono_literals;
bool service_account(){
    BYTE account[SECURITY_MAX_SID_SIZE]{},admins[SECURITY_MAX_SID_SIZE]{};
    DWORD size=sizeof(admins);
    if(!CreateWellKnownSid(WinBuiltinAdministratorsSid,nullptr,admins,&size))return false;
    TOKEN_GROUPS groups{};
    for(auto kind:{WinLocalSystemSid,WinLocalServiceSid,WinNetworkServiceSid}){
        size=sizeof(account);
        if(!CreateWellKnownSid(kind,nullptr,account,&size)||permitted_owner(account,groups))return false;
    }
    // A placeholder SID tests group policy independently of the local user.
    size=sizeof(account);
    if(!CreateWellKnownSid(WinBuiltinUsersSid,nullptr,account,&size))return false;
    groups.GroupCount=1;
    groups.Groups[0]={admins,SE_GROUP_ENABLED};
    if(permitted_owner(account,groups))return false;
    groups.Groups[0].Attributes=0;
    if(permitted_owner(account,groups))return false;
    groups.Groups[0].Attributes=SE_GROUP_USE_FOR_DENY_ONLY;
    return permitted_owner(account,groups);
}
bool service_privileges(){
    struct Token {
        HANDLE value=nullptr;
        ~Token(){if(value)CloseHandle(value);}
    } source,copy,read_only;
    if(!OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY|TOKEN_DUPLICATE,&source.value)||
       !DuplicateTokenEx(source.value,TOKEN_QUERY|TOKEN_ADJUST_PRIVILEGES,nullptr,
                         SecurityImpersonation,TokenPrimary,&copy.value))return false;
    if(permitted_owner(copy.value)!=permitted_owner(source.value))return false;
    const auto original=token_information(source.value,TokenPrivileges);
    const auto before=token_information(copy.value,TokenPrivileges);
    const auto& initial=*reinterpret_cast<const TOKEN_PRIVILEGES*>(before.data());
    LUID traverse{};
    if(!LookupPrivilegeValueW(nullptr,L"SeChangeNotifyPrivilege",&traverse))return false;
    const auto matches=[&](const LUID& id){
        return id.HighPart==traverse.HighPart&&id.LowPart==traverse.LowPart;
    };
    DWORD expected=0;
    for(DWORD i=0;i<initial.PrivilegeCount;++i)
        if(matches(initial.Privileges[i].Luid))++expected;
    if(initial.PrivilegeCount>expected){
        if(!DuplicateHandle(GetCurrentProcess(),copy.value,GetCurrentProcess(),
                            &read_only.value,TOKEN_QUERY,FALSE,0))return false;
        try{restrict_privileges(read_only.value);return false;}catch(const std::runtime_error&){}
        if(before!=token_information(copy.value,TokenPrivileges))return false;
        std::cout<<"Query-only token rejected before startup\n";
    }
    restrict_privileges(copy.value);
    restrict_privileges(copy.value);
    const auto after=token_information(copy.value,TokenPrivileges);
    const auto& reduced=*reinterpret_cast<const TOKEN_PRIVILEGES*>(after.data());
    if(reduced.PrivilegeCount!=expected||
       (expected&&!matches(reduced.Privileges[0].Luid)))return false;
    if(original!=token_information(source.value,TokenPrivileges))return false;
    try{restrict_privileges(nullptr);return false;}catch(const std::runtime_error&){}
    std::cout<<"Duplicate token privileges "<<initial.PrivilegeCount<<" -> "<<reduced.PrivilegeCount
             <<"; original token unchanged\n";
    return true;
}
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
bool desktop_reconnect(){
    SERVICE_STATUS_PROCESS scm{};
    scm.dwCurrentState=SERVICE_RUNNING;
    scm.dwProcessId=712;
    int queries=0;
    const auto query=[&]{++queries;return scm;};
    const agentflow::ServerObservation first{712,23,"ready",4001},second{713,24,"ready",4002};
    const auto disconnect=[]()->std::optional<agentflow::ServerObservation>{
        throw std::runtime_error("Discovery disconnected");
    };
    // A live, nonresponding owner is still an error. A confirmed replacement
    // or scheduled recovery may be observed again without starting a server.
    try{(void)sample(query,disconnect,true);return false;}catch(const std::runtime_error&){}
    if(queries!=2)return false;
    auto replaced=sample(query,[&]{scm.dwProcessId=713;return disconnect();},true);
    if(replaced.owner||replaced.decision!=Decision::wait)return false;
    for(const bool failed:{true,false}){
        scm.dwCurrentState=SERVICE_RUNNING;
        const auto stopped=sample(query,[&]{
            scm.dwCurrentState=SERVICE_STOPPED;
            scm.dwWin32ExitCode=failed?ERROR_PROCESS_ABORTED:NO_ERROR;
            return disconnect();
        },true);
        if(stopped.owner||stopped.decision!=(failed?Decision::wait:Decision::unavailable))return false;
    }
    scm.dwCurrentState=SERVICE_RUNNING;
    scm.dwProcessId=first.pid;
    agentflow::TrayLink link;
    // Simulate a click arriving while an earlier discovery is in flight.
    const auto old=link.poll([&]{link.request();return sample(query,[&]{return first;},false).owner;});
    if(old.open||old.port!=4001||!link.pending())return false;
    scm.dwProcessId=second.pid;
    const auto current=link.poll([&]{return sample(query,[&]{return second;},false).owner;});
    if(!current.open||current.port!=4002||link.pending())return false;
    link.request();
    const auto stale=link.poll([&]{return sample(query,[&]{return first;},false).owner;});
    if(stale.open||stale.port!=-1||link.pending())return false;
    link.request();
    if(link.poll(disconnect).open||link.pending())return false;
    const auto reconnected=link.poll([&]{return sample(query,[&]{return second;},false).owner;});
    if(reconnected.open||reconnected.port!=4002)return false;
    for(const auto& invalid:{agentflow::ServerObservation{713,0,"ready",4002},
                             agentflow::ServerObservation{713,24,"stopping",4002},
                             agentflow::ServerObservation{713,24,"ready",0}}){
        link.request();
        if(link.poll([&]{return std::optional{invalid};}).open||link.pending())return false;
    }
    return true;
}
bool service_diagnostics(){
    using agentflow::ServicePhase;
    using agentflow::TrayLink;
    SERVICE_STATUS_PROCESS scm{};
    scm.dwProcessId=712;
    const auto query=[&]{return scm;};
    const agentflow::ServerObservation live{712,23,"ready",4001};
    unsigned probes=0;
    const auto probe=[&]{++probes;return live;};
    const auto expect=[&](DWORD state,DWORD code,ServicePhase phase,const char* name,const wchar_t* title){
        scm.dwCurrentState=state;
        scm.dwWin32ExitCode=code;
        const auto result=sample(query,probe,false);
        return !result.owner&&result.service.phase==phase&&result.service.name()==std::string_view(name)&&
               result.service.win32_exit_code==(state==SERVICE_STOPPED?code:NO_ERROR)&&
               TrayLink::title(phase,false)==std::wstring_view(title);
    };
    if(!expect(SERVICE_START_PENDING,ERROR_PROCESS_ABORTED,ServicePhase::starting,"starting",L"xMind Server - Starting")||
       !expect(SERVICE_STOP_PENDING,NO_ERROR,ServicePhase::stopping,"stopping",L"xMind Server - Stopping")||
       !expect(SERVICE_STOPPED,NO_ERROR,ServicePhase::stopped,"stopped",L"xMind Server - Stopped")||
       !expect(SERVICE_STOPPED,ERROR_PROCESS_ABORTED,ServicePhase::failed,"failed",L"xMind Server - Service failed. Check Windows Services")||
       probes!=0)return false;
    // A failed owner may be awaiting SCM recovery. The failure must still
    // be visible, without claiming that Windows scheduled another attempt.
    const auto waiting=sample(query,probe,true);
    if(waiting.decision!=Decision::wait||waiting.owner||waiting.service.phase!=ServicePhase::failed||probes)return false;
    scm.dwCurrentState=SERVICE_RUNNING;
    const auto stopped=sample(query,[&]{scm.dwCurrentState=SERVICE_STOPPED;return live;},false);
    if(stopped.owner||stopped.service.phase!=ServicePhase::failed||stopped.service.win32_exit_code!=ERROR_PROCESS_ABORTED)return false;
    scm.dwCurrentState=SERVICE_RUNNING;
    const auto changing=sample(query,[&]{++scm.dwProcessId;return live;},false);
    if(changing.owner||changing.service.phase!=ServicePhase::changing)return false;
    const auto ready=sample(query,[&]{return agentflow::ServerObservation{713,24,"ready",4002};},false);
    return ready.owner&&ready.owner->web_port==4002&&ready.service.phase==ServicePhase::running&&
           ready.service.win32_exit_code==0&&std::wstring_view(TrayLink::title(ready.service.phase,true))==L"xMind Server - Connected";
}
bool discovery_races(){
    SERVICE_STATUS_PROCESS scm{};
    scm.dwCurrentState=SERVICE_RUNNING;
    scm.dwProcessId=712;
    const agentflow::ServerObservation first{712,23,"ready",4001},second{713,24,"ready",4002};
    int queries=0,probes=0;
    auto query=[&]{++queries;return scm;};
    const auto moved=sample(query,[&]{
        ++probes;
        scm.dwProcessId=second.pid;
        return first;
    },true);
    if(queries!=2||probes!=1||moved.decision!=Decision::wait||moved.owner)return false;
    // The previous port must be discarded even if the IPC reply was ready.
    const auto fresh=sample(query,[&]{++probes;return second;},true);
    if(queries!=4||probes!=2||fresh.decision!=Decision::attach||!fresh.owner||
       fresh.owner->pid!=second.pid||fresh.owner->generation!=second.generation||
       fresh.owner->web_port!=second.web_port)return false;
    const auto stale=sample(query,[&]{return first;},false);
    if(stale.decision!=Decision::mismatch||stale.owner)return false;
    const auto no_generation=sample(query,[&]{auto bad=second;bad.generation=0;return bad;},true);
    if(no_generation.decision!=Decision::mismatch||no_generation.owner)return false;
    for(bool failed:{false,true}){
        scm.dwCurrentState=SERVICE_RUNNING;
        scm.dwWin32ExitCode=NO_ERROR;
        const auto stopped=sample(query,[&]{
            scm.dwCurrentState=SERVICE_STOPPED;
            if(failed)scm.dwWin32ExitCode=ERROR_PROCESS_ABORTED;
            return second;
        },true);
        if(stopped.owner||stopped.decision!=(failed?Decision::wait:Decision::unavailable))return false;
        const auto offline=sample(query,[&]{++probes;return second;},false);
        if(offline.owner||offline.decision!=Decision::unavailable||probes!=2)return false;
    }
    scm.dwCurrentState=SERVICE_START_PENDING;
    const auto starting=sample(query,[&]{++probes;return second;},false);
    return !starting.owner&&starting.decision==Decision::wait&&probes==2;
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
    if(!discovery_races())return 11;
    if(!desktop_reconnect())return 12;
    if(!service_diagnostics())return 14;
    if(!service_account()||!service_privileges())return 13;
    DWORD delay=0;
    for(size_t i=0;i+1<recovery.size();++i){
        if(recovery[i].Type!=SC_ACTION_RESTART||recovery[i].Delay<=delay)return 7;
        delay=recovery[i].Delay;
    }
    if(!delay||recovery.back().Type!=SC_ACTION_NONE)return 8;
    std::cout<<"SCM ownership, discovery races, progress, nonblocking stop, cleanup failure and recovery passed\n";
}

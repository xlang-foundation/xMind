#pragma once
#include <cerrno>
#include <ctime>
#include <csignal>
#include <string_view>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

namespace agentflow {
inline constexpr int foreground_interrupt_ms=500;
inline constexpr char foreground_guard_arg[]="--internal-foreground-guard";

inline bool leave_command_group(pid_t owner_group){
    if(owner_group>0&&owner_group!=::getpgrp()&&::setpgid(0,owner_group)==0)return true;
    // A Linux process started directly by init can inherit PGID 0.
    // setpgid(0,0) would leave us leading the command group. Create a
    // temporary group in our session and join it before its leader exits.
    int gate[2];
    if(::pipe(gate)!=0)return false;
    const auto leader=::fork();
    if(leader==0){
        ::close(gate[1]);
        ::close(STDIN_FILENO);
        char unused;
        while(::read(gate[0],&unused,1)<0&&errno==EINTR){}
        ::_exit(0);
    }
    ::close(gate[0]);
    const bool joined=leader>0&&::setpgid(leader,leader)==0&&::setpgid(0,leader)==0;
    ::close(gate[1]);
    if(leader>0)while(::waitpid(leader,nullptr,0)<0&&errno==EINTR){}
    return joined;
}

// Invoked in a separate process group before the command joins it. No
// supplied PID, executable, workspace or credential is accepted here.
inline int foreground_guard_main(){
    sockaddr_storage address{};
    socklen_t size=sizeof(address);
    const pid_t group=::getpid();
    const pid_t owner_group=::getpgid(::getppid());
    if(group<=1||group!=::getpgrp()||
       ::getsockname(STDIN_FILENO,reinterpret_cast<sockaddr*>(&address),&size)!=0||
       address.ss_family!=AF_UNIX)return 2;
    // Orphaning a group with a stopped member can deliver SIGHUP before
    // socket EOF. Keep the guard alive to finish the bounded shutdown.
    if(::signal(SIGHUP,SIG_IGN)==SIG_ERR||::signal(SIGINT,SIG_IGN)==SIG_ERR)return 2;
    if(::send(STDIN_FILENO,"R",1,MSG_NOSIGNAL)!=1)return 2;
    char message{};
    ssize_t n;
    bool parked=false;
    for(;;){
        do{n=::read(STDIN_FILENO,&message,1);}while(n<0&&errno==EINTR);
        if(n==1&&message=='D')return 0;
        // Leave the command group so the owner can probe for remaining
        // workers. Our live PID still prevents reuse of the original ID.
        if(n!=1||message!='P'||parked||!leave_command_group(owner_group)||
           ::send(STDIN_FILENO,"P",1,MSG_NOSIGNAL)!=1)break;
        parked=true;
    }
    // The owner died or lost its control socket. The group ID cannot be
    // reused while this leader is alive. Terminate only our own group.
    ::kill(-group,SIGINT);
    // On socket loss the OS need not have continued a stopped driver.
    // Let it forward the pending interrupt before escalation. After parking
    // the driver is gone and only the original group's workers remain.
    if(!parked)::kill(-group,SIGCONT);
    timespec delay{0,foreground_interrupt_ms*1000000L};
    while(::nanosleep(&delay,&delay)<0&&errno==EINTR){}
    ::kill(-group,SIGKILL);
    return 1;
}
}

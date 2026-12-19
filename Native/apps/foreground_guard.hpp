#pragma once
#include <cerrno>
#include <ctime>
#include <csignal>
#include <string_view>
#include <sys/socket.h>
#include <unistd.h>

namespace agentflow {
inline constexpr int foreground_interrupt_ms=500;
inline constexpr char foreground_guard_arg[]="--internal-foreground-guard";

// Invoked in a separate process group before the command joins it. No
// supplied PID, executable, workspace or credential is accepted here.
inline int foreground_guard_main(){
    sockaddr_storage address{};
    socklen_t size=sizeof(address);
    if(::getpid()!=::getpgrp()||
       ::getsockname(STDIN_FILENO,reinterpret_cast<sockaddr*>(&address),&size)!=0||
       address.ss_family!=AF_UNIX)return 2;
    // Keep the group ID pinned throughout a cooperative interrupt.
    if(::signal(SIGINT,SIG_IGN)==SIG_ERR)return 2;
    if(::send(STDIN_FILENO,"R",1,MSG_NOSIGNAL)!=1)return 2;
    char message{};
    ssize_t n;
    do{n=::read(STDIN_FILENO,&message,1);}while(n<0&&errno==EINTR);
    if(n==1&&message=='D')return 0;
    // The owner died or lost its control socket. The group ID cannot be
    // reused while this leader is alive. Terminate only our own group.
    ::kill(0,SIGINT);
    timespec delay{0,foreground_interrupt_ms*1000000L};
    while(::nanosleep(&delay,&delay)<0&&errno==EINTR){}
    ::kill(0,SIGKILL);
    return 1;
}
}

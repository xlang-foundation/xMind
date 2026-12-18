// Run without an xLang SDK on the POSIX source-contract matrix. The linked
// owner-loss tests also exercise dispatch, approval and journal recovery.
#include "../apps/foreground_guard.hpp"
#include <chrono>
#include <iostream>
#include <poll.h>
#include <stdexcept>
#include <sys/wait.h>

namespace {
using namespace std::chrono_literals;

void require(bool ok,const char* message){
    if(!ok)throw std::runtime_error(message);
}

// Keep both fixture children directly waitable even on Linux containers
// without a subreaper. Never signal an inherited process group on failure.
struct Child {
    pid_t pid=-1;
    Child()=default;
    Child(const Child&)=delete;
    ~Child(){
        if(pid>0){
            ::kill(pid,SIGKILL);
            while(::waitpid(pid,nullptr,0)<0&&errno==EINTR){}
        }
    }
    int collect(){
        const auto deadline=std::chrono::steady_clock::now()+3s;
        do{
            int status=0;
            const auto got=::waitpid(pid,&status,WNOHANG);
            if(got==pid){pid=-1;return status;}
            require(got==0||(got<0&&errno==EINTR),"cannot collect fixture child");
            ::poll(nullptr,0,5);
        }while(std::chrono::steady_clock::now()<deadline);
        throw std::runtime_error("fixture child survived guard deadline");
    }
};

void check(bool release){
    int fd[2];
    require(::socketpair(AF_UNIX,SOCK_STREAM,0,fd)==0,"control socket");
    Child guard,worker;
    guard.pid=::fork();
    require(guard.pid>=0,"fork guard");
    if(!guard.pid){
        ::close(fd[0]);
        if(::setpgid(0,0)!=0||::dup2(fd[1],STDIN_FILENO)<0)_exit(3);
        if(fd[1]!=STDIN_FILENO)::close(fd[1]);
        _exit(agentflow::foreground_guard_main());
    }
    ::close(fd[1]);
    pollfd ready{fd[0],POLLIN,0};
    char ack=0;
    require(::poll(&ready,1,3000)==1&&::read(fd[0],&ack,1)==1&&ack=='R',"missing readiness");
    require(::getpgid(guard.pid)==guard.pid,"guard did not lead an isolated group");
    if(release){
        require(::send(fd[0],"D",1,MSG_NOSIGNAL)==1,"release guard");
    }else{
        worker.pid=::fork();
        require(worker.pid>=0,"fork worker");
        if(!worker.pid){
            ::close(fd[0]);
            ::alarm(8);
            for(;;)::pause();
        }
        require(::setpgid(worker.pid,guard.pid)==0,"join guarded group");
    }
    ::close(fd[0]);
    const auto status=guard.collect();
    if(release){
        require(WIFEXITED(status)&&WEXITSTATUS(status)==0,"clean release failed");
    }else{
        require(WIFSIGNALED(status)&&WTERMSIG(status)==SIGKILL,"guard ignored disconnect");
        const auto child=worker.collect();
        require(WIFSIGNALED(child)&&WTERMSIG(child)==SIGKILL,"worker survived disconnect");
    }
}
}

int main(){
    try{
        check(true);
        check(false);
        std::cout<<"Guard release and owner disconnect passed\n";
    }catch(const std::exception& e){
        std::cerr<<e.what()<<'\n';
        return 1;
    }
}

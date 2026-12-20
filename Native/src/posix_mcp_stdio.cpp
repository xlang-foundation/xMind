#include "agentflow/mcp_stdio.hpp"
#include <cerrno>
#include <csignal>
#include <fcntl.h>
#include <poll.h>
#include <spawn.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

namespace agentflow {
namespace {
void check(int rc){if(rc)throw McpTransportError("Could not configure MCP process");}
struct Pair {
    int fd[2];
    Pair(){check(socketpair(AF_UNIX,SOCK_STREAM,0,fd));}
    ~Pair(){for(int n:fd)if(n>=0)close(n);}
};
struct Actions {
    posix_spawn_file_actions_t actions;
    posix_spawnattr_t attr;
    Actions(){
        check(posix_spawn_file_actions_init(&actions));
        if(posix_spawnattr_init(&attr)){posix_spawn_file_actions_destroy(&actions);throw McpTransportError("Invalid spawn attributes");}
    }
    ~Actions(){posix_spawnattr_destroy(&attr);posix_spawn_file_actions_destroy(&actions);}
};
}
struct McpStdioProcess::Impl {
    int fd=-1;
    pid_t pid=-1;
    McpStdioStatus state{};
    // Observe the exact child without reaping it. The group leader must
    // remain reserved until shutdown has retired any descendants.
    std::optional<McpStdioStatus> observe() const {
        auto result=state;
        siginfo_t info{};
        int rc;
        do{rc=waitid(P_PID,pid,&info,WEXITED|WNOHANG|WNOWAIT);}while(rc<0&&errno==EINTR);
        if(rc<0)return std::nullopt;
        if(info.si_pid==pid){
            if(info.si_code==CLD_EXITED)result.exit_code=info.si_status;
            else result.faulted=true;
        }
        return result;
    }
    bool wait(short events,Deadline end,std::stop_token stop){
        for(;;){
            if(stop.stop_requested())throw McpTransportCancelled("MCP cancelled");
            if(std::chrono::steady_clock::now()>=end)throw McpTransportTimeout("MCP deadline");
            if(fd<0)throw McpTransportError("Closed MCP channel");
            pollfd poller{fd,events,0};
            const auto n=poll(&poller,1,15);
            if(n<0){
                if(errno==EINTR)continue;
                throw McpTransportError("MCP poll failed");
            }
            if(n>0&&events==POLLIN)return true;
            // A helper can inherit the socket and keep it open after the
            // negotiated peer dies. Never send more work to a known exit.
            const auto peer=observe();
            if(!peer||peer->faulted||peer->exit_code)return false;
            if(n>0)return true;
        }
    }
};
McpStdioProcess::McpStdioProcess(const McpStdioConfiguration& c):impl_(std::make_unique<Impl>()){
    if(c.process_memory_limit||c.process_cpu_limit.count()||c.active_process_limit||
       !c.executable.starts_with('/')||!c.working_directory.starts_with('/')||c.stdout_buffer_limit!=4194304)
        throw McpTransportError("Unsupported MCP configuration");
    Pair pair;
    for(auto fd:pair.fd){
        if(fd<=STDERR_FILENO)throw McpTransportError("Invalid MCP descriptor");
        check(fcntl(fd,F_SETFD,FD_CLOEXEC));
    }
    check(fcntl(pair.fd[0],F_SETFL,O_NONBLOCK));
    Actions a;
    check(posix_spawn_file_actions_addchdir_np(&a.actions,c.working_directory.c_str()));
    check(posix_spawn_file_actions_adddup2(&a.actions,pair.fd[1],0));
    check(posix_spawn_file_actions_adddup2(&a.actions,pair.fd[1],1));
    check(posix_spawn_file_actions_addopen(&a.actions,2,"/dev/null",O_WRONLY,0));
#ifdef __APPLE__
    int yes=1;
    check(setsockopt(pair.fd[0],SOL_SOCKET,SO_NOSIGPIPE,&yes,sizeof yes));
    check(posix_spawnattr_setflags(&a.attr,POSIX_SPAWN_SETPGROUP|POSIX_SPAWN_CLOEXEC_DEFAULT));
#else
    check(posix_spawn_file_actions_addclosefrom_np(&a.actions,3));
    check(posix_spawnattr_setflags(&a.attr,POSIX_SPAWN_SETPGROUP));
#endif
    check(posix_spawnattr_setpgroup(&a.attr,0));
    auto args=c.arguments;
    args.insert(args.begin(),c.executable);
    std::vector<std::string> variables;
    for(const auto& [name,value]:c.environment)variables.push_back(name+"="+value);
    std::vector<char*> argv,env;
    for(auto& s:args)argv.push_back(s.data());
    for(auto& s:variables)env.push_back(s.data());
    argv.push_back(nullptr);
    env.push_back(nullptr);
    check(posix_spawn(&impl_->pid,c.executable.c_str(),&a.actions,&a.attr,argv.data(),env.data()));
    impl_->state.pid=impl_->pid;
    impl_->fd=std::exchange(pair.fd[0],-1);
}
McpStdioProcess::~McpStdioProcess(){shutdown();}
McpStdioStatus McpStdioProcess::status()const{
    if(impl_->state.closed)return impl_->state;
    if(auto observed=impl_->observe())return *observed;
    auto failed=impl_->state;
    failed.faulted=true;
    return failed;
}
void McpStdioProcess::shutdown()noexcept{
    if(impl_->state.closed)return;
    impl_->state.closed=true;
    ::shutdown(impl_->fd,SHUT_WR);
    // Allow the peer to consume cancellation and EOF. Keep the PID reserved
    // until group cleanup so that it cannot be recycled before the signal.
    const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(1);
    while(std::chrono::steady_clock::now()<deadline){
        const auto observed=impl_->observe();
        if(!observed||observed->faulted||observed->exit_code)break;
        pollfd p{impl_->fd,POLLIN,0};
        if(poll(&p,1,10)>0){
            char bytes[4096];
            if(recv(impl_->fd,bytes,sizeof bytes,0)<=0)poll(nullptr,0,5);
        }
    }
    close(std::exchange(impl_->fd,-1));
    // A child reaped outside this owner no longer pins its process group.
    if(!impl_->observe()){impl_->state.faulted=true;return;}
    kill(-impl_->pid,SIGKILL);
    int status=0;
    while(waitpid(impl_->pid,&status,0)<0){if(errno!=EINTR)return;}
    if(WIFEXITED(status))impl_->state.exit_code=WEXITSTATUS(status);
    else impl_->state.faulted=true;
}
void McpStdioProcess::write(std::string_view bytes,Deadline end,std::stop_token stop){
    while(!bytes.empty()){
        if(!impl_->wait(POLLOUT,end,stop))throw McpTransportError("MCP peer exited");
        auto n=send(impl_->fd,bytes.data(),bytes.size(),MSG_NOSIGNAL);
        if(n<0 && (errno==EINTR||errno==EAGAIN))continue;
        if(n<=0)throw McpTransportError("MCP write failed");
        bytes.remove_prefix(n);
    }
}
std::optional<std::string> McpStdioProcess::read(Deadline end,std::stop_token stop){
    for(;;){
        const bool readable=impl_->wait(POLLIN,end,stop);
        // A final frame may have arrived between poll and waitid. Drain
        // available bytes before reporting EOF to the protocol decoder.
        char buf[8192];
        auto n=recv(impl_->fd,buf,sizeof buf,0);
        if(n<0&&errno==EAGAIN&&!readable)return {};
        if(n<0 && (errno==EINTR||errno==EAGAIN))continue;
        if(n<0)throw McpTransportError("MCP read failed");
        if(n==0)return {};
        return std::string(buf,n);
    }
}
}

// Included inside agent_worker.cpp's anonymous namespace on POSIX.
struct WorkerFd {
    int fd=-1;
    WorkerFd()=default;
    WorkerFd(const WorkerFd&)=delete;
    ~WorkerFd(){reset();}
    void reset(){if(fd>=0)close(fd);fd=-1;}
};
struct WorkerSession {
    std::timed_mutex invocation;
    std::mutex process_mutex;
    pid_t process=-1;
    WorkerFd lifetime;
    std::uint32_t port=0;
    std::array<unsigned char,32> secret{};
    ~WorkerSession(){retire();}
    std::uint64_t listener_id=0;
    pid_t identity=-1;
    bool reaped=false;
    pid_t pid() const{return identity;}
    bool alive(){
        std::lock_guard lock(process_mutex);
        return poll_child();
    }
    bool poll_child() {
        if(process<=0)return false;
        // A SIGKILL bypasses the worker's owner monitor. Confirm its exact
        // listener while the zombie still reserves its PID, then unlink it.
        siginfo_t child{};
        if(waitid(P_PID,process,&child,WEXITED|WNOHANG|WNOWAIT)==0){
            if(!child.si_pid)return true;
            if(listener_id&&lifetime.fd>=0){
                try{
                    X::Runtime probe;
                    X3LrpcEndpointInfo info{};info.size=sizeof(info);
                    const auto endpoint="lrpc:"+std::to_string(port);
                    if(x3_runtime_probe_remote(probe.get(),endpoint.c_str(),0,&info)==X3_STATUS_OK&&
                       info.pid==process&&info.session_id==listener_id)
                        shm_unlink(("/xlang3_lrpc_"+std::to_string(port)).c_str());
                }catch(...){/* Reaping must still proceed if the transport failed. */}
            }
        }
        int status=0;
        pid_t result;
        do{result=waitpid(process,&status,WNOHANG);}while(result<0&&errno==EINTR);
        if(result==0)return true;
        reaped=result==process;
        process=-1;
        return false;
    }
    void stop_process(){
        std::lock_guard lock(process_mutex);
        if(process>0){
            // Let the lifetime monitor unlink its shared-memory endpoint, even
            // during an active invocation. Bound shutdown if it cannot run.
            lifetime.reset();
            for(int i=0;i<40&&poll_child();++i)
                std::this_thread::sleep_for(std::chrono::milliseconds(5));
            if(process<=0)return;
            kill(-process,SIGKILL);
            kill(process,SIGKILL);
            pid_t result;
            do{result=waitpid(process,nullptr,0);}while(result<0&&errno==EINTR);
            reaped=result==process;
            process=-1;
        }
    }
    void retire(WorkerEffect* effect=nullptr){
        stop_process();
        lifetime.reset();
        if(effect&&effect->dispatched&&reaped&&identity>0)
            effect->group_retired=kill(-identity,0)<0&&errno==ESRCH;
        identity=-1;
        reaped=false;
        listener_id=0;
        port=0;
        clear_secret(secret);
    }
};

struct WorkerSpawn {
    posix_spawn_file_actions_t actions;
    posix_spawnattr_t attr;
    static void check(int error){
        if(error)throw std::system_error(error,std::generic_category(),"Cannot launch private xMind worker");
    }
    WorkerSpawn(){
        check(posix_spawn_file_actions_init(&actions));
        const int error=posix_spawnattr_init(&attr);
        if(error){posix_spawn_file_actions_destroy(&actions);check(error);}
    }
    ~WorkerSpawn(){posix_spawn_file_actions_destroy(&actions);posix_spawnattr_destroy(&attr);}
    WorkerSpawn(const WorkerSpawn&)=delete;
};

void spawn_worker(WorkerSession& session,const std::filesystem::path& binary,
    const std::string& modules,const std::string& stdlib,const std::string& root,
    const std::string& module,const std::string& function){
    if(!binary.is_absolute())throw std::invalid_argument("Worker executable must be absolute");
    std::uint32_t random=0;
    if(getentropy(&random,sizeof(random))||getentropy(session.secret.data(),session.secret.size()))
        throw std::runtime_error("Cannot create private worker capability");
    session.port=20000+random%40000;
    std::vector<std::string> args{binary.string(),"worker","--agent-port",std::to_string(session.port),
        "--modules",modules,"--stdlib",stdlib,"--code-root",root,"--module",module,"--function",function};
    std::vector<char*> argv;
    for(auto& arg:args){
        if(arg.empty()||arg.size()>32768||arg.find('\0')!=std::string::npos)
            throw std::invalid_argument("Invalid worker launch argument");
        argv.push_back(arg.data());
    }
    argv.push_back(nullptr);

    // Write before spawn while we hold both ends. The private pipe is also
    // a lifetime signal. The worker exits on EOF if its owner crashes.
    int ends[2];
#ifdef __APPLE__
    if(pipe(ends))
#else
    if(pipe2(ends,O_CLOEXEC))
#endif
        throw std::runtime_error("Cannot create private worker channel");
    WorkerFd input;
    input.fd=ends[0];session.lifetime.fd=ends[1];
#ifdef __APPLE__
    for(int fd:ends)if(fcntl(fd,F_SETFD,FD_CLOEXEC)<0)
        throw std::runtime_error("Cannot protect worker channel");
#endif
    if(write(session.lifetime.fd,session.secret.data(),session.secret.size())!=sizeof(session.secret))
        throw std::runtime_error("Cannot deliver private worker capability");
    WorkerSpawn launch;
    auto check=WorkerSpawn::check;
    check(posix_spawn_file_actions_adddup2(&launch.actions,input.fd,STDIN_FILENO));
    for(int fd:{STDOUT_FILENO,STDERR_FILENO})
        check(posix_spawn_file_actions_addopen(&launch.actions,fd,"/dev/null",O_WRONLY,0));
    check(posix_spawn_file_actions_addchdir_np(&launch.actions,binary.parent_path().c_str()));
    check(posix_spawnattr_setpgroup(&launch.attr,0));
#ifdef __APPLE__
    check(posix_spawnattr_setflags(&launch.attr,POSIX_SPAWN_SETPGROUP|POSIX_SPAWN_CLOEXEC_DEFAULT));
#else
    check(posix_spawn_file_actions_addclosefrom_np(&launch.actions,3));
    check(posix_spawnattr_setflags(&launch.attr,POSIX_SPAWN_SETPGROUP));
#endif
    char path[]="PATH=/usr/bin:/bin";
    char* environment[]={path,nullptr};
    pid_t child;
    check(posix_spawn(&child,binary.c_str(),&launch.actions,&launch.attr,argv.data(),environment));
    session.identity=session.process=child;
}

// If initialization throws before listening, the monitor thread is lost
// with the worker. Unlink its reservation during stack unwinding as well.
struct WorkerReservation {
    std::string name;
    ~WorkerReservation(){if(!name.empty())shm_unlink(name.c_str());}
};
void receive_worker_secret(std::array<unsigned char,32>& secret,std::uint32_t port,WorkerReservation& reserved){
    struct stat status{};
    if(fstat(STDIN_FILENO,&status)||!S_ISFIFO(status.st_mode))
        throw std::invalid_argument("Private worker requires an inherited pipe");
    std::size_t offset=0;
    while(offset<secret.size()){
        auto n=read(STDIN_FILENO,secret.data()+offset,secret.size()-offset);
        if(n<0&&errno==EINTR)continue;
        if(n<=0)throw std::runtime_error("Missing private worker capability");
        offset+=n;
    }
    const int owner=fcntl(STDIN_FILENO,F_DUPFD_CLOEXEC,3);
    WorkerFd empty;
    empty.fd=open("/dev/null",O_RDONLY|O_CLOEXEC);
    if(owner<0||empty.fd<0||dup2(empty.fd,STDIN_FILENO)<0)
        throw std::runtime_error("Cannot isolate worker input");
    // xlang3's POSIX listener replaces any mapping at its port. Claim a
    // vacant name first so a collision cannot evict another local listener.
    const auto name="/xlang3_lrpc_"+std::to_string(port);
    WorkerFd reservation;
    reservation.fd=shm_open(name.c_str(),O_CREAT|O_EXCL|O_RDWR,0600);
    if(reservation.fd<0)throw std::runtime_error("Worker endpoint is unavailable");
    reserved.name=name;
    std::thread([owner,name]{
        char byte;
        while(read(owner,&byte,1)<0&&errno==EINTR){}
        shm_unlink(name.c_str());
        if(getpgrp()==getpid())kill(0,SIGKILL);
        _exit(0);
    }).detach();
}

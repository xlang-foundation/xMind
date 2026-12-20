#include "agentflow/saved_test_counts.hpp"
#include "posix_validation.hpp"
#include "foreground_guard.hpp"
#if defined(__APPLE__)
#include <mach-o/dyld.h>
#endif
#include "../src/development_page.hpp"
#include "../src/posix_workspace_files.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/reported_tests.hpp"
#include "agentflow/permission_waiter.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/process_executor.hpp"
#include "agentflow/run_executor.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <array>
#include <cerrno>
#include <csignal>
#include <cstdlib>
#include <fcntl.h>
#include <filesystem>
#include <fstream>
#include <map>
#include <optional>
#include <poll.h>
#include <regex>
#include <curl/curl.h>
#include <future>
#include <netinet/in.h>
#include <thread>
#include <spawn.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

namespace agentflow {
namespace {
using Json = nlohmann::json;
using Clock = std::chrono::steady_clock;
using namespace std::chrono_literals;
constexpr std::size_t output_limit = 32768;
constexpr auto timeout = 120s;
constexpr auto build_tool_timeout = 480s;
constexpr auto compilation_timeout = 1200s;
constexpr auto service_timeout = std::chrono::duration_cast<std::chrono::milliseconds>(8h);

class Fd {
    int value_;
public:
    explicit Fd(int value) : value_(value) {
        if (value_ < 0) throw ProcessBeforeDispatchError("Cannot open validation input or output");
    }
    Fd(const Fd&) = delete;
    Fd(Fd&& other) noexcept : value_(std::exchange(other.value_, -1)) {}
    ~Fd() { close(); }
    int get() const { return value_; }
    void close() { if (value_ >= 0) ::close(std::exchange(value_, -1)); }
};

struct Pipe {
    Fd read, write;
    bool eof = false;
    explicit Pipe(std::pair<Fd,Fd> allocated) : read(std::move(allocated.first)), write(std::move(allocated.second)) {
        if (::fcntl(read.get(), F_SETFL, O_NONBLOCK) != 0) throw ProcessBeforeDispatchError("Cannot select bounded validation output");
    }
    Pipe():Pipe(allocate()) {}
    static std::pair<Fd,Fd> allocate() {
        int handles[2];
        if (::pipe(handles) != 0) throw ProcessBeforeDispatchError("Cannot allocate validation output");
        Fd read(handles[0]), write(handles[1]);
        if (::fcntl(read.get(),F_SETFD,FD_CLOEXEC) != 0 || ::fcntl(write.get(),F_SETFD,FD_CLOEXEC) != 0)
            throw ProcessBeforeDispatchError("Cannot protect validation output descriptors");
        return {std::move(read),std::move(write)};
    }
};

void checked(int status) {
    if (status != 0) throw ProcessBeforeDispatchError("Unable to configure the native validation process");
}
struct SpawnActions {
    posix_spawn_file_actions_t value;
    SpawnActions(){checked(posix_spawn_file_actions_init(&value));}
    ~SpawnActions(){posix_spawn_file_actions_destroy(&value);}
};
struct SpawnAttributes {
    posix_spawnattr_t value;
    SpawnAttributes(){checked(posix_spawnattr_init(&value));}
    ~SpawnAttributes(){posix_spawnattr_destroy(&value);}
};
struct ValidationCommand {std::string id, executable, binding; std::vector<std::string> arguments; std::string xlang3_library{};};

std::string bind_executable(const std::string& path) {
    const Fd file(::open(path.c_str(), O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK));
    struct stat status{};
    if (::fstat(file.get(),&status) != 0 || !S_ISREG(status.st_mode) ||
        (status.st_mode & (S_IWGRP|S_IWOTH)) || !(status.st_mode & S_IXUSR) ||
        status.st_size <= 0 || status.st_size > 256 * 1024 * 1024)
        throw ProcessBeforeDispatchError("Invalid trusted validation executable");
    std::string content(static_cast<std::size_t>(status.st_size), '\0');
    std::size_t offset=0;
    while(offset<content.size()){
        const auto count=::pread(file.get(),content.data()+offset,content.size()-offset,static_cast<off_t>(offset));
        if(count<0&&errno==EINTR)continue;
        if(count<=0)throw ProcessBeforeDispatchError("Cannot read the trusted validation executable");
        offset+=static_cast<std::size_t>(count);
    }
    return "posix-local-executable-v1:"+std::to_string(status.st_dev)+":"+std::to_string(status.st_ino)+":"+context_digest(content);
}

std::string directory_identity(int fd) {
    struct stat status{};
    if(::fstat(fd,&status)!=0||!S_ISDIR(status.st_mode))throw ProcessBeforeDispatchError("Cannot identify validation working directory");
    return "posix-local-file-v1:"+std::to_string(status.st_dev)+":"+std::to_string(status.st_ino);
}

// Start the group leader before dispatch so there is no interval in which a
// managed process can outlive a crashed owner without a watcher. The
// command itself remains a direct child, preserving its PID and wait status.
class ForegroundGuard {
    pid_t pid_=-1;
    std::optional<Fd> control_;
    bool collect() noexcept {
        int status=0;
        pid_t result;
        const auto deadline=Clock::now()+1s;
        for(;;){
            result=::waitpid(pid_,&status,WNOHANG);
            if(result>0||(result<0&&errno!=EINTR))break;
            if(Clock::now()>=deadline){
                ::kill(pid_,SIGKILL);
                do{result=::waitpid(pid_,&status,0);}while(result<0&&errno==EINTR);
                break;
            }
            ::poll(nullptr,0,2);
        }
        const bool clean=result==pid_&&WIFEXITED(status)&&WEXITSTATUS(status)==0;
        pid_=-1;
        return clean;
    }
public:
    ForegroundGuard()=default;
    ForegroundGuard(const ForegroundGuard&)=delete;
    pid_t start(){
        std::string program;
#if defined(__APPLE__)
        std::uint32_t size=0;
        _NSGetExecutablePath(nullptr,&size);
        std::vector<char> path(size);
        if(!size||_NSGetExecutablePath(path.data(),&size)!=0)
            throw ProcessBeforeDispatchError("Cannot locate the command guard");
        program=path.data();
#else
        program="/proc/self/exe";
#endif
        int pair[2];
        checked(::socketpair(AF_UNIX,SOCK_STREAM,0,pair));
        control_.emplace(pair[0]);
        Fd peer(pair[1]);
        checked(::fcntl(pair[0],F_SETFD,FD_CLOEXEC));
        checked(::fcntl(pair[1],F_SETFD,FD_CLOEXEC));
        SpawnActions actions;
        SpawnAttributes attributes;
        checked(posix_spawn_file_actions_adddup2(&actions.value,peer.get(),STDIN_FILENO));
        for(int fd:{STDOUT_FILENO,STDERR_FILENO})
            checked(posix_spawn_file_actions_addopen(&actions.value,fd,"/dev/null",O_WRONLY,0));
#if defined(__APPLE__)
        checked(posix_spawnattr_setflags(&attributes.value,POSIX_SPAWN_SETPGROUP|POSIX_SPAWN_CLOEXEC_DEFAULT));
#else
        checked(posix_spawn_file_actions_addclosefrom_np(&actions.value,3));
        checked(posix_spawnattr_setflags(&attributes.value,POSIX_SPAWN_SETPGROUP));
#endif
        checked(posix_spawnattr_setpgroup(&attributes.value,0));
        std::string flag=foreground_guard_arg;
        char* args[]={program.data(),flag.data(),nullptr};
        char* env[]={nullptr};
        pid_t child=0;
        checked(posix_spawn(&child,program.c_str(),&actions.value,&attributes.value,args,env));
        pid_=child;
        peer.close();
        pollfd ready{control_->get(),POLLIN,0};
        char ack{};
        if(::poll(&ready,1,3000)!=1||::read(ready.fd,&ack,1)!=1||ack!='R'||::getpgid(pid_)!=pid_)
            throw ProcessBeforeDispatchError("Process guard did not start");
        return pid_;
    }
    void park(){
        pollfd channel{control_->get(),POLLIN,0};
        char ack{};
        if(::send(channel.fd,"P",1,MSG_NOSIGNAL)!=1||
           ::poll(&channel,1,1000)!=1||::read(channel.fd,&ack,1)!=1||ack!='P')
            throw ProcessEffectUncertain("Could not isolate remaining command workers");
    }
    void release(bool terminated){
        if(pid_<=0)return;
        const bool sent=::send(control_->get(),"D",1,MSG_NOSIGNAL)==1;
        control_->close();
        if((!collect()||!sent)&&!terminated)throw ProcessEffectUncertain("Lost process guard");
    }
    void verify() const {
        if(pid_<=0)return;
        pollfd channel{control_->get(),POLLIN,0};
        const auto result=::poll(&channel,1,0);
        if(result>0||(result<0&&errno!=EINTR))
            throw ProcessEffectUncertain("Process guard disconnected");
    }
    ~ForegroundGuard(){
        if(pid_>0){
            control_->close();
            // Allow socket-loss cleanup before collect's bounded fallback.
            collect();
        }
    }
};

class ValidationChild {
    pid_t pid_;
    pid_t group_;
    bool reaped_ = false;
public:
    ValidationChild(pid_t pid,pid_t group):pid_(pid),group_(group){}
    void signal_group(int signal) const { if(::kill(-group_,signal)!=0&&errno!=ESRCH)throw ProcessEffectUncertain("Could not terminate validation process group"); }
    void interrupt() const {
        signal_group(SIGINT);
        if(reaped_)return;
        // A suspended build driver cannot forward the pending interrupt to
        // workers in other groups. Continue only the exact stopped child,
        // never a running command, its workers, or a recycled PID.
        siginfo_t info{};
        int rc;
        do{rc=::waitid(P_PID,pid_,&info,WSTOPPED|WNOHANG|WNOWAIT);}while(rc<0&&errno==EINTR);
        if(rc==0&&info.si_pid==pid_&&info.si_code==CLD_STOPPED)
            ::kill(pid_,SIGCONT);
    }
    bool group_empty() const {
        if(::kill(-group_,0)==0)return false;
        // A denied or interrupted probe cannot establish retirement. Keep
        // observing within the existing cleanup deadline. Never signal a
        // group after reaping its leader or accept anything except ESRCH.
        if(errno==EPERM||errno==EINTR)return false;
        if(errno!=ESRCH)throw ProcessEffectUncertain("Could not verify validation process group retirement");
        return true;
    }
    std::optional<int> reap_if_exited(){
        int status=0;
        pid_t observed;
        do{observed=::waitpid(pid_,&status,WNOHANG);}while(observed<0&&errno==EINTR);
        if(observed==0)return {};
        if(observed!=pid_)throw ProcessEffectUncertain("Could not collect the validation exit status");
        reaped_=true;
        return status;
    }
    ~ValidationChild(){
        if(!reaped_){
            ::kill(-group_,SIGKILL);
            const auto deadline=Clock::now()+1s;
            int ignored=0;
            while(::waitpid(pid_,&ignored,WNOHANG)==0&&Clock::now()<deadline)::poll(nullptr,0,10);
        }
    }
};

void drain(Pipe& pipe, bool error, ProcessResult& result,
    PersistenceService& store, const std::string& run, const std::string& operation) {
    if(pipe.eof)return;
    std::array<char,8192> buffer{};
    const auto size=::read(pipe.read.get(),buffer.data(),buffer.size());
    if(size==0){pipe.eof=true;return;}
    if(size<0&&(errno==EAGAIN||errno==EINTR))return;
    if(size<0)throw ProcessEffectUncertain("Could not collect validation process output");
    auto& count=error?result.stderr_count:result.stdout_count;
    auto& channel=error?result.stderr_bytes:result.stdout_bytes;
    const auto count_now=static_cast<std::size_t>(size);
    count+=count_now;
    const auto kept=std::min(count_now,output_limit-result.stderr_bytes.size()-result.stdout_bytes.size());
    channel.append(buffer.data(),kept);
    result.truncated|=kept!=count_now;
    (void)store.append_process_output(operation,run,error,std::string(buffer.data(),count_now)).get();
}

std::string hex_output(std::string_view bytes){
    constexpr char hex[]="0123456789abcdef";
    std::string encoded;
    encoded.reserve(bytes.size()*2);
    for(const unsigned char byte:bytes){encoded+=hex[byte>>4];encoded+=hex[byte&15];}
    return encoded;
}

// Mirror only the retained prefix after the full artifact write succeeds.
// Bound storage and event rate even for commands emitting a byte at a time.
class LiveOutput {
    std::size_t offsets_[2]{};
    unsigned partials_=0, samples_=0;
    std::uint64_t sampled_=0;
    static std::int64_t event_ms(){
        return std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count();
    }
    Clock::time_point last_sample_{};
    Clock::time_point last_{};
public:
    void publish(PersistenceService& store,const std::string& run,const std::string& operation,
                 const std::string& profile,const ProcessResult& result,bool done){
        const auto now=Clock::now();
        for(int i=0;i<2;++i){
            const std::string_view bytes=i?result.stderr_bytes:result.stdout_bytes;
            auto& offset=offsets_[i];
            while(offset<bytes.size()){
                const auto size=std::min<std::size_t>(4096,bytes.size()-offset);
                if(!done && size<4096){
                    if(partials_>=64 || (partials_ && now-last_<100ms))break;
                    ++partials_;
                    last_=now;
                }
                const auto payload=Json{{"operation_id",operation},{"profile_id",profile},
                    {"at_ms",event_ms()},{"channel",i?"stderr":"stdout"},{"encoding","hex"},{"offset",offset},
                    {"retained_bytes",size},{"data",hex_output(bytes.substr(offset,size))}};
                (void)store.append_event(run,"process.output",payload.dump()).get();
                offset+=size;
            }
        }
        // Once the bounded preview stalls, keep measuring the durable log.
        // No extra command text, no idle heartbeats, at most 512 samples plus EOF.
        const auto total=result.stdout_count+result.stderr_count;
        if((!result.truncated && partials_<64) || total<=sampled_ ||
           total<=offsets_[0]+offsets_[1] ||
           (!done && (samples_>=512 || (samples_ && now-last_sample_<1s))))return;
        const auto counts=Json{{"operation_id",operation},{"profile_id",profile},{"output_bytes",total},{"at_ms",event_ms()}};
        (void)store.append_event(run,"process.progress",counts.dump()).get();
        sampled_=total;
        last_sample_=now;
        ++samples_;
    }
};

struct PosixResult : ProcessResult {
    int termination_signal=0;
};
PosixResult launch(const ValidationCommand& profile,const ExecutionWorkspaceMetadata& workspace,
    std::chrono::milliseconds budget,PersistenceService& store,const std::string& run,
    const std::string& operation,std::stop_token cancel,bool service,std::string_view& stage){
    const auto start=Clock::now();
    ForegroundGuard guard;
    // A development server outlives its starting turn, but its process
    // group must still retire if the backend loses the control socket.
    const auto group=guard.start();
    const Fd directory(::open(workspace.root.c_str(),O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC));
    if(directory_identity(directory.get())!=workspace.workspace_id||bind_executable(profile.executable)!=profile.binding)
        throw ProcessBeforeDispatchError("Approved validation directory or executable changed");
    Pipe output,errors;
    SpawnActions actions;
    SpawnAttributes attributes;
    checked(posix_spawn_file_actions_addfchdir_np(&actions.value,directory.get()));
    checked(posix_spawn_file_actions_addopen(&actions.value,STDIN_FILENO,"/dev/null",O_RDONLY,0));
    checked(posix_spawn_file_actions_adddup2(&actions.value,output.write.get(),STDOUT_FILENO));
    checked(posix_spawn_file_actions_adddup2(&actions.value,errors.write.get(),STDERR_FILENO));
#if defined(__APPLE__)
    checked(posix_spawnattr_setflags(&attributes.value,POSIX_SPAWN_SETPGROUP|POSIX_SPAWN_CLOEXEC_DEFAULT));
#else
    checked(posix_spawn_file_actions_addclosefrom_np(&actions.value,3));
    checked(posix_spawnattr_setflags(&attributes.value,POSIX_SPAWN_SETPGROUP));
#endif
    checked(posix_spawnattr_setpgroup(&attributes.value,group));
    // Do not inherit a launcher that ignored or blocked Ctrl-C.
    short flags=0;
    checked(posix_spawnattr_getflags(&attributes.value,&flags));
    sigset_t defaults,mask;
    checked(sigemptyset(&defaults));
    checked(sigaddset(&defaults,SIGINT));
    checked(pthread_sigmask(SIG_SETMASK,nullptr,&mask));
    checked(sigdelset(&mask,SIGINT));
    checked(posix_spawnattr_setsigdefault(&attributes.value,&defaults));
    checked(posix_spawnattr_setsigmask(&attributes.value,&mask));
    checked(posix_spawnattr_setflags(&attributes.value,flags|POSIX_SPAWN_SETSIGDEF|POSIX_SPAWN_SETSIGMASK));
    std::vector<std::string> arguments=profile.arguments;
    arguments.insert(arguments.begin(),profile.executable);
    std::vector<char*> argv;
    for(auto& entry:arguments)argv.push_back(entry.data());
    argv.push_back(nullptr);
    std::array environment{std::string((profile.id=="workspace-command" || profile.id=="development-server")?"PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:./node_modules/.bin":"PATH=/usr/bin:/bin"),std::string("CI=1"),std::string("NO_COLOR=1")};
    std::array<char*,6> env{environment[0].data(),environment[1].data(),environment[2].data()};
    // Build tools including Homebrew require HOME. Keep the explicit child
    // environment and never forward runtime credentials or the owner's PATH.
    std::string home,library;
    if (profile.id=="workspace-command") {
        std::size_t next=3;
        if (const char* value=std::getenv("HOME"); value && value[0]=='/') {
            home=std::string("HOME=")+value;
            env[next++]=home.data();
        }
        if(!profile.xlang3_library.empty()){
            library="XLANG3_PYTHON_LIB="+profile.xlang3_library;
            env[next]=library.data();
        }
    }
    if(cancel.stop_requested()||Clock::now()>=start+budget)throw ProcessCancelledBeforeDispatch("Validation cancelled before dispatch");
    pid_t pid=0;
    checked(posix_spawn(&pid,profile.executable.c_str(),&actions.value,&attributes.value,argv.data(),env.data()));
    ValidationChild child(pid,group);
    output.write.close();
    errors.write.close();
    try{
        PosixResult result{{static_cast<std::uint32_t>(pid),0,ProcessTermination::exited,{},{},0,0,false,0}};
        LiveOutput live;
        auto limit=start+budget;
        bool terminated=false;
        bool parked=false;
        std::optional<Clock::time_point> force_at;
        int status=0;
        for(;;){
            stage="supervision";
            if(!terminated||parked)guard.verify();
            stage="output_capture";
            drain(output,false,result,store,run,operation);
            drain(errors,true,result,store,run,operation);
            stage="output_progress";
            if(!service)live.publish(store,run,operation,profile.id,result,output.eof&&errors.eof);
            // Ninja puts workers in separate groups. Give the build driver
            // time to forward SIGINT even if the root exits and pipes close.
            // Escalate while the group leader is still pinned, before reaping.
            if(force_at && Clock::now()>=*force_at){
                child.signal_group(SIGKILL);
                force_at.reset();
            }
            if(!parked&&!force_at&&output.eof&&errors.eof){
                stage="exit_status";
                if(const auto exit=child.reap_if_exited()){
                    status=*exit;
                    stage="supervision";
                    if(terminated){
                        // Escalation already killed the guard. Only observe.
                        guard.release(true);
                        stage="retirement";
                        while(!child.group_empty()){
                            if(Clock::now()>=limit)throw ProcessEffectUncertain("Validation descendants did not retire");
                            ::poll(nullptr,0,15);
                        }
                        break;
                    }
                    guard.park();
                    parked=true;
                    limit=std::min(limit,Clock::now()+5s);
                }
            }
            stage="retirement";
            if(parked&&child.group_empty()){
                guard.release(false);
                break;
            }
            const auto now=Clock::now();
            if(!terminated&&(cancel.stop_requested()||now>=limit)){
                child.interrupt();
                force_at=now+std::chrono::milliseconds(foreground_interrupt_ms);
                terminated=true;
                result.termination=cancel.stop_requested()?ProcessTermination::cancelled:ProcessTermination::timed_out;
                limit=now+5s;
            }else if(terminated&&now>=limit)throw ProcessEffectUncertain("Validation process retirement was not established");
            pollfd sources[]{{output.eof?-1:output.read.get(),POLLIN,0},{errors.eof?-1:errors.read.get(),POLLIN,0}};
            ::poll(sources,2,15);
        }
        if(WIFSIGNALED(status)){
            result.termination_signal=WTERMSIG(status);
            result.exit_code=128+result.termination_signal;
        }else if(WIFEXITED(status))result.exit_code=WEXITSTATUS(status);
        else throw ProcessEffectUncertain("Validation did not return a terminal wait status");
        result.elapsed_ms=std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now()-start).count();
        return result;
    }catch(const ProcessEffectUncertain&){
        // Guard, pipe and retirement checks already provide bounded diagnostics.
        // Keep the uncertain outcome and never expose arbitrary exception text.
        throw;
    }catch(...){throw ProcessEffectUncertain("Validation process or its recorded output could not be confirmed");}
}

Json channel(std::string_view bytes,std::uint64_t count){
    try{(void)Json(bytes).dump();return {{"encoding","utf-8"},{"data",bytes},{"byte_count",count},{"retained_bytes",bytes.size()}};}
    catch(const Json::type_error&){
        return {{"encoding","hex"},{"data",hex_output(bytes)},{"byte_count",count},{"retained_bytes",bytes.size()}};
    }
}
}

namespace {
struct ServerJob {
    ValidationCommand command;
    std::string operation, url;
    int port;
    std::future<std::string> outcome;
    std::jthread worker; // Joins before command metadata and store are destroyed.
    bool finished() const {return outcome.wait_for(0s)==std::future_status::ready;}
};

bool available_port(int port){
    const Fd socket(::socket(AF_INET,SOCK_STREAM,0));
    sockaddr_in address{};
    address.sin_family=AF_INET;
    address.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
    address.sin_port=htons(port);
    int reuse=1;
    ::setsockopt(socket.get(),SOL_SOCKET,SO_REUSEADDR,&reuse,sizeof(reuse));
    return ::bind(socket.get(),reinterpret_cast<const sockaddr*>(&address),sizeof(address))==0;
}

long probe(const std::string& url){
    std::unique_ptr<CURL,decltype(&curl_easy_cleanup)> curl(curl_easy_init(),curl_easy_cleanup);
    if(!curl)return 0;
    auto* h=curl.get();
    curl_easy_setopt(h,CURLOPT_URL,url.c_str());
    curl_easy_setopt(h,CURLOPT_PROXY,"");
    curl_easy_setopt(h,CURLOPT_NOSIGNAL,1L);
    curl_easy_setopt(h,CURLOPT_TIMEOUT_MS,1000L);
    curl_easy_setopt(h,CURLOPT_WRITEFUNCTION,+[](char*,size_t size,size_t n,void*)->size_t{return size*n;});
    if(curl_easy_perform(h)!=CURLE_OK)return 0;
    long status=0;
    curl_easy_getinfo(h,CURLINFO_RESPONSE_CODE,&status);
    return status;
}
}

struct PosixValidation::Impl {
    // Accessed only by the serial agent owner. The job thread never accesses this map.

    std::string dispatch(PersistenceService&,std::string,std::string,ValidationCommand,
        std::chrono::milliseconds,std::stop_token,bool) const;
    ExecutionWorkspaceMetadata workspace;
    std::string library;
    std::map<std::string,ValidationCommand> commands;
    std::map<std::string,std::unique_ptr<ServerJob>> jobs;
    std::string execute(PersistenceService&,const std::string&,const std::string&,
        ValidationCommand,std::int64_t,std::stop_token,const InstructionPrecondition&,
        std::optional<Clock::time_point> = {}) const;
};

PosixValidation::PosixValidation(std::string configuration,const ExecutionWorkspaceMetadata& workspace,std::string library)
    :impl_(std::make_unique<Impl>(Impl{workspace,{},{},{}})){
    if(!library.empty())impl_->library=std::filesystem::canonical(library).string();
    if(configuration.empty())return;
    if(!std::filesystem::path(configuration).is_absolute()||
       std::filesystem::file_size(configuration)>32768)
        throw std::invalid_argument("Use a bounded trusted validation configuration file");
    std::ifstream input(configuration);
    const auto data=Json::parse(input);
    if(!data.is_array()||data.empty()||data.size()>16)throw std::invalid_argument("Invalid validation profile catalogue");
    for(const auto& entry:data){
        if(!entry.is_object()||entry.size()!=3)throw std::invalid_argument("Invalid validation profile fields");
        auto id=entry.at("id").get<std::string>();
        auto executable=entry.at("executable").get<std::string>();
        auto arguments=entry.at("arguments").get<std::vector<std::string>>();
        if(id.empty()||id.size()>64||id.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789-")!=std::string::npos||
           !std::filesystem::path(executable).is_absolute()||executable.find('\0')!=std::string::npos||
           arguments.empty()||arguments.size()>32||std::ranges::any_of(arguments,[](const auto& value){
               return value.size()>4096||value.find('\0')!=std::string::npos;
           }))throw std::invalid_argument("Invalid trusted validation profile");
        executable=std::filesystem::canonical(executable).string();
        auto binding=bind_executable(executable);
        if(!impl_->commands.emplace(id,ValidationCommand{id,std::move(executable),std::move(binding),std::move(arguments)}).second)
            throw std::invalid_argument("Duplicate validation profile");
    }
}
PosixValidation::~PosixValidation()=default;

ModelToolDefinition PosixValidation::definition() const {
    auto ids=Json::array();
    for(const auto& [id,command]:impl_->commands){(void)command;ids.push_back(id);}
    return {"run_validation","Propose one registered validation command. The user must approve its exact command and working directory. Use the actual exit code and output to report its result.",
        Json{{"type","object"},{"properties",{{"profile_id",{{"type","string"},{"enum",std::move(ids)}}}}},
             {"required",Json::array({"profile_id"})},{"additionalProperties",false}}.dump()};
}

std::string PosixValidation::execute(PersistenceService& store,const std::string& run,const std::string& operation,
    const std::string& profile,std::int64_t expiry,std::stop_token cancel,const InstructionPrecondition& guidance){
    const auto item=impl_->commands.find(profile);
    if(item==impl_->commands.end())throw std::invalid_argument("Unknown validation profile");
    return impl_->execute(store,run,operation,item->second,expiry,cancel,guidance);
}

bool PosixValidation::has_profiles() const { return !impl_->commands.empty(); }

namespace {
ValidationCommand resolve_command(std::string executable,std::vector<std::string> args) {
    namespace fs=std::filesystem;
    if(executable.empty() || executable.size()>4096 || executable.find('\0')!=std::string::npos ||
       args.size()>64 || std::ranges::any_of(args,[](const auto& a){return a.size()>4096 || a.find('\0')!=std::string::npos;}))
        throw std::invalid_argument("Invalid command");
    // Never search the current directory or inherit the owner's PATH.
    if(executable.find('/')==std::string::npos){
        for(auto dir:{"/opt/homebrew/bin","/usr/local/bin","/usr/bin","/bin"}){
            const auto candidate=fs::path(dir)/executable;
            if(::access(candidate.c_str(),X_OK)==0){executable=candidate.string();break;}
        }
        if(executable.find('/')==std::string::npos)throw ExecutableUnavailable{};
    }
    std::error_code error;
    if(!fs::path(executable).is_absolute())throw ProcessBeforeDispatchError("Executable not found");
    executable=fs::canonical(executable,error).string();
    if(error)throw ProcessBeforeDispatchError("Executable not found");
    return {"workspace-command",executable,bind_executable(executable),std::move(args)};
}
}

// Fetch only this run's authorized process output, never another chat's logs.
// Offsets count bytes. A missing offset requests the latest page.
std::string PosixValidation::output(PersistenceService& store,const std::string& run,const std::string& request) const {
    if(request.size()>1024)throw std::invalid_argument("Oversized diagnostic request");
    const auto args=Json::parse(request);
    if(!args.is_object() || args.size()!=2+args.contains("offset") ||
       !args.contains("operation_id") || !args.contains("channel") ||
       (args.contains("offset") && (!args.at("offset").is_number_unsigned() || args.at("offset")>67108864)))
        throw std::invalid_argument("Invalid diagnostic arguments");
    const auto id=args.at("operation_id").get<std::string>();
    const auto name=args.at("channel").get<std::string>();
    if(name!="stdout" && name!="stderr")throw std::invalid_argument("Invalid output channel");
    constexpr std::size_t size=2048;
    try{
        const auto op=store.operation(id).get();
        if(op.spec.tool!="run_process" || op.spec.run_id!=run || op.spec.workspace!=impl_->workspace.workspace_id)
            throw ToolAccessDenied("Output unavailable in this run");
        auto offset=args.value("offset",std::uint64_t{0});
        if(!args.contains("offset")){
            const auto total=store.read_process_output(id,name,0,1).get().total_bytes;
            if(total>size)offset=total-size;
        }
        auto page=store.read_process_output(id,name,offset,size+1).get();
        if(page.artifact.run_id!=run)throw ToolAccessDenied("Output unavailable in this run");
        // Avoid turning a whole UTF-8 page into hex for a split code point.
        std::size_t first=0,last=page.bytes.size();
        while(offset>0 && first<last && first<3 && (static_cast<unsigned char>(page.bytes[first])&0xc0)==0x80)++first;
        if(last>size){
            last=size;
            while(last>size-3 && (static_cast<unsigned char>(page.bytes[last])&0xc0)==0x80)--last;
        }
        if(first>=last)first=0;
        auto result=channel(std::string_view(page.bytes).substr(first,last-first),page.total_bytes);
        if(result.at("encoding")=="hex"){
            first=0;
            last=std::min(page.bytes.size(),size);
            result=channel(std::string_view(page.bytes).substr(first,last),page.total_bytes);
        }
        result["offset"]=offset+first;
        result["channel"]=name;
        result["operation_id"]=id;
        result["state"]=page.artifact.state;
        if(offset+last<page.total_bytes)result["next_offset"]=offset+last;
        return result.dump();
    }catch(const NotFound&){throw ToolAccessDenied("Output unavailable in this run");}
}

// Untrusted hints only. Keep diagnostic text in the original log.
static Json compiler_locations(const Json& result,const std::string& id){
    auto locations=Json::array();
    if(result.contains("error") || result.value("termination","")!="exited" ||
       result.value("exit_code",0)<=0 || result.value("truncated",true) ||
       !result.contains("output_artifact"))return locations;
    const auto& artifact=result.at("output_artifact");
    const auto& part=result.at("stderr");
    if(artifact.value("operation_id","")!=id || artifact.value("state","")!="complete" ||
       part.value("encoding","")!="utf-8" || !part.contains("data") || !part["data"].is_string())return locations;
    const auto& text=part["data"].get_ref<const std::string&>();
    if(text.size()>32768 || part.at("byte_count")!=text.size() || part.at("retained_bytes")!=text.size() ||
       artifact.at("stderr_bytes")!=text.size())return locations;
    static const std::regex diagnostic(
        R"(^([A-Za-z0-9_][A-Za-z0-9_./-]*:[1-9][0-9]{0,8}(:[1-9][0-9]{0,8})?): (fatal )?error: )");
    std::size_t budget=512;
    for(std::string_view rest=text;!rest.empty() && locations.size()<8;){
        const auto end=rest.find('\n');
        const auto line=rest.substr(0,std::min<std::size_t>(end,160));
        rest.remove_prefix(end==rest.npos?rest.size():end+1);
        std::match_results<std::string_view::const_iterator> match;
        if(!std::regex_search(line.begin(),line.end(),match,diagnostic,std::regex_constants::match_continuous))continue;
        auto location=match[1].str();
        if(location.find("/.")!=location.npos || location.find("//")!=location.npos ||
           location.find("/:")!=location.npos || location.size()>budget ||
           std::find(locations.begin(),locations.end(),location)!=locations.end())continue;
        budget-=location.size();
        locations.push_back(std::move(location));
    }
    return locations;
}

// Project earlier evidence without changing the original conversation.
// Only a failure-list question can request additional identifier data.
static bool wants_failure_names(std::string text){
    for(auto& c:text)if(c>='A'&&c<='Z')c+='a'-'A';
    const auto has=[&](std::string_view word){return text.find(word)!=text.npos;};
    return has("fail")&&has("test")&&(has("which")||has("list")||has("name")||has("identif"));
}
// The full CTest table and failure footer must already agree. Only expose a
// known error class and, for a missing import, its bounded module identifier.
// Never copy arbitrary exception messages, traceback paths or adjacent tests.
static std::string failure_diagnostic(std::string_view output,const Json& failed,std::string_view target){
    using reported_tests::trim;
    if(target.empty()||!failed.is_array())return {};
    const auto entry=std::ranges::find_if(failed,[&](const auto& row){return row.at("name")==target;});
    if(entry==failed.end())return {};
    const auto marker="#"+entry->at("id").dump()+": "+std::string(target)+" ";
    bool project=false,inside=false;
    Json facts=nullptr;
    while(!output.empty()){
        const auto end=output.find('\n');
        auto line=trim(output.substr(0,end));
        output=end==output.npos?std::string_view{}:output.substr(end+1);
        if(!project){project=line.starts_with("Test project ");continue;}
        const auto test=line.find(" Test ");
        if(!inside){
            // A test may print a quoted row. Match only a numbered row
            // consumed by the table parser, never a fragment of its output.
            if(test==line.npos||line.find('/')>=test)continue;
            const auto row=trim(line.substr(test+6));
            if(row.starts_with(marker)&&row.find("***Failed")!=row.npos)inside=true;
            continue;
        }
        if(line.starts_with("Start ")||test!=line.npos||line.find("% tests passed")!=line.npos)break;
        constexpr std::string_view missing="ModuleNotFoundError: No module named '";
        if(line.starts_with(missing)&&line.ends_with('\'')&&line.size()>missing.size()+1){
            const auto name=line.substr(missing.size(),line.size()-missing.size()-1);
            if(name.size()>128||name.front()=='.'||name.ends_with('.')||name.find("..")!=name.npos||
               name.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.")!=name.npos)return {};
            if(!facts.is_null())return {};
            facts={{"error","ModuleNotFoundError"},{"missing_module",name}};
        }else for(std::string_view kind:{"AssertionError","ImportError","TypeError","ValueError","RuntimeError",
                                        "FileNotFoundError","AttributeError","KeyError","IndexError","StopIteration"}){
            if(line!=kind&&!line.starts_with(std::string(kind)+":"))continue;
            if(!facts.is_null())return {};
            facts={{"error",kind}};
            break;
        }
    }
    if(facts.is_null())return {};
    facts["test"]=*entry;
    return facts.dump();
}

void PosixValidation::restore_test_counts(PersistenceService& store,const std::string& run,ModelRequest& request,
                                         std::string_view diagnostic_test,std::string* build_directory) const {
    if(build_directory)build_directory->clear();
    request.prior_test_diagnostic.clear();
    auto& messages=request.messages;
    if(messages.empty()||messages.back().role!=MessageRole::user)return;
    const bool names=wants_failure_names(messages.back().content);
    for(auto i=messages.size()-1;i>1;--i){
        auto& receipt=messages[i-1];
        const auto& proposal=messages[i-2];
        if(receipt.role!=MessageRole::tool||proposal.role!=MessageRole::assistant||
           proposal.tool_calls.size()!=1)continue;
        const auto& call=proposal.tool_calls.front();
        if(call.name!="run_command"&&call.name!="run_validation")continue;
        if(call.id.empty()||receipt.tool_call_id!=call.id||receipt.content.size()>16384)return;
        try{
            auto prior=Json::parse(receipt.content);
            if((prior.contains("reported_tests")&&!names&&diagnostic_test.empty())||
               prior.at("stdout").at("excerpt")!=true||prior.at("stdout").at("encoding")!="utf-8")return;
            const auto id=prior.at("operation_id").get<std::string>();
            const auto op=store.operation(id).get();
            if(op.state!=OperationState::succeeded||op.spec.workspace!=impl_->workspace.workspace_id||
               op.spec.tool!="run_process"||op.spec.run_id==run||op.result_json.size()>2097152||
               store.run(op.spec.run_id).get().session_id!=store.run(run).get().session_id)return;
            const auto result=Json::parse(op.result_json);
            for(const auto* key:{"operation_id","output_artifact","termination","exit_code","profile_id","pid",
                                 "process_tree_retired","elapsed_ms","truncated"})
                if(prior.at(key)!=result.at(key))return;
            const auto& out=prior.at("stdout");
            if(out.at("byte_count")!=result.at("stdout").at("byte_count"))return;
            std::size_t budget=262144;
            std::string full;
            auto counts=reported_tests::from_result(result,id);
            if(!counts.is_null()){
                const auto& bytes=result.at("stdout").at("data").get_ref<const std::string&>();
                const auto& tail=out.at("tail").get_ref<const std::string&>();
                if(bytes.size()>budget||tail.empty()||!bytes.ends_with(tail)||
                   out.at("offset")!=bytes.size()-tail.size())return;
                if(names||!diagnostic_test.empty())full=bytes;
            }else counts=reported_tests::from_saved(result,op.spec.run_id,id,budget,
                [&](const std::string& key,std::size_t bytes){
                    auto page=store.read_process_output(key,"stdout",0,bytes).get();
                    const auto& tail=out.at("tail").get_ref<const std::string&>();
                    if(tail.empty()||!page.bytes.ends_with(tail)||out.at("offset")!=page.bytes.size()-tail.size())
                        page.bytes.clear();
                    if(names||!diagnostic_test.empty())full=page.bytes;
                    return page;
                });
            if(!counts.is_null()){
                if(prior.contains("reported_tests")&&prior["reported_tests"]!=counts)return;
                if((names||!diagnostic_test.empty())&&counts.at("runner")=="CTest"){
                    Json failed;
                    if(reported_tests::ctest(full,&failed)==counts&&!failed.is_null()){
                        request.prior_test_diagnostic=failure_diagnostic(full,failed,diagnostic_test);
                        if(build_directory&&!request.prior_test_diagnostic.empty())
                            *build_directory=ctest_build_directory(Json::parse(op.spec.arguments_json,nullptr,false),impl_->workspace.root);
                        if(names)prior["failed_tests"]=std::move(failed);
                    }
                }
                prior["reported_tests"]=std::move(counts);
                receipt.content=prior.dump();
            }
        }catch(const std::exception&){ /* Preserve the original observation. */ }
        return;
    }
}

std::string PosixValidation::observation(PersistenceService& store,const std::string& run,const std::string& receipt) const {
    auto result=Json::parse(receipt);
    // A server may have been started by a previous turn. Return its stop
    // receipt without copying earlier turns' output into this model request.
    if(result.value("profile_id","")=="development-server"){
        const auto op=store.operation(result.at("operation_id").get<std::string>()).get();
        if(op.spec.workspace!=impl_->workspace.workspace_id || op.spec.tool!="run_process" ||
           store.run(op.spec.run_id).get().session_id!=store.run(run).get().session_id)
            throw ToolAccessDenied("Unrelated service");
        if(op.spec.run_id!=run){
            result.erase("stdout");
            result.erase("stderr");
            return result.dump();
        }
    }
    // Summarize complete captures before replacing long channels with excerpts.
    if(result.contains("operation_id") && result["operation_id"].is_string()){
        auto counts=reported_tests::from_result(result,result["operation_id"].get_ref<const std::string&>());
        if(counts.is_null()){
            std::size_t budget=262144;
            counts=reported_tests::from_saved(result,run,result["operation_id"].get_ref<const std::string&>(),budget,
                [&](const std::string& id,std::size_t bytes){return store.read_process_output(id,"stdout",0,bytes).get();});
        }
        if(!counts.is_null())result["reported_tests"]=std::move(counts);
    }
    for(const auto* name:{"stdout","stderr"}){
        auto& part=result.at(name);
        if(part.at("byte_count")<=768 && part.at("byte_count")==part.at("retained_bytes"))continue;
        const auto id=result.at("operation_id").get<std::string>();
        const auto total=part.at("byte_count").get<std::uint64_t>();
        // A single diagnostic page usually holds the whole CTest failure list.
        // Keep other channels small, including arbitrary or incomplete output.
        std::uint64_t window=768;
        if(std::string_view(name)=="stdout" && result.contains("reported_tests") &&
           result["reported_tests"].value("runner","")=="CTest" && result["reported_tests"]["failed"]>0)
            window=2048;
        const auto offset=total>window?total-window:0;
        auto page=Json::parse(output(store,run,Json{{"operation_id",id},{"channel",name},{"offset",offset}}.dump()));
        if(std::string_view(name)=="stderr" && page.value("state","")=="complete"){
            auto locations=compiler_locations(result,id);
            if(!locations.empty())result["reported_error_locations"]=std::move(locations);
        }
        Json excerpt={{"encoding",page.at("encoding")},{"tail",page.at("data")},{"byte_count",total},
                      {"offset",page.at("offset")},{"excerpt",true}};
        // Build logs often open with the compile step and end with tests.
        // Preserve one whole line without displacing the diagnostic tail.
        if(std::string_view(name)=="stdout" && offset && !result.contains("error") &&
           result.value("profile_id","")=="workspace-command" && result.value("termination","")=="exited" &&
           result.value("exit_code",-1)==0 && !result.value("truncated",true) &&
           result.value("process_tree_retired",false) && page.value("state","")=="complete" &&
           page.at("encoding")=="utf-8" && page.at("byte_count")==total &&
           part.at("retained_bytes")==total && part.value("encoding","")=="utf-8" &&
           result.contains("output_artifact") && result.at("output_artifact").value("operation_id","")==id &&
           result.at("output_artifact").value("state","")=="complete" &&
           result.at("output_artifact").at("stdout_bytes")==total){
            const auto& data=part.at("data").get_ref<const std::string&>();
            const auto end=data.find('\n');
            if(data.size()==total && end>0 && end<256 && end+1<offset){
                const auto first=data.substr(0,end+1);
                if(Json(first).dump().size()<=258){
                    excerpt["first_line"]=first;
                    excerpt["omitted_bytes"]=page.at("offset").get<std::uint64_t>()-first.size();
                }
            }
        }
        part=std::move(excerpt);
    }
    return result.dump();
}

std::string PosixValidation::command(PersistenceService& store,const std::string& run,const std::string& operation,
    std::string executable,std::vector<std::string> arguments,std::int64_t expiry,std::stop_token cancel,const InstructionPrecondition& guidance,
    std::optional<Clock::time_point> turn_deadline){
    if (executable.starts_with("./")) {
        namespace fs=std::filesystem;
        const fs::path relative(executable.substr(2));
        if (relative.empty() || relative.is_absolute() || executable.find('\0')!=std::string::npos)
            throw ProcessBeforeDispatchError("Invalid workspace program");
        fs::path path(impl_->workspace.root);
        for (const auto& component:relative) {
            if (component.empty() || component.native().front()=='.')
                throw ProcessBeforeDispatchError("Invalid workspace program path");
            path/=component;
            std::error_code error;
            if (fs::is_symlink(fs::symlink_status(path,error)) || error)
                throw ProcessBeforeDispatchError("Invalid workspace program");
        }
        std::error_code error;
        if (fs::canonical(path,error)!=path || error) throw ProcessBeforeDispatchError("Workspace program changed");
        return impl_->execute(store,run,operation,{"workspace-command",path.string(),bind_executable(path.string()),std::move(arguments)},expiry,cancel,guidance,turn_deadline);
    }
    return impl_->execute(store,run,operation,resolve_command(std::move(executable),std::move(arguments)),expiry,cancel,guidance,turn_deadline);
}

// Snapshot literal workspace files even when this turn never read them.
// Probe metadata only, without following links or opening a device or FIFO.
namespace {
struct ArgumentStamp {
    dev_t device;
    ino_t inode;
    mode_t mode;
    off_t size;
    time_t modified,changed;
    long modified_ns,changed_ns;
    bool operator==(const ArgumentStamp&) const = default;
};

std::optional<ArgumentStamp> argument_stamp(int parent,const std::filesystem::path& path){
    const auto unavailable=[]()->std::optional<ArgumentStamp>{
        if(errno==ENOENT||errno==ENOTDIR||errno==ELOOP||errno==ENAMETOOLONG||errno==EACCES)
            return std::nullopt;
        throw ProcessBeforeDispatchError("Cannot inspect command input");
    };
    std::optional<Fd> directory;
    for(const auto& part:path.parent_path()){
        if(part==".")continue;
        int next=::openat(parent,part.c_str(),O_RDONLY|O_DIRECTORY|O_CLOEXEC|O_NOFOLLOW);
        if(next<0){
            // Observe a blocking link itself, never its target. A new
            // link must not look like an argument that is still absent.
            if(errno==ENOTDIR||errno==ELOOP){
                struct stat blocker{};
                if(::fstatat(parent,part.c_str(),&blocker,AT_SYMLINK_NOFOLLOW)==0)
                    return ArgumentStamp{blocker.st_dev,blocker.st_ino,blocker.st_mode,0,0,0,0,0};
            }
            return unavailable();
        }
        directory.emplace(next);
        parent=next;
    }
    struct stat st{};
    if(::fstatat(parent,path.filename().c_str(),&st,AT_SYMLINK_NOFOLLOW)!=0)return unavailable();
    // Directory contents can change independently of the named argument.
    if(!S_ISREG(st.st_mode))return ArgumentStamp{st.st_dev,st.st_ino,st.st_mode,0,0,0,0,0};
#ifdef __APPLE__
    const auto modified=st.st_mtimespec,changed=st.st_ctimespec;
#else
    const auto modified=st.st_mtim,changed=st.st_ctim;
#endif
    return ArgumentStamp{st.st_dev,st.st_ino,st.st_mode,st.st_size,modified.tv_sec,changed.tv_sec,
        modified.tv_nsec,changed.tv_nsec};
}

Fd command_root(const ExecutionWorkspaceMetadata& workspace){
    Fd root(::open(workspace.root.c_str(),O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC));
    if(directory_identity(root.get())!=workspace.workspace_id)
        throw ProcessBeforeDispatchError("Workspace directory changed");
    return root;
}
}

static void acquire_process(const ExecutionWorkspaceMetadata& workspace,const ValidationCommand& command,
    PersistenceService& store,const std::string& operation,OperationSpec& spec,
    std::int64_t expiry,std::stop_token cancel,const InstructionPrecondition& guidance){
    guidance.validate();
    if(guidance.verify){
        auto payload=Json::parse(spec.arguments_json);
        payload["repository_guidance"]=Json::parse(guidance.metadata_json);
        spec.arguments_json=payload.dump();
    }
    std::map<std::filesystem::path,std::optional<ArgumentStamp>> inputs;
    if(command.id=="workspace-command"||command.id=="development-server"){
        const auto root=command_root(workspace);
        for(const auto& arg:command.arguments){
            std::filesystem::path path(arg);
            if(path.is_absolute())path=path.lexically_relative(workspace.root);
            if(!path.has_filename()||std::find(path.begin(),path.end(),"..")!=path.end())continue;
            // Keep absent paths too. A script may appear during review.
            inputs.emplace(path,argument_stamp(root.get(),path));
        }
    }
    PermissionWaiter(store).acquire(operation,spec,expiry,cancel);
    try{
        if(guidance.verify)guidance.verify(cancel);
        if(guidance.before_effect)guidance.before_effect(operation,cancel);
        if(!inputs.empty()){
            const auto root=command_root(workspace);
            for(const auto& [path,stamp]:inputs)
                if(argument_stamp(root.get(),path)!=stamp)throw CommandInputChanged{};
        }
    }catch(const CommandInputChanged&){
        try{store.finish_operation(operation,OperationState::failed,R"({"reason":"command_input_changed"})").get();}
        catch(...){throw ProcessOutcomeUnrecorded("Command input conflict could not be recorded");}
        throw;
    }catch(...){
        try{store.finish_operation(operation,OperationState::failed,R"({"reason":"guidance_unavailable_before_process_dispatch"})").get();}
        catch(...){throw ProcessOutcomeUnrecorded("Process precondition failure could not be recorded");}
        throw;
    }
}

std::string PosixValidation::Impl::execute(PersistenceService& store,const std::string& run,const std::string& operation,
    ValidationCommand command,std::int64_t expiry,std::stop_token cancel,const InstructionPrecondition& guidance,
    std::optional<Clock::time_point> turn_deadline) const {
    const auto& profile=command.id;
    const auto ms=[] {return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();};
    const auto program=std::filesystem::path(command.executable).filename();
    // CTest starts the project's xlang3 executable as a child. Bind the
    // same trusted library to the review and dispatch, never the host env.
    Json environment=Json::array();
    if(profile=="workspace-command" && !library.empty() && (program=="ctest" || program=="xlang3")){
        command.xlang3_library=library;
        environment.push_back({{"name","XLANG3_PYTHON_LIB"},{"value",library}});
    }
    const bool build=profile=="workspace-command" && (program=="cmake" || program=="ctest" ||
        program=="ninja" || program=="make" || program=="gmake");
    // Release builds can spend more than eight minutes optimizing a single
    // source file. The approval and the fixed turn deadline still cap dispatch.
    const bool compilation=build && (program=="ninja" || program=="make" || program=="gmake" ||
        (program=="cmake" && !command.arguments.empty() && command.arguments.front()=="--build"));
    const auto cap=compilation?compilation_timeout:build?build_tool_timeout:timeout;
    // PermissionWaiter still enforces the shorter review window. After a
    // timely decision a build may use the remaining monotonic turn budget.
    const auto remaining=[&]{
        if(compilation && turn_deadline)
            return std::chrono::duration_cast<std::chrono::milliseconds>(*turn_deadline-Clock::now());
        return std::chrono::milliseconds(expiry-ms());
    };
    const auto budget=std::min(std::chrono::duration_cast<std::chrono::milliseconds>(cap),remaining());
    if(budget.count()<1)throw PermissionExpired("No remaining validation budget");
    OperationSpec spec{run,workspace.workspace_id,"run_process",Json{
        {"workspace_id",workspace.workspace_id},{"folder_id",workspace.workspace_id},{"workspace_revision",1},
        {"target_workspace_id",workspace.workspace_id},{"profile_id",profile},{"profile_revision",1},
        {"executable",command.executable},{"executable_id",command.binding},{"arguments",command.arguments},
        {"workdir",workspace.root},{"directory_id",workspace.workspace_id},{"timeout_ms",budget.count()},
        {"output_limit",output_limit},{"environment",std::move(environment)},{"background",false},{"persistent",false}}.dump(),
        {"process-profile:"+profile}};
    acquire_process(workspace,command,store,operation,spec,expiry,cancel,guidance);
    return dispatch(store,run,operation,command,std::min(budget,remaining()),cancel,false);
}

std::string PosixValidation::Impl::dispatch(PersistenceService& store,std::string run,std::string operation,
    ValidationCommand command,std::chrono::milliseconds budget,std::stop_token cancel,bool service) const {
    const auto& profile=command.id;
    const auto finish=[&](OperationState state,const std::string& data){
        try{(void)store.finish_operation(operation,state,data).get();}
        catch(...){throw ProcessOutcomeUnrecorded("Claimed validation outcome requires recovery");}
    };
    const auto finish_output=[&](bool complete){
        try{return store.finish_process_output(operation,run,complete).get();}
        catch(...){throw ProcessOutcomeUnrecorded("Claimed validation output requires recovery");}
    };
    try{(void)store.begin_process_output(operation,run).get();}
    catch(...){finish(OperationState::failed,R"({"reason":"output_unavailable_before_process_dispatch"})");throw;}
    PosixResult result{};
    // Only persist fixed stage names. Never store exception text or the
    // contents of an output chunk in an uncertain operation diagnostic.
    std::string_view stage="dispatch";
    try{
        result=launch(command,workspace,budget,store,run,operation,cancel,service,stage);
    }catch(const ProcessBeforeDispatchError&){
        (void)finish_output(true);
        finish(OperationState::failed,R"({"reason":"process_not_dispatched"})");
        throw;
    }catch(...){
        (void)finish_output(false);
        finish(OperationState::uncertain,Json{{"reason","process_effect_uncertain"},
            {"operation_id",operation},{"profile_id",profile},{"failure_stage",stage}}.dump());
        throw;
    }
    try{
        const auto artifact=finish_output(true);
        const bool exited=result.termination==ProcessTermination::exited;
        auto receipt=Json{{"operation_id",operation},{"profile_id",profile},{"pid",result.pid},
            {"exit_code",result.exit_code},{"termination",exited?"exited":result.termination==ProcessTermination::cancelled?"cancelled":"timed_out"},
            {"elapsed_ms",result.elapsed_ms},{"stdout",channel(result.stdout_bytes,result.stdout_count)},
            {"stderr",channel(result.stderr_bytes,result.stderr_count)},{"truncated",result.truncated},{"process_tree_retired",true},
            {"independently_verified",false},{"output_artifact",{{"operation_id",operation},{"stdout_bytes",artifact.stdout_bytes},
                {"stderr_bytes",artifact.stderr_bytes},{"state",artifact.state}}}};
        // Preserve the portable status and distinguish actual signal death
        // from a program that deliberately returned the same numeric value.
        if(exited && result.termination_signal)receipt["termination_signal"]=result.termination_signal;
        const auto outcome=receipt.dump();
        const bool retired=exited || service;
        finish(retired?OperationState::succeeded:OperationState::uncertain,outcome);
        if(!retired && result.termination==ProcessTermination::timed_out)
            throw ProcessTimeoutUncertain("Command timed out with possible side effects");
        if(!retired)throw ProcessEffectUncertain("Interrupted validation has possible effects");
        return outcome;
    }catch(const ProcessEffectUncertain&){throw;}
    catch(...){throw ProcessOutcomeUnrecorded("Claimed validation outcome requires recovery");}
}

std::string PosixValidation::server(PersistenceService& store,const std::string& run,const std::string& operation,
    const std::string& request,std::int64_t expiry,std::stop_token cancel,const InstructionPrecondition& guidance){
    const auto args=Json::parse(request);
    const auto action=args.at("action").get<std::string>();
    if(!args.is_object()||!args.at("port").is_number_integer()||args.at("port")<1024||args.at("port")>65535)
        throw std::invalid_argument("Expected a local development port");
    const int port=args.at("port");
    const auto key=store.run(run).get().session_id+":"+std::to_string(port);
    auto& jobs=impl_->jobs;
    auto found=jobs.find(key);
    auto error=[](const char* code){return Json{{"error",{{"code",code}}}}.dump();};
    auto collect=[&]{
        auto job=std::move(found->second);
        jobs.erase(found);
        job->worker.request_stop();
        job->worker.join();
        auto receipt=Json::parse(job->outcome.get());
        receipt["state"]="stopped";
        return receipt.dump();
    };
    if(action!="start"&&action!="restart"&&action!="status"&&action!="stop")
        throw std::invalid_argument("Unknown development server operation");
    if(action!="start" && args.size()!=2+(action=="status" && args.contains("path")))throw std::invalid_argument("Expected action and port");
    auto path=args.value("path",std::string("/"));
    if(path.empty())path="/";
    if(!valid_page_path(path))
        return Json{{"error",{{"code","invalid_page_path"},{"message","Use a relative URL beginning with a single slash, without a query or fragment."}}}}.dump();
    const std::string url=development_url(port,path);
    if(action!="start" && found==jobs.end())return error("no_server_in_session");
    if(action=="stop" || (found!=jobs.end() && found->second->finished() && action!="restart"))
        return collect();
    if(action=="start" && found!=jobs.end())return error("already_started_use_status");
    if(action=="start" || action=="restart"){
        const bool restart=action=="restart";
        if(!restart && jobs.size()>=8){
            for(auto it=jobs.begin();it!=jobs.end();){
                if(!it->second->finished()){++it;continue;}
                auto expired=std::move(it->second);
                it=jobs.erase(it);
                expired->worker.join();
                (void)expired->outcome.get();
            }
            if(jobs.size()>=8)return error("server_limit");
        }
        auto job=std::make_unique<ServerJob>();
        job->operation=operation;
        job->port=port;
        if(restart){
            job->command=found->second->command;
            job->url=found->second->url;
        }else{
            if(args.size()!=4+args.contains("path"))throw std::invalid_argument("Unexpected server arguments");
            job->url=url;
            job->command=resolve_command(args.at("executable"),args.at("arguments"));
            job->command.id="development-server";
            if(!available_port(port))return error("port_in_use");
        }
        const auto& workspace=impl_->workspace;
        const auto& command=job->command;
        OperationSpec spec{run,workspace.workspace_id,"run_process",Json{
            {"workspace_id",workspace.workspace_id},{"folder_id",workspace.workspace_id},{"workspace_revision",1},
            {"target_workspace_id",workspace.workspace_id},{"profile_id",command.id},{"profile_revision",1},
            {"executable",command.executable},{"executable_id",command.binding},{"arguments",command.arguments},
            {"workdir",workspace.root},{"directory_id",workspace.workspace_id},{"timeout_ms",service_timeout.count()},
            {"output_limit",output_limit},{"environment",Json::array()},{"background",true},{"persistent",true},
            {"server_action",action},{"server_url",job->url}}.dump(),{"process-service:"+operation}};
        acquire_process(workspace,command,store,operation,spec,expiry,cancel,guidance);
        try{
            if(cancel.stop_requested())throw ProcessBeforeDispatchError("Cancelled");
            if(restart)(void)collect();
            if(!available_port(port))throw ProcessBeforeDispatchError("Port unavailable");
            std::packaged_task<std::string(std::stop_token)> task(
                [this,&store,run,operation,command](std::stop_token stop){
                    return impl_->dispatch(store,run,operation,command,service_timeout,stop,true);
                });
            job->outcome=task.get_future();
            found=jobs.emplace(key,std::move(job)).first;
            try{found->second->worker=std::jthread(std::move(task));}
            catch(...){jobs.erase(found);throw;}
        }catch(...){
            (void)store.finish_operation(operation,OperationState::failed,R"({"reason":"server_not_started"})").get();
            throw;
        }
    }
    auto& job=*found->second;
    if(action=="status" && args.contains("path"))job.url=url;
    const auto until=Clock::now()+(action=="status"?0s:15s);
    long status=0;
    do{
        if(job.finished() || (cancel.stop_requested() && action!="status"))return collect();
        status=probe(job.url);
        if(status || cancel.stop_requested() || Clock::now()>=until)break;
        std::this_thread::sleep_for(150ms);
    }while(true);
    if(job.finished())return collect();
    Json reply{{"operation_id",job.operation},{"port",port},{"http_status",status},{"state","starting"}};
    if(status>=200 && status<300){
        reply["state"]="ready";
        reply["url"]=job.url;
    }else if(status)reply["state"]="http_error";
    return reply.dump();
}
}

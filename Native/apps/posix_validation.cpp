#include "posix_validation.hpp"
#include "../src/posix_workspace_files.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/permission_waiter.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/process_executor.hpp"
#include "agentflow/run_executor.hpp"
#include "nlohmann/json.hpp"
#include <algorithm>
#include <array>
#include <cerrno>
#include <csignal>
#include <fcntl.h>
#include <filesystem>
#include <fstream>
#include <map>
#include <poll.h>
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
struct ValidationCommand {std::string id, executable, binding; std::vector<std::string> arguments;};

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

class ValidationChild {
    pid_t pid_;
    bool reaped_ = false;
public:
    explicit ValidationChild(pid_t pid):pid_(pid){}
    void terminate() const { if(::kill(-pid_,SIGKILL)!=0&&errno!=ESRCH)throw ProcessEffectUncertain("Could not terminate validation process group"); }
    bool group_empty() const {
        if(::kill(-pid_,0)==0)return false;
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
            ::kill(-pid_,SIGKILL);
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

ProcessResult launch(const ValidationCommand& profile,const ExecutionWorkspaceMetadata& workspace,
    std::chrono::milliseconds budget,PersistenceService& store,const std::string& run,
    const std::string& operation,std::stop_token cancel){
    const auto start=Clock::now();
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
    checked(posix_spawnattr_setflags(&attributes.value,POSIX_SPAWN_SETPGROUP|POSIX_SPAWN_CLOEXEC_DEFAULT));
    checked(posix_spawnattr_setpgroup(&attributes.value,0));
    std::vector<std::string> arguments=profile.arguments;
    arguments.insert(arguments.begin(),profile.executable);
    std::vector<char*> argv;
    for(auto& entry:arguments)argv.push_back(entry.data());
    argv.push_back(nullptr);
    std::array environment{std::string("PATH=/usr/bin:/bin"),std::string("CI=1"),std::string("NO_COLOR=1")};
    std::array<char*,4> env{environment[0].data(),environment[1].data(),environment[2].data(),nullptr};
    if(cancel.stop_requested()||Clock::now()>=start+budget)throw ProcessCancelledBeforeDispatch("Validation cancelled before dispatch");
    pid_t pid=0;
    checked(posix_spawn(&pid,profile.executable.c_str(),&actions.value,&attributes.value,argv.data(),env.data()));
    ValidationChild child(pid);
    output.write.close();
    errors.write.close();
    try{
        ProcessResult result{static_cast<std::uint32_t>(pid),0,ProcessTermination::exited,{},{},0,0,false,0};
        auto limit=start+budget;
        bool terminated=false;
        int status=0;
        for(;;){
            drain(output,false,result,store,run,operation);
            drain(errors,true,result,store,run,operation);
            if(output.eof&&errors.eof){
                if(const auto exit=child.reap_if_exited()){
                    // Once the root PID can be reused, only observe the group.
                    status=*exit;
                    const auto cleanup=Clock::now()+5s;
                    while(!child.group_empty()){
                        if(Clock::now()>=cleanup)throw ProcessEffectUncertain("Validation descendants did not retire");
                        ::poll(nullptr,0,15);
                    }
                    break;
                }
            }
            const auto now=Clock::now();
            if(!terminated&&(cancel.stop_requested()||now>=limit)){
                child.terminate();
                terminated=true;
                result.termination=cancel.stop_requested()?ProcessTermination::cancelled:ProcessTermination::timed_out;
                limit=now+5s;
            }else if(terminated&&now>=limit)throw ProcessEffectUncertain("Validation process retirement was not established");
            pollfd sources[]{{output.eof?-1:output.read.get(),POLLIN,0},{errors.eof?-1:errors.read.get(),POLLIN,0}};
            ::poll(sources,2,15);
        }
        result.exit_code=WIFEXITED(status)?WEXITSTATUS(status):128+WTERMSIG(status);
        result.elapsed_ms=std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now()-start).count();
        return result;
    }catch(...){throw ProcessEffectUncertain("Validation process or its recorded output could not be confirmed");}
}

Json channel(std::string_view bytes,std::uint64_t count){
    try{(void)Json(bytes).dump();return {{"encoding","utf-8"},{"data",bytes},{"byte_count",count},{"retained_bytes",bytes.size()}};}
    catch(const Json::type_error&){
        constexpr char hex[]="0123456789abcdef";
        std::string encoded;
        for(const unsigned char byte:bytes){encoded+=hex[byte>>4];encoded+=hex[byte&15];}
        return {{"encoding","hex"},{"data",std::move(encoded)},{"byte_count",count},{"retained_bytes",bytes.size()}};
    }
}
}

struct PosixValidation::Impl {
    ExecutionWorkspaceMetadata workspace;
    std::map<std::string,ValidationCommand> commands;
};

PosixValidation::PosixValidation(std::string configuration,const ExecutionWorkspaceMetadata& workspace)
    :impl_(std::make_unique<Impl>(Impl{workspace,{}})){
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
    const std::string& profile,std::int64_t expiry,std::stop_token cancel){
    const auto item=impl_->commands.find(profile);
    if(item==impl_->commands.end())throw std::invalid_argument("Unknown validation profile");
    const auto& command=item->second;
    const auto& workspace=impl_->workspace;
    const auto ms=[] {return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();};
    const auto budget=std::min(std::chrono::duration_cast<std::chrono::milliseconds>(timeout),std::chrono::milliseconds(expiry-ms()));
    if(budget.count()<1)throw PermissionExpired("No remaining validation budget");
    const OperationSpec spec{run,workspace.workspace_id,"run_process",Json{
        {"workspace_id",workspace.workspace_id},{"folder_id",workspace.workspace_id},{"workspace_revision",1},
        {"target_workspace_id",workspace.workspace_id},{"profile_id",profile},{"profile_revision",1},
        {"executable",command.executable},{"executable_id",command.binding},{"arguments",command.arguments},
        {"workdir",workspace.root},{"directory_id",workspace.workspace_id},{"timeout_ms",budget.count()},
        {"output_limit",output_limit},{"environment",Json::array()},{"background",false},{"persistent",false}}.dump(),
        {"process-profile:"+profile}};
    PermissionWaiter(store).acquire(operation,spec,expiry,cancel);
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
    ProcessResult result{};
    try{
        const auto remaining=std::min(budget,std::chrono::milliseconds(expiry-ms()));
        result=launch(command,workspace,remaining,store,run,operation,cancel);
    }catch(const ProcessBeforeDispatchError&){
        (void)finish_output(true);
        finish(OperationState::failed,R"({"reason":"process_not_dispatched"})");
        throw;
    }catch(...){
        (void)finish_output(false);
        finish(OperationState::uncertain,R"({"reason":"process_effect_uncertain"})");
        throw;
    }
    try{
        const auto artifact=finish_output(true);
        const bool exited=result.termination==ProcessTermination::exited;
        const auto outcome=Json{{"operation_id",operation},{"profile_id",profile},{"pid",result.pid},
            {"exit_code",result.exit_code},{"termination",exited?"exited":result.termination==ProcessTermination::cancelled?"cancelled":"timed_out"},
            {"elapsed_ms",result.elapsed_ms},{"stdout",channel(result.stdout_bytes,result.stdout_count)},
            {"stderr",channel(result.stderr_bytes,result.stderr_count)},{"truncated",result.truncated},{"process_tree_retired",true},
            {"independently_verified",false},{"output_artifact",{{"operation_id",operation},{"stdout_bytes",artifact.stdout_bytes},
                {"stderr_bytes",artifact.stderr_bytes},{"state",artifact.state}}}}.dump();
        finish(exited?OperationState::succeeded:OperationState::uncertain,outcome);
        if(!exited)throw ProcessEffectUncertain("Interrupted validation has possible effects");
        return outcome;
    }catch(const ProcessEffectUncertain&){throw;}
    catch(...){throw ProcessOutcomeUnrecorded("Claimed validation outcome requires recovery");}
}
}

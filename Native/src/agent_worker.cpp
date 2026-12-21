#include "agentflow/agent_worker.hpp"
#include "agent_worker_sdk_values.hpp"
#include "agentflow/xlang_python.hpp"
#include "agentflow/python_tool_ipc_api.hpp"
#include "agentflow/xmind_ipc_api.hpp"
#include "agentflow/xmind_ipc_runtime.hpp"
#include "xlang3/cpp/runtime.h"
#include "xlang3/abi/xapi.h"
#include <nlohmann/json.hpp>
#include <chrono>
#include <array>
#include <algorithm>
#include <charconv>
#include <filesystem>
#include <stdexcept>
#include <thread>
#include <vector>
#include <map>
#include <memory>
#include <mutex>
#include <unordered_map>
#include <exception>
#include <cstddef>
#include <utility>
#if defined(_WIN32)
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
#else
#include <cerrno>
#include <fcntl.h>
#include <spawn.h>
#include <signal.h>
#include <sys/random.h>
#include <sys/stat.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <unistd.h>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif
#endif

namespace agentflow {
namespace {
using Json=nlohmann::json;
std::string path_text(const std::filesystem::path& path) {
    const auto value=path.u8string();
    return {reinterpret_cast<const char*>(value.data()),value.size()};
}
std::filesystem::path executable_path() {
#if defined(_WIN32)
    std::wstring path(32768,L'\0');
    const auto size=GetModuleFileNameW(nullptr,path.data(),static_cast<DWORD>(path.size()));
    if(!size||size>=path.size())throw std::runtime_error("Cannot resolve xmind worker executable");
    path.resize(size);return std::filesystem::path(path);
#elif defined(__APPLE__)
    std::uint32_t size=0;
    _NSGetExecutablePath(nullptr,&size);
    std::vector<char> path(size);
    if(!size||_NSGetExecutablePath(path.data(),&size))throw std::runtime_error("Cannot resolve xmind worker executable");
    return std::filesystem::canonical(path.data());
#else
    return std::filesystem::canonical("/proc/self/exe");
#endif
}
std::string required_arg(int argc,char** argv,const char* name) {
    std::string result;
    for(int i=1;i+1<argc;++i)if(std::string_view(argv[i])==name){if(!result.empty())throw std::invalid_argument("Duplicate worker option");result=argv[i+1];}
    if(result.empty()||result.find('\0')!=std::string::npos)throw std::invalid_argument("Missing agent worker option");
    return result;
}
std::uint32_t port_arg(const std::string& value) {
    std::uint32_t port=0;const auto parsed=std::from_chars(value.data(),value.data()+value.size(),port);
    if(parsed.ec!=std::errc{}||parsed.ptr!=value.data()+value.size()||port<1||port>65535)throw std::invalid_argument("Invalid agent worker port");return port;
}
void validate_json_result(const std::string& value) {
    if(value.empty()||value.size()>1024*1024)throw std::runtime_error("Agent worker result exceeds limit");
    const auto parsed=Json::parse(value);(void)parsed;
}
void clear_secret(std::array<unsigned char,32>& secret){
    volatile unsigned char* bytes=secret.data();
    for(std::size_t i=0;i<secret.size();++i)bytes[i]=0;
}
#if defined(_WIN32)
std::wstring wide(const std::string& value) {
    if(value.empty()||value.size()>32768||value.find('\0')!=std::string::npos)throw std::invalid_argument("Invalid worker launch argument");
    const auto size=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),nullptr,0);
    if(!size)throw std::invalid_argument("Worker launch arguments must be UTF-8");
    std::wstring result(size,L'\0');MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),result.data(),size);return result;
}
std::wstring quote(const std::wstring& value) {
    std::wstring result=L"\"";std::size_t slashes=0;
    for(wchar_t c:value){if(c==L'\\'){++slashes;continue;}result.append(c==L'\"'?slashes*2+1:slashes,L'\\');slashes=0;result.push_back(c);}
    result.append(slashes*2,L'\\');result.push_back(L'\"');return result;
}
struct WorkerSession {
    std::timed_mutex invocation;
    DWORD pid() const{return GetProcessId(process);}
    HANDLE process=nullptr;
    std::uint32_t port=0;
    std::array<unsigned char,32> secret{};
    ~WorkerSession(){retire();}
    bool alive() const { return process&&WaitForSingleObject(process,0)==WAIT_TIMEOUT; }
    void stop_process() const { if(process)TerminateProcess(process,1); }
    void retire(WorkerEffect* =nullptr) {
        if(!process)return;
        if(WaitForSingleObject(process,0)==WAIT_TIMEOUT)TerminateProcess(process,1);
        WaitForSingleObject(process,5000);CloseHandle(process);process=nullptr;port=0;
        clear_secret(secret);
    }
};
struct WorkerHandle {
    HANDLE value=nullptr;
    explicit WorkerHandle(HANDLE handle=nullptr):value(handle){}
    ~WorkerHandle(){reset();}
    WorkerHandle(const WorkerHandle&)=delete;
    WorkerHandle& operator=(const WorkerHandle&)=delete;
    void reset(){if(value&&value!=INVALID_HANDLE_VALUE)CloseHandle(value);value=nullptr;}
};
struct WorkerAttributes {
    std::vector<std::byte> storage;
    LPPROC_THREAD_ATTRIBUTE_LIST value=nullptr;
    explicit WorkerAttributes(HANDLE* handles) {
        SIZE_T size=0;InitializeProcThreadAttributeList(nullptr,1,0,&size);
        if(!size)throw std::runtime_error("Cannot size worker handle attributes");
        storage.resize(size);value=reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage.data());
        if(!InitializeProcThreadAttributeList(value,1,0,&size)){value=nullptr;throw std::runtime_error("Cannot initialize worker handle attributes");}
        if(!UpdateProcThreadAttribute(value,0,PROC_THREAD_ATTRIBUTE_HANDLE_LIST,handles,3*sizeof(HANDLE),nullptr,nullptr)){
            DeleteProcThreadAttributeList(value);value=nullptr;throw std::runtime_error("Cannot restrict worker handle inheritance");
        }
    }
    ~WorkerAttributes(){if(value)DeleteProcThreadAttributeList(value);}
};
std::uint32_t random_port() {
    std::uint32_t value=0;
    if(BCryptGenRandom(nullptr,reinterpret_cast<PUCHAR>(&value),sizeof(value),BCRYPT_USE_SYSTEM_PREFERRED_RNG)!=0)throw std::runtime_error("Cannot create agent worker endpoint");
    return 20000+(value%40000);
}
std::array<unsigned char,32> random_worker_secret() {
    std::array<unsigned char,32> result{};
    if(BCryptGenRandom(nullptr,result.data(),static_cast<ULONG>(result.size()),BCRYPT_USE_SYSTEM_PREFERRED_RNG)!=0)
        throw std::runtime_error("Cannot create xMind worker capability");
    return result;
}
#else
#include "agent_worker_posix.inc"
#endif
std::string hex(const unsigned char* bytes,std::size_t size) {
    constexpr char digits[]="0123456789abcdef";std::string result(size*2,'0');
    for(std::size_t i=0;i<size;++i){result[i*2]=digits[bytes[i]>>4];result[i*2+1]=digits[bytes[i]&15];}
    return result;
}
struct CallableState {
    X::Runtime& runtime;
    std::string module,function;
    std::array<unsigned char,32> secret;
    std::mutex invocation;
    CallableState(X::Runtime& runtime,std::string module,std::string function,const std::array<unsigned char,32>& secret):runtime(runtime),module(std::move(module)),function(std::move(function)),secret(secret){
        X::Module application(runtime,this->module.c_str());
        if(!application[this->function.c_str()].IsValid())throw std::invalid_argument("Trusted worker callable is unavailable");
    }
    ~CallableState(){clear_secret(secret);}
};
std::mutex callable_binding_mutex;
std::shared_ptr<CallableState> callable_binding;
auto current_worker_pid(){
#ifdef _WIN32
    return GetCurrentProcessId();
#else
    return getpid();
#endif
}
class NativeToolWorker {
    std::shared_ptr<CallableState> state_;
public:
    NativeToolWorker()=default;
    explicit NativeToolWorker(std::shared_ptr<CallableState> state):state_(std::move(state)){}
    X::Value Identity(){
        if(!state_)throw std::runtime_error("Trusted callable is unbound");
        auto value=X::Value::Dict(Host());
        value.Set("pid",X::Value(static_cast<std::int64_t>(current_worker_pid())));
        value.Set("module",X::Value::String(Host(),state_->module));
        value.Set("function",X::Value::String(Host(),state_->function));return value;
    }
    X::Value Invoke(X::Value input){
        if(!state_||!input.IsDict())throw std::invalid_argument("Trusted callable arguments must be an object");
        std::lock_guard lock(state_->invocation);
        X::Module application(state_->runtime,state_->module.c_str());
        X::Value result;
        if(sdk_values::from_value(input).dump().size()>256*1024)
            throw std::invalid_argument("Trusted callable arguments exceed limits");
        if(!application[state_->function.c_str()].Call(std::vector<X::Value>{input},result))
            throw XlangPythonExecutionError();
        validate_json_result(sdk_values::from_value(result).dump());
        return result;
    }
    BEGIN_PACKAGE(NativeToolWorker)
        APISET().AddFunc<0>("Identity",&NativeToolWorker::Identity);
        APISET().AddFunc<1>("Invoke",&NativeToolWorker::Invoke);
    END_PACKAGE
};
struct CallableObjects {BEGIN_PACKAGE(CallableObjects) APISET().AddClass<0,NativeToolWorker>("Callable"); END_PACKAGE};
CallableObjects& callable_objects(){static auto owner=[] {auto value=std::make_shared<CallableObjects>();retain_xmind_ipc_service(value);(void)xmind_ipc_runtime().RegisterPackage("_xmind_callable_objects",*value);return value;}();return *owner;}
X::Value call_sdk(const X::Value& method,std::vector<X::Value> arguments={}){X::Value result;if(!method.Call(arguments,result))throw std::runtime_error("Trusted callable SDK method failed; no replay authorized");return result;}
X::Value worker_services(X::Runtime& runtime,const std::string& endpoint){auto root=runtime.ImportRemote("xmind",endpoint.c_str());return call_sdk(root["PythonTools"]);}
X::Value open_callable(X::Runtime& runtime,const WorkerSession& session,const std::string& module,const std::string& function){
    X3LrpcEndpointInfo info{};info.size=sizeof(info);
    const auto endpoint="lrpc:"+std::to_string(session.port);
    if(x3_runtime_probe_remote(runtime.get(),endpoint.c_str(),100,&info)!=X3_STATUS_OK||info.pid!=session.pid())
        throw std::runtime_error("Worker endpoint identity changed before authorization");
#ifndef _WIN32
    if(info.session_id!=session.listener_id)throw std::runtime_error("Worker listener changed before authorization");
#endif
    const auto services=worker_services(runtime,endpoint);
    auto worker=call_sdk(services["Open"],{X::Value(runtime,hex(session.secret.data(),session.secret.size()))});
    const auto identity=call_sdk(worker["Identity"]);
    if(!identity.IsDict()||identity.Size()!=3||!identity["pid"].IsInt64()||identity["pid"].ToInt64()!=session.pid()||identity["module"].ToString()!=module||identity["function"].ToString()!=function)
        throw std::runtime_error("Trusted callable SDK object identity differs");
    return worker;
}
#ifdef _WIN32
void write_worker_secret(HANDLE pipe,const std::array<unsigned char,32>& secret) {
    std::size_t offset=0;
    while(offset<secret.size()){
        DWORD written=0;
        if(!WriteFile(pipe,secret.data()+offset,static_cast<DWORD>(secret.size()-offset),&written,nullptr)||!written)
            throw std::runtime_error("Cannot deliver private xMind worker capability");
        offset+=written;
    }
}
std::vector<wchar_t> worker_environment() {
    std::map<std::wstring,std::wstring> variables;
    std::array<wchar_t,32768> path{};
    const auto windows_size=GetWindowsDirectoryW(path.data(),static_cast<UINT>(path.size()));
    if(!windows_size||windows_size>=path.size())throw std::runtime_error("Cannot create private worker environment");
    variables[L"SystemRoot"]=std::wstring(path.data(),windows_size);
    const auto temporary_size=GetTempPathW(static_cast<DWORD>(path.size()),path.data());
    if(!temporary_size||temporary_size>=path.size())throw std::runtime_error("Cannot create private worker environment");
    variables[L"TEMP"]=std::wstring(path.data(),temporary_size);variables[L"TMP"]=variables[L"TEMP"];
    std::vector<wchar_t> result;
    for(const auto& [key,value]:variables){result.insert(result.end(),key.begin(),key.end());result.push_back(L'=');result.insert(result.end(),value.begin(),value.end());result.push_back(L'\0');}
    result.push_back(L'\0');return result;
}
#endif
std::string worker_key(const std::string& modules,const std::string& stdlib,const std::string& code_root,
    const std::string& module,const std::string& function,const std::string& executable) {
    std::string key;
    for(const auto* value:{&modules,&stdlib,&code_root,&module,&function,&executable}){
        key+=std::to_string(value->size());key.push_back(':');key+=*value;key.push_back('\0');
    }
    return key;
}
std::shared_ptr<WorkerSession> worker_session(const std::string& key) {
    static std::mutex mutex;
    static std::unordered_map<std::string,std::shared_ptr<WorkerSession>> sessions;
    std::lock_guard lock(mutex);
    if(const auto found=sessions.find(key);found!=sessions.end())return found->second;
    constexpr std::size_t max_sessions=16;
    if(sessions.size()>=max_sessions){
        const auto idle=std::find_if(sessions.begin(),sessions.end(),[](const auto& entry){return entry.second.use_count()==1;});
        if(idle==sessions.end())throw std::runtime_error("xMind agent worker capacity reached");
        idle->second->retire();sessions.erase(idle);
    }
    auto session=std::make_shared<WorkerSession>();sessions.emplace(key,session);return session;
}
void start_worker(WorkerSession& session,const std::filesystem::path& binary,
    const std::string& modules_root,const std::string& stdlib_root,const std::string& code_root,
    const std::string& module,const std::string& function,std::stop_token cancel,WorkerEffect* effect) {
    // Never respawn after launch. Module import can have effects before
    // the first successful probe, including on failed initialization.
    if(cancel.stop_requested())throw XlangPythonCancelled();
#ifdef _WIN32
    const auto port=random_port();std::wstring command=quote(binary.wstring())+L" worker";
    for(const auto& [key,value]:std::vector<std::pair<std::string,std::string>>{{"--agent-port",std::to_string(port)},{"--modules",modules_root},{"--stdlib",stdlib_root},{"--code-root",code_root},{"--module",module},{"--function",function}})command+=L" "+quote(wide(key))+L" "+quote(wide(value));
    command.push_back(L'\0');
    SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES),nullptr,TRUE};HANDLE read_pipe=nullptr,write_pipe=nullptr;
    if(!CreatePipe(&read_pipe,&write_pipe,&security,0))throw std::runtime_error("Cannot create private xMind worker channel");
    WorkerHandle child_input(read_pipe),parent_output(write_pipe);
    if(!SetHandleInformation(parent_output.value,HANDLE_FLAG_INHERIT,0))throw std::runtime_error("Cannot protect xMind worker channel");
    WorkerHandle child_stdout(CreateFileW(L"NUL",GENERIC_WRITE,FILE_SHARE_READ|FILE_SHARE_WRITE,&security,OPEN_EXISTING,0,nullptr));
    WorkerHandle child_stderr(CreateFileW(L"NUL",GENERIC_WRITE,FILE_SHARE_READ|FILE_SHARE_WRITE,&security,OPEN_EXISTING,0,nullptr));
    if(child_stdout.value==INVALID_HANDLE_VALUE||child_stderr.value==INVALID_HANDLE_VALUE)throw std::runtime_error("Cannot create private worker output handles");
    HANDLE inherited[]{child_input.value,child_stdout.value,child_stderr.value};WorkerAttributes attributes(inherited);
    STARTUPINFOEXW startup{};startup.StartupInfo.cb=sizeof(startup);startup.StartupInfo.dwFlags=STARTF_USESTDHANDLES|STARTF_USESHOWWINDOW;startup.StartupInfo.wShowWindow=SW_HIDE;startup.StartupInfo.hStdInput=inherited[0];startup.StartupInfo.hStdOutput=inherited[1];startup.StartupInfo.hStdError=inherited[2];startup.lpAttributeList=attributes.value;
    PROCESS_INFORMATION created{};auto environment=worker_environment();auto secret=random_worker_secret();
    if(!CreateProcessW(binary.c_str(),command.data(),nullptr,nullptr,TRUE,EXTENDED_STARTUPINFO_PRESENT|CREATE_NO_WINDOW|CREATE_UNICODE_ENVIRONMENT,environment.data(),binary.parent_path().c_str(),&startup.StartupInfo,&created))throw std::runtime_error("Cannot start xMind agent worker");
    if(effect)effect->dispatched=true;
    CloseHandle(created.hThread);session.process=created.hProcess;session.port=port;session.secret=secret;child_input.reset();child_stdout.reset();child_stderr.reset();
    try{write_worker_secret(parent_output.value,secret);parent_output.reset();}
    catch(...){parent_output.reset();clear_secret(secret);session.retire();throw;}
    clear_secret(secret);
#else
    spawn_worker(session,binary,modules_root,stdlib_root,code_root,module,function);
    if(effect)effect->dispatched=true;
    const auto port=session.port;
#endif
    X::Runtime probe;const std::string endpoint="lrpc:"+std::to_string(port);const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(15);
    while(std::chrono::steady_clock::now()<deadline){
        if(cancel.stop_requested())throw XlangPythonCancelled();
        if(!session.alive())break;
        X3LrpcEndpointInfo info{};info.size=sizeof(info);
        if(x3_runtime_probe_remote(probe.get(),endpoint.c_str(),100,&info)==X3_STATUS_OK&&info.pid==session.pid()){
#ifndef _WIN32
            session.listener_id=info.session_id;
#endif
            const auto services=worker_services(probe,endpoint);X::Value refused;
            if(services["Open"].Call(std::vector<X::Value>{X::Value(probe,"")},refused))throw std::runtime_error("xMind worker accepted an unauthenticated capability");
            (void)open_callable(probe,session,module,function);
            return;
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(25));
    }
    throw std::runtime_error("xMind agent worker did not become ready");
}
#ifndef _WIN32
struct WorkerRoot {
    BEGIN_PACKAGE(WorkerRoot)
        APISET().AddClass<0,PythonToolsApi>("PythonTools");
    END_PACKAGE
};
#endif
}

X::Value PythonToolsApi::Open(std::string capability){
    std::shared_ptr<CallableState> state;{std::lock_guard lock(callable_binding_mutex);state=callable_binding;}
    if(!state||capability.size()!=64||capability!=hex(state->secret.data(),state->secret.size()))throw std::invalid_argument("Trusted callable capability is unavailable");
    return callable_objects().__xlang3_package_->CreateInstance("Callable",std::make_shared<NativeToolWorker>(std::move(state)));
}

int run_agent_worker(int argc,char** argv) {
    if(argc!=13)throw std::invalid_argument("Invalid private agent worker invocation");
    const auto port=port_arg(required_arg(argc,argv,"--agent-port"));
    const auto modules=required_arg(argc,argv,"--modules");
    const auto stdlib=required_arg(argc,argv,"--stdlib");
    const auto code_root=required_arg(argc,argv,"--code-root");
    const auto module_name=required_arg(argc,argv,"--module");const auto function_name=required_arg(argc,argv,"--function");
    std::array<unsigned char,32> secret{};
#ifdef _WIN32
    std::size_t offset=0;const auto input=GetStdHandle(STD_INPUT_HANDLE);
    while(offset<secret.size()){
        DWORD count=0;if(input==nullptr||input==INVALID_HANDLE_VALUE||!ReadFile(input,secret.data()+offset,static_cast<DWORD>(secret.size()-offset),&count,nullptr)||!count)
            throw std::runtime_error("xMind worker did not receive its private capability");
        offset+=count;
    }
#else
    WorkerReservation reserved;
    receive_worker_secret(secret,port,reserved);
#endif
    auto& runtime=xmind_ipc_runtime();
    runtime.AddImportRoot(modules);runtime.AddImportRoot(stdlib);runtime.AddImportRoot(code_root);
    {std::lock_guard lock(callable_binding_mutex);if(callable_binding)throw std::runtime_error("Trusted callable is already bound");callable_binding=std::make_shared<CallableState>(runtime,module_name,function_name,secret);}
    clear_secret(secret);
    (void)callable_objects();configure_xmind_ipc_port(port);
#ifdef _WIN32
    ensure_xmind_ipc_api();
#else
    auto root=std::make_shared<WorkerRoot>();
    retain_xmind_ipc_service(root);
    auto package=runtime.RegisterPackage("xmind",*root);
    runtime.RegisterRemoteObject("xmind",package);
    (void)xmind_ipc_port();
#endif
    for(;;)std::this_thread::sleep_for(std::chrono::seconds(1));
    return 0;
}

std::string XlangPythonCallable::invoke_json_worker(const std::string& arguments_json,std::stop_token cancel,WorkerEffect* effect) const {
    return invoke_xlang_python_worker(modules_root_,stdlib_root_,code_root_,module_,function_,arguments_json,cancel,worker_executable_,effect);
}

std::string invoke_xlang_python_worker(const std::string& modules_root,const std::string& stdlib_root,
    const std::string& code_root,const std::string& module,const std::string& function,
    const std::string& arguments_json,std::stop_token cancel,const std::string& worker_executable,WorkerEffect* effect) {
    if(effect)*effect={};
    if(arguments_json.size()>256*1024)throw std::invalid_argument("xlang3 tool arguments exceed limits");
    const auto arguments=Json::parse(arguments_json,[](int depth,Json::parse_event_t,Json&){
        if(depth>24)throw std::invalid_argument("Trusted callable arguments exceed nesting limit");
        return true;
    });if(!arguments.is_object())throw std::invalid_argument("xlang3 tool arguments must be an object");
    if(cancel.stop_requested())throw XlangPythonCancelled();
    const auto binary=worker_executable.empty()?executable_path():std::filesystem::u8path(worker_executable);
    auto session=worker_session(worker_key(modules_root,stdlib_root,code_root,module,function,path_text(binary)));
    std::unique_lock invocation(session->invocation,std::defer_lock);
    while(!invocation.try_lock_for(std::chrono::milliseconds(25)))
        if(cancel.stop_requested())throw XlangPythonCancelled();
    if(cancel.stop_requested())throw XlangPythonCancelled();
    if(!session->alive()){
        session->retire();
        try{start_worker(*session,binary,modules_root,stdlib_root,code_root,module,function,cancel,effect);}
        catch(...){session->retire(effect);throw;}
    }
    std::string serialized;std::exception_ptr failure;
    {
        std::stop_callback stop(cancel,[session]{session->stop_process();});
#ifndef _WIN32
        // LRPC detects peer loss via kill(pid, 0), which still succeeds for
        // zombies. Reap a crashed worker while this thread waits for its reply.
        std::jthread reaper([session](std::stop_token done){
            while(!done.stop_requested()&&session->alive())
                std::this_thread::sleep_for(std::chrono::milliseconds(25));
        });
#endif
        try{
            X::Runtime probe;probe.AddImportRoot(modules_root);probe.AddImportRoot(stdlib_root);
            auto worker=open_callable(probe,*session,module,function);
            const auto input=sdk_values::to_value(probe.host(),arguments);
            if(cancel.stop_requested())throw XlangPythonCancelled();
            if(effect)effect->dispatched=true;
            const auto value=call_sdk(worker["Invoke"],{input});
            serialized=sdk_values::from_value(value).dump();
            validate_json_result(serialized);
        }catch(...){failure=std::current_exception();}
    }
    if(cancel.stop_requested()){session->retire(effect);throw XlangPythonCancelled();}
    if(failure){session->retire(effect);std::rethrow_exception(failure);}
    return serialized;
}
}

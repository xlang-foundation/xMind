#include "agentflow/process.hpp"
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
#include <algorithm>
#include <array>
#include <cstddef>
#include <filesystem>
#include <iomanip>
#include <map>
#include <memory>
#include <sstream>
#include <thread>

namespace agentflow {
namespace {
using Clock=std::chrono::steady_clock;
struct Handle {
    HANDLE value=nullptr;
    explicit Handle(HANDLE h=nullptr):value(h) {}
    ~Handle(){reset();}
    Handle(const Handle&)=delete;Handle& operator=(const Handle&)=delete;
    Handle(Handle&& other) noexcept:value(std::exchange(other.value,nullptr)) {}
    Handle& operator=(Handle&& other) noexcept {if(this!=&other){reset();value=std::exchange(other.value,nullptr);}return *this;}
    void reset() noexcept {if(value && value!=INVALID_HANDLE_VALUE)CloseHandle(value);value=nullptr;}
};
[[noreturn]] void fail(const char* action) {throw ProcessBeforeDispatchError(std::string(action)+" (Windows error "+std::to_string(GetLastError())+")");}
std::wstring wide(const std::string& value) {
    if(value.size()>32768 || value.find('\0')!=std::string::npos)throw std::invalid_argument("Process launch text exceeds limits");
    if(value.empty())return {};
    const auto size=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),nullptr,0);
    if(!size)throw std::invalid_argument("Process launch text must be UTF-8");
    std::wstring result(size,L'\0');MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),result.data(),size);return result;
}
std::wstring quote(const std::wstring& value) {
    // Some Windows tools parse switches directly from the raw command line.
    // Keep plain words and switches bare, but quote shell metacharacters and paths.
    if(!value.empty() && value.find_first_not_of(L"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")==std::wstring::npos)
        return value;
    std::wstring result=L"\"";std::size_t slashes=0;
    for(wchar_t c:value){if(c==L'\\'){++slashes;continue;}result.append(c==L'\"'?slashes*2+1:slashes,L'\\');slashes=0;result.push_back(c);}
    result.append(slashes*2,L'\\');result.push_back(L'\"');return result;
}
std::string identity(HANDLE handle) {
    FILE_ID_INFO info{};if(!GetFileInformationByHandleEx(handle,FileIdInfo,&info,sizeof(info)))fail("Cannot identify process directory");
    bool supported=false;for(auto b:info.FileId.Identifier)supported|=b!=0;
    if(!supported)throw ProcessBeforeDispatchError("Unsupported process directory identity");
    std::ostringstream out;out<<"windows-local-file-v1:"<<std::hex<<std::setfill('0')<<std::setw(16)<<info.VolumeSerialNumber<<":";
    for(auto b:info.FileId.Identifier)out<<std::setw(2)<<static_cast<unsigned>(b);return out.str();
}
struct DirectoryLease {
    std::vector<Handle> handles;
    explicit DirectoryLease(const std::wstring& directory) {
        const std::filesystem::path path(directory);
        const auto root=path.root_name().native();
        if(!path.is_absolute() || root.size()!=2 || root[1]!=L':' || !((root[0]>=L'A' && root[0]<=L'Z') || (root[0]>=L'a' && root[0]<=L'z')))
            throw std::invalid_argument("Process directory must be an absolute local drive path");
        auto current=path.root_path();open(current);
        for(const auto& component:path.relative_path()) {
            const auto part=component.native();if(part.empty() || part==L".")continue;
            if(part==L".." || part.find_first_of(L":<>\"|?*")!=std::wstring::npos || part.back()==L'.' || part.back()==L' ')
                throw std::invalid_argument("Ambiguous process directory component");
            current/=component;open(current);
        }
    }
    void open(const std::filesystem::path& path) {
        // Deny rename/deletion of each bound directory, while allowing writes
        // to its children (including atomic directory publication by tools).
        Handle h(CreateFileW(path.c_str(),FILE_READ_ATTRIBUTES|FILE_TRAVERSE,FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
        if(h.value==INVALID_HANDLE_VALUE)fail("Cannot retain process directory");
        BY_HANDLE_FILE_INFORMATION info{};if(!GetFileInformationByHandle(h.value,&info))fail("Cannot inspect process directory");
        if(!(info.dwFileAttributes&FILE_ATTRIBUTE_DIRECTORY) || (info.dwFileAttributes&FILE_ATTRIBUTE_REPARSE_POINT))throw ProcessBeforeDispatchError("Process directory reparses are unsupported");
        handles.push_back(std::move(h));
    }
    std::string id() const{return identity(handles.back().value);}
};
struct ExecutableLease {
    DirectoryLease directory;
    Handle file;
    std::string bound;
    explicit ExecutableLease(const std::wstring& path):directory(std::filesystem::path(path).parent_path().native()),
        file(CreateFileW(path.c_str(),GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT|FILE_FLAG_SEQUENTIAL_SCAN,nullptr)) {
        if(file.value==INVALID_HANDLE_VALUE)fail("Cannot retain process executable");
        BY_HANDLE_FILE_INFORMATION info{};LARGE_INTEGER size{};
        if(!GetFileInformationByHandle(file.value,&info) || !GetFileSizeEx(file.value,&size))fail("Cannot inspect process executable");
        if(GetFileType(file.value)!=FILE_TYPE_DISK || (info.dwFileAttributes&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT)) || size.QuadPart<=0 || size.QuadPart>256*1024*1024)throw ProcessBeforeDispatchError("Unsupported process executable identity/size");
        struct Hash {
            BCRYPT_ALG_HANDLE algorithm=nullptr;BCRYPT_HASH_HANDLE hash=nullptr;
            ~Hash(){if(hash)BCryptDestroyHash(hash);if(algorithm)BCryptCloseAlgorithmProvider(algorithm,0);}
        } digest;
        if(BCryptOpenAlgorithmProvider(&digest.algorithm,BCRYPT_SHA256_ALGORITHM,nullptr,0)<0 || BCryptCreateHash(digest.algorithm,&digest.hash,nullptr,0,nullptr,0,0)<0)throw ProcessBeforeDispatchError("Cannot initialize executable binding hash");
        std::array<UCHAR,65536> bytes{};std::uint64_t total=0;
        for(;;){DWORD got=0;if(!ReadFile(file.value,bytes.data(),static_cast<DWORD>(bytes.size()),&got,nullptr))fail("Cannot read process executable binding");if(!got)break;total+=got;if(total>256*1024*1024 || BCryptHashData(digest.hash,bytes.data(),got,0)<0)throw ProcessBeforeDispatchError("Cannot hash bounded process executable");}
        if(total!=static_cast<std::uint64_t>(size.QuadPart))throw ProcessBeforeDispatchError("Process executable size changed while binding");
        std::array<UCHAR,32> hash{};if(BCryptFinishHash(digest.hash,hash.data(),static_cast<ULONG>(hash.size()),0)<0)throw ProcessBeforeDispatchError("Cannot finalize executable binding hash");
        std::ostringstream out;out<<"windows-local-executable-v1:"<<identity(file.value)<<":"<<std::hex<<std::setfill('0');for(auto b:hash)out<<std::setw(2)<<static_cast<unsigned>(b);bound=out.str();
    }
};
struct CaseLess {bool operator()(const std::wstring& a,const std::wstring& b) const {return CompareStringOrdinal(a.data(),static_cast<int>(a.size()),b.data(),static_cast<int>(b.size()),TRUE)==CSTR_LESS_THAN;}};
std::vector<wchar_t> environment(const ProcessConfiguration& config) {
    std::map<std::wstring,std::wstring,CaseLess> entries;
    std::array<wchar_t,32768> buffer{};const auto n=GetWindowsDirectoryW(buffer.data(),static_cast<UINT>(buffer.size()));
    if(!n || n>=buffer.size())fail("Cannot obtain process system directory");entries[L"SystemRoot"]=std::wstring(buffer.data(),n);
    // Windows libraries expand paths such as %SystemDrive%\ProgramData. Derive
    // this base value from the OS, rather than forwarding a parent override.
    const auto system_drive=std::filesystem::path(entries[L"SystemRoot"]).root_name().native();
    if(system_drive.empty())throw ProcessBeforeDispatchError("Cannot obtain process system drive");
    entries[L"SystemDrive"]=system_drive;
    // This launcher runs native Windows processes. PowerShell and build
    // scripts use the standard OS variable to select Windows path rules.
    entries[L"OS"]=L"Windows_NT";
    // A GUI host may have no USERNAME. Use the account running the child
    // instead of trusting an arbitrary value from the parent environment.
    DWORD account_size=static_cast<DWORD>(buffer.size());
    if(GetUserNameW(buffer.data(),&account_size)&&account_size>1)
        entries[L"USERNAME"]=std::wstring(buffer.data(),account_size-1);
    const auto t=GetTempPathW(static_cast<DWORD>(buffer.size()),buffer.data());if(!t || t>=buffer.size())fail("Cannot obtain process temporary directory");
    entries[L"TEMP"]=std::wstring(buffer.data(),t);entries[L"TMP"]=entries[L"TEMP"];
    // Keep the child environment useful for ordinary workspace builds while
    // excluding provider credentials and unrelated secrets inherited by the
    // xMind server. PATH is required for shells such as PowerShell to resolve
    // node/npm and the toolchains intentionally installed on this machine.
    constexpr std::array<const wchar_t*,12> inherited{
        L"WINDIR",L"PATH",L"ComSpec",L"PATHEXT",L"USERPROFILE",L"LOCALAPPDATA",
        L"APPDATA",L"HOMEDRIVE",L"HOMEPATH",L"HOME",L"ProgramFiles",L"ProgramFiles(x86)"};
    for(const auto* name:inherited) {
        const auto length=GetEnvironmentVariableW(name,buffer.data(),static_cast<DWORD>(buffer.size()));
        if(!length)continue;
        if(length>=buffer.size())throw ProcessBeforeDispatchError("Inherited process environment value exceeds limits");
        entries[name]=std::wstring(buffer.data(),length);
    }
    for(const auto& extension:config.path_extensions){
        const auto path=wide(extension);
        if(path.find_first_of(L";\"")!=std::wstring::npos || !std::filesystem::path(path).is_absolute() ||
           !std::filesystem::is_directory(path))
            throw ProcessBeforeDispatchError("Invalid trusted tool directory");
        auto& search=entries[L"PATH"];
        if(!search.empty() && search.back()!=L';')search.push_back(L';');
        search+=path;
        if(search.size()>=buffer.size())throw ProcessBeforeDispatchError("Process search path exceeds limits");
    }
    // A GUI launcher can inherit a partial PATHEXT (e.g. just .CPL).
    // Preserve search order and restore native extensions used by cmd and PowerShell.
    auto& extensions=entries[L"PATHEXT"];
    auto normalized=L";"+extensions+L";";
    for(auto& c:normalized)if(c>=L'a'&&c<=L'z')c-=L'a'-L'A';
    for(const std::wstring extension:{L".EXE",L".COM"}){
        if(normalized.find(L";"+extension+L";")!=std::wstring::npos)continue;
        if(!extensions.empty()&&extensions.back()!=L';')extensions.push_back(L';');
        extensions+=extension;
    }
    if(config.environment.size()>64)throw std::invalid_argument("Process environment exceeds limits");
    for(const auto& [key,value]:config.environment) {
        const auto name=wide(key);if(name.empty() || name.size()>256 || name.find(L'=')!=std::wstring::npos)throw std::invalid_argument("Invalid process environment name");
        for(auto c:name)if(c<32)throw std::invalid_argument("Invalid process environment name");
        if(!entries.emplace(name,wide(value)).second)throw std::invalid_argument("Duplicate or reserved process environment name");
    }
    // A pooled MSBuild node can outlive a successful build by minutes.
    // Stop pooling inside owned jobs (including nested builds) so the tree
    // can retire naturally. Preserve explicit trusted profile overrides.
    entries.try_emplace(L"MSBUILDDISABLENODEREUSE",L"1");
    std::vector<wchar_t> result;
    for(const auto& [key,value]:entries){result.insert(result.end(),key.begin(),key.end());result.push_back(L'=');result.insert(result.end(),value.begin(),value.end());result.push_back(L'\0');if(result.size()>65534)throw std::invalid_argument("Process environment block exceeds limits");}
    result.push_back(L'\0');return result;
}
struct CapturePipe {
    Handle reader,writer;bool eof=false;
    CapturePipe() {
        SECURITY_ATTRIBUTES sa{sizeof(SECURITY_ATTRIBUTES),nullptr,TRUE};HANDLE r=nullptr,w=nullptr;
        if(!CreatePipe(&r,&w,&sa,65536))fail("Cannot create process capture pipe");reader=Handle(r);writer=Handle(w);
        if(!SetHandleInformation(reader.value,HANDLE_FLAG_INHERIT,0))fail("Cannot restrict process capture handle");
    }
};
struct Attributes {
    std::vector<std::byte> storage;LPPROC_THREAD_ATTRIBUTE_LIST list=nullptr;
    explicit Attributes(HANDLE* handles) {
        SIZE_T size=0;InitializeProcThreadAttributeList(nullptr,1,0,&size);if(!size)fail("Cannot size process handle attributes");storage.resize(size);list=reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage.data());
        if(!InitializeProcThreadAttributeList(list,1,0,&size)){list=nullptr;fail("Cannot initialize process handle attributes");}
        if(!UpdateProcThreadAttribute(list,0,PROC_THREAD_ATTRIBUTE_HANDLE_LIST,handles,3*sizeof(HANDLE),nullptr,nullptr)){DeleteProcThreadAttributeList(list);list=nullptr;fail("Cannot restrict process handle inheritance");}
    }
    ~Attributes(){if(list)DeleteProcThreadAttributeList(list);}
};
struct Child {
    Handle job,process,thread;bool dispatched=false,retired=false;
    bool empty() const {
        JOBOBJECT_BASIC_ACCOUNTING_INFORMATION info{};
        if(!QueryInformationJobObject(job.value,JobObjectBasicAccountingInformation,&info,sizeof(info),nullptr))throw ProcessEffectUncertain("job_accounting_error:"+std::to_string(GetLastError()));
        return info.ActiveProcesses==0;
    }
    // MSVC can leave a telemetry client or debug database server idle
    // after CMake exits. Only retire a sole owned toolchain helper.
    void retire_idle_msvc_helper() const {
        if(WaitForSingleObject(process.value,0)!=WAIT_OBJECT_0)return;
        // CREATE_NO_WINDOW may add a private system console host to the
        // job. Never terminate it. It exits when the last client exits.
        // A configure can leave both the PDB server and telemetry helper,
        // each with a console host. Validate the entire snapshot first.
        struct { JOBOBJECT_BASIC_PROCESS_ID_LIST ids; ULONG_PTR extra[7]; } buffer{};
        const auto& ids=buffer.ids;
        if(!QueryInformationJobObject(job.value,JobObjectBasicProcessIdList,&buffer,sizeof(buffer),nullptr)||
           ids.NumberOfAssignedProcesses!=ids.NumberOfProcessIdsInList||
           !ids.NumberOfAssignedProcesses||ids.NumberOfAssignedProcesses>8)return;
        std::array<wchar_t,MAX_PATH> system{};
        const auto length=GetSystemDirectoryW(system.data(),static_cast<UINT>(system.size()));
        if(!length||length>=system.size())return;
        const auto host=std::filesystem::path(system.data())/L"conhost.exe";
        std::vector<Handle> helpers;
        for(DWORD i=0;i<ids.NumberOfProcessIdsInList;++i){
            const auto pid=static_cast<DWORD>(i?buffer.extra[i-1]:ids.ProcessIdList[0]);
            Handle query(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid));
            std::array<wchar_t,1024> name{};
            DWORD size=static_cast<DWORD>(name.size());
            BOOL member=FALSE;
            if(!query.value||!IsProcessInJob(query.value,job.value,&member)||!member||
               !QueryFullProcessImageNameW(query.value,0,name.data(),&size))return;
            if(_wcsicmp(name.data(),host.c_str())==0)continue;
            Handle helper(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION|PROCESS_TERMINATE|SYNCHRONIZE,FALSE,pid));
            BOOL owned=FALSE;
            if(!helper.value||GetProcessId(helper.value)!=pid||!IsProcessInJob(helper.value,job.value,&owned)||!owned)return;
            FILETIME root_birth{},root_exit{},birth{},end{},kernel{},user{};
            if(!GetProcessTimes(process.value,&root_birth,&root_exit,&kernel,&user)||
               !GetProcessTimes(helper.value,&birth,&end,&kernel,&user)||
               CompareFileTime(&birth,&root_birth)<0||CompareFileTime(&birth,&root_exit)>0)return;
            std::array<wchar_t,1024> image{};
            DWORD count=static_cast<DWORD>(image.size());
            if(!QueryFullProcessImageNameW(helper.value,0,image.data(),&count))return;
            const std::filesystem::path path(image.data());
            if(_wcsicmp(path.filename().c_str(),L"mspdbsrv.exe")!=0&&
               _wcsicmp(path.filename().c_str(),L"vctip.exe")!=0)return;
            auto parent=path.parent_path().parent_path().parent_path();
            if(_wcsicmp(parent.filename().c_str(),L"bin")!=0||
               _wcsicmp(parent.parent_path().parent_path().filename().c_str(),L"MSVC")!=0||
               _wcsicmp(parent.parent_path().parent_path().parent_path().filename().c_str(),L"Tools")!=0||
               _wcsicmp(parent.parent_path().parent_path().parent_path().parent_path().filename().c_str(),L"VC")!=0)return;
            helpers.push_back(std::move(helper));
        }
        for(const auto& helper:helpers)
            if(WaitForSingleObject(helper.value,0)==WAIT_TIMEOUT)TerminateProcess(helper.value,0);
        // Normal job-empty and pipe EOF checks remain mandatory.
    }
    void terminate() {
        if(!TerminateJobObject(job.value,1))throw ProcessEffectUncertain("job_termination_error:"+std::to_string(GetLastError()));
        const auto until=Clock::now()+std::chrono::seconds(5);
        while(!empty()){if(Clock::now()>=until)throw ProcessEffectUncertain("Owned process tree termination is not established");std::this_thread::sleep_for(std::chrono::milliseconds(10));}
        // Job accounting and the process object's signaled state are separate
        // observations. Termination is asynchronous: wait for the actual root
        // handle within the same cleanup budget instead of a zero-time probe.
        const auto remaining=std::chrono::duration_cast<std::chrono::milliseconds>(until-Clock::now()).count();
        const auto waited=WaitForSingleObject(process.value,static_cast<DWORD>(std::clamp<std::int64_t>(remaining,0,5000)));
        if(waited!=WAIT_OBJECT_0)throw ProcessEffectUncertain("Owned process exit is not established (wait result "+std::to_string(waited)+")");retired=true;
    }
    ~Child(){if(!retired && process.value){if(job.value)TerminateJobObject(job.value,1);TerminateProcess(process.value,1);WaitForSingleObject(process.value,5000);}}
};
bool drain(CapturePipe& pipe,bool error,ProcessResult& result,std::size_t limit,const ForegroundProcess::OutputObserver& observer) {
    if(pipe.eof)return false;DWORD available=0;
    if(!PeekNamedPipe(pipe.reader.value,nullptr,0,nullptr,&available,nullptr)) {
        const auto error_code=GetLastError();
        if(error_code==ERROR_BROKEN_PIPE || error_code==ERROR_PIPE_NOT_CONNECTED){pipe.eof=true;return false;}
        throw ProcessEffectUncertain(std::string(error?"stderr_peek_error:":"stdout_peek_error:")+std::to_string(error_code));
    }
    if(!available)return false;
    std::array<char,8192> bytes{};DWORD read=0;
    // One reader owns this pipe. Read only bytes already reported available;
    // alternate channels each iteration so a full stderr cannot block stdout.
    if(!ReadFile(pipe.reader.value,bytes.data(),static_cast<DWORD>(std::min<std::size_t>(available,bytes.size())),&read,nullptr))throw ProcessEffectUncertain(std::string(error?"stderr_read_error:":"stdout_read_error:")+std::to_string(GetLastError()));
    if(!read)throw ProcessEffectUncertain("Available process output could not be captured");
    auto& count=error?result.stderr_count:result.stdout_count;count+=read;
    const auto retained=result.stdout_bytes.size()+result.stderr_bytes.size();const auto keep=std::min<std::size_t>(read,limit-retained);
    if(keep){auto& output=error?result.stderr_bytes:result.stdout_bytes;output.append(bytes.data(),keep);}
    if(observer){try{observer(error,std::string_view(bytes.data(),read));}catch(...){throw ProcessEffectUncertain(error?"stderr_observer_failed":"stdout_observer_failed");}}
    if(keep<read)result.truncated=true;return true;
}
}
std::string ForegroundProcess::directory_identity(const std::string& path){return DirectoryLease(wide(path)).id();}
std::string ForegroundProcess::executable_identity(const std::string& path){return ExecutableLease(wide(path)).bound;}
std::shared_ptr<const BoundProcessExecutable> ForegroundProcess::bind_executable(const std::string& path){
    struct Binding final:BoundProcessExecutable {
        std::string path_;ExecutableLease lease;
        explicit Binding(std::string path):path_(std::move(path)),lease(wide(path_)){}
        const std::string& path()const noexcept override{return path_;}
        const std::string& identity()const noexcept override{return lease.bound;}
    };
    return std::make_shared<Binding>(path);
}
ProcessResult ForegroundProcess::run(const ProcessConfiguration& config,std::stop_token cancel,OutputObserver observer,std::function<void(bool root_exited)> on_running) {
    const auto started=Clock::now();
    if(config.timeout<std::chrono::milliseconds(1) || config.timeout>std::chrono::minutes(10) || config.output_limit<8192 || config.output_limit>4*1024*1024 || config.arguments.size()>64 || config.working_directory_id.empty())throw std::invalid_argument("Process configuration exceeds limits or lacks directory identity");
    if(cancel.stop_requested())throw ProcessCancelledBeforeDispatch("Process cancelled before dispatch");
    const auto executable=wide(config.executable),directory=wide(config.working_directory);
    if(!std::filesystem::path(executable).is_absolute() || !std::filesystem::is_regular_file(std::filesystem::path(executable)))throw std::invalid_argument("Process executable must be an explicit existing absolute path");
    ExecutableLease executable_lease(executable);
    if(!config.executable_id.empty() && config.executable_id!=executable_lease.bound)throw ProcessBeforeDispatchError("Process executable identity/content changed");
    std::wstring command=quote(executable);for(const auto& arg:config.arguments){command.push_back(L' ');command+=quote(wide(arg));if(command.size()>32766)throw std::invalid_argument("Process command line exceeds limits");}
    std::unique_ptr<DirectoryLease> workspace;
    if(!config.workspace_root.empty() || !config.workspace_root_id.empty()) {
        if(config.workspace_root.empty() || config.workspace_root_id.empty())throw std::invalid_argument("Incomplete process workspace capability");
        workspace=std::make_unique<DirectoryLease>(wide(config.workspace_root));
        if(workspace->id()!=config.workspace_root_id)throw ProcessBeforeDispatchError("Process workspace identity changed");
    }
    DirectoryLease lease(directory);if(lease.id()!=config.working_directory_id)throw ProcessBeforeDispatchError("Process working directory identity changed");
    auto env=environment(config);CapturePipe output,errors;
    SECURITY_ATTRIBUTES inherited{sizeof(SECURITY_ATTRIBUTES),nullptr,TRUE};Handle input(CreateFileW(L"NUL",GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE,&inherited,OPEN_EXISTING,0,nullptr));
    if(input.value==INVALID_HANDLE_VALUE)fail("Cannot create process EOF input");
    Child child;child.job=Handle(CreateJobObjectW(nullptr,nullptr));if(!child.job.value)fail("Cannot create process ownership job");
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};limits.BasicLimitInformation.LimitFlags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if(!SetInformationJobObject(child.job.value,JobObjectExtendedLimitInformation,&limits,sizeof(limits)))fail("Cannot configure process ownership");
    HANDLE handles[]{input.value,output.writer.value,errors.writer.value};Attributes attributes(handles);
    STARTUPINFOEXW startup{};startup.StartupInfo.cb=sizeof(startup);startup.StartupInfo.dwFlags=STARTF_USESTDHANDLES|STARTF_USESHOWWINDOW;startup.StartupInfo.wShowWindow=SW_HIDE;startup.StartupInfo.hStdInput=handles[0];startup.StartupInfo.hStdOutput=handles[1];startup.StartupInfo.hStdError=handles[2];startup.lpAttributeList=attributes.list;
    if(cancel.stop_requested())throw ProcessCancelledBeforeDispatch("Process cancelled before creation");
    PROCESS_INFORMATION created{};
    if(!CreateProcessW(executable.c_str(),command.data(),nullptr,nullptr,TRUE,EXTENDED_STARTUPINFO_PRESENT|CREATE_SUSPENDED|CREATE_NO_WINDOW|CREATE_UNICODE_ENVIRONMENT,env.data(),directory.c_str(),&startup.StartupInfo,&created))fail("Cannot create suspended process");
    child.process=Handle(created.hProcess);child.thread=Handle(created.hThread);
    if(!AssignProcessToJobObject(child.job.value,child.process.value))fail("Cannot assign process ownership");
    // Reopen the path while all ancestor handles deny rename/delete sharing.
    if(DirectoryLease(directory).id()!=config.working_directory_id)throw ProcessBeforeDispatchError("Process directory changed during suspended launch");
    output.writer.reset();errors.writer.reset();input.reset();
    if(cancel.stop_requested())throw ProcessCancelledBeforeDispatch("Process cancelled while suspended");
    if(Clock::now()>=started+config.timeout)throw ProcessBeforeDispatchError("Process deadline expired before dispatch");
    ProcessResult result{created.dwProcessId,0,ProcessTermination::exited,{},{},0,0,false,0};
    const bool cmake=_wcsicmp(std::filesystem::path(executable).filename().c_str(),L"cmake.exe")==0;
    auto check_helper=Clock::now()+std::chrono::seconds(1);
    auto next_status=Clock::now()+std::chrono::seconds(10);
    auto next_probe=Clock::now()+std::chrono::seconds(1);
    bool reported_exit=false;
    // This is the first point at which user code can execute.
    if(ResumeThread(child.thread.value)==static_cast<DWORD>(-1))fail("Cannot resume owned process");child.dispatched=true;child.thread.reset();
    try {
        for(;;) {
            const bool a=drain(output,false,result,config.output_limit,observer),b=drain(errors,true,result,config.output_limit,observer);
            const auto now=Clock::now();
            if(cancel.stop_requested() || now>=started+config.timeout) {
                result.termination=cancel.stop_requested()?ProcessTermination::cancelled:ProcessTermination::timed_out;child.terminate();break;
            }
            if(cmake&&now>=check_helper){
                child.retire_idle_msvc_helper();
                check_helper=now+std::chrono::seconds(1);
            }
            const bool finished=child.empty();
            if(finished && output.eof && errors.eof){child.retired=true;break;}
            if(a||b)next_status=now+std::chrono::seconds(10);
            if(!finished && on_running && (now>=next_status||(!reported_exit&&now>=next_probe))){
                const auto state=WaitForSingleObject(child.process.value,0);
                if(state==WAIT_FAILED)throw ProcessEffectUncertain("Process status unavailable");
                const bool exited=state==WAIT_OBJECT_0;
                if((exited&&!reported_exit)||now>=next_status){
                    on_running(exited);
                    reported_exit=exited;
                    next_status=Clock::now()+std::chrono::seconds(10);
                }
                next_probe=now+std::chrono::seconds(1);
            }
            if(!a && !b)std::this_thread::sleep_for(std::chrono::milliseconds(10));
        }
        // A terminated tree may still have buffered pipe bytes. Drain under a
        // separate bounded cleanup deadline; never discard an unknown I/O fault.
        const auto cleanup=Clock::now()+std::chrono::seconds(5);
        while(!output.eof || !errors.eof){const bool a=drain(output,false,result,config.output_limit,observer),b=drain(errors,true,result,config.output_limit,observer);if(Clock::now()>=cleanup)throw ProcessEffectUncertain("Owned process output drain is not established");if(!a && !b)std::this_thread::sleep_for(std::chrono::milliseconds(10));}
        DWORD exit=0;if(WaitForSingleObject(child.process.value,5000)!=WAIT_OBJECT_0 || !GetExitCodeProcess(child.process.value,&exit))throw ProcessEffectUncertain("Actual process exit code is unavailable");result.exit_code=exit;
        result.elapsed_ms=std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now()-started).count();return result;
    }catch(const ProcessEffectUncertain&){throw;}
    catch(...){throw ProcessEffectUncertain("Process failed after dispatch; side effects are uncertain");}
}
}

#include "agentflow/process_executor.hpp"
#include "agentflow/mcp_wire.hpp"
#include "process_profile_command_slot.hpp"
#include "nlohmann/json.hpp"
#define NOMINMAX
#include <windows.h>
#include <algorithm>
#include <array>
#include <filesystem>
#include <map>
#include <memory>
#include <mutex>
#include <set>
#include <cctype>
#include <string_view>

namespace agentflow {
namespace {
using Json=nlohmann::json;
bool text(const std::string& value,std::size_t limit=4096) {
    return value.size()<=limit && value.find('\0')==std::string::npos && (value.empty() || MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),nullptr,0)>0);
}
std::string utf8(const std::filesystem::path& path){const auto value=path.u8string();return {reinterpret_cast<const char*>(value.data()),value.size()};}
std::string file_uri(const std::filesystem::path& path){
    auto generic=path.generic_u8string();const std::string value(reinterpret_cast<const char*>(generic.data()),generic.size());
    std::string result=value.starts_with("//")?"file:":"file:///";constexpr char digits[]="0123456789ABCDEF";
    for(unsigned char c:value){if((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='/'||c==':'||c=='-'||c=='_'||c=='.'||c=='~')result.push_back(static_cast<char>(c));else{result.push_back('%');result.push_back(digits[c>>4]);result.push_back(digits[c&15]);}}
    return result;
}
bool cpython_leaf(std::string token) {
    while(!token.empty() && (token.front()=='\'' || token.front()=='"' || token.front()=='`'))token.erase(token.begin());
    while(!token.empty() && (token.back()=='\'' || token.back()=='"' || token.back()=='`' || token.back()==',' || token.back()=='.'))token.pop_back();
    const auto separator=token.find_last_of("/\\");if(separator!=std::string::npos)token.erase(0,separator+1);
    std::transform(token.begin(),token.end(),token.begin(),[](unsigned char c){return static_cast<char>(std::tolower(c));});
    const auto extension=token.find('.');if(extension!=std::string::npos)token.resize(extension);
    if(token=="py" || token=="python" || token=="pythonw")return true;
    if(!token.starts_with("python") && !token.starts_with("pythonw"))return false;
    const auto prefix=token.starts_with("pythonw")?7u:6u;
    if(token.size()==prefix)return true;
    if(token[prefix]<'0'||token[prefix]>'9')return false;
    for(std::size_t i=prefix+1;i<token.size();++i)if((token[i]<'0'||token[i]>'9')&&token[i]!='.')return false;
    return true;
}
bool shell_executable(const std::string& executable) {
    auto name=std::filesystem::u8path(executable).filename().u8string();
    std::string leaf(reinterpret_cast<const char*>(name.data()),name.size());
    std::transform(leaf.begin(),leaf.end(),leaf.begin(),[](unsigned char c){return static_cast<char>(std::tolower(c));});
    return leaf=="powershell.exe" || leaf=="pwsh.exe" || leaf=="cmd.exe" || leaf=="bash.exe" || leaf=="sh.exe";
}
bool equals_ascii_option(std::string_view value,std::string_view lowercase){
    return std::equal(value.begin(),value.end(),lowercase.begin(),lowercase.end(),
        [](unsigned char byte,char lower){return std::tolower(byte)==lower;});
}
bool powershell_command_profile(std::string_view executable_name,const std::vector<std::string>& prefix) {
    if(!equals_ascii_option(executable_name,"powershell.exe")&&!equals_ascii_option(executable_name,"pwsh.exe"))return false;
    if(prefix.empty()||!equals_ascii_option(prefix.back(),"-command"))return false;
    // Infer a script slot only after known operand-free startup switches.
    constexpr std::array<std::string_view,3> switches{"-nologo","-noprofile","-noninteractive"};
    std::set<std::string_view> seen;
    return std::all_of(prefix.begin(),prefix.end()-1,[&](const auto& value){
        const auto match=std::find_if(switches.begin(),switches.end(),[&](auto flag){return equals_ascii_option(value,flag);});
        return match!=switches.end()&&seen.insert(*match).second;
    });
}
bool invokes_cpython(const std::string& executable,const std::vector<std::string>& arguments) {
    if(cpython_leaf(std::filesystem::u8path(executable).filename().string()))return true;
    if(!shell_executable(executable))return false;
    for(const auto& argument:arguments) {
        std::string token;
        auto inspect=[&]{if(!token.empty() && cpython_leaf(token))return true;token.clear();return false;};
        for(unsigned char c:argument) {
            if(std::isspace(c)||c=='\''||c=='"'||c=='`'||c==';'||c=='&'||c=='|'||c=='('||c==')'||c=='='||c==',') {
                if(inspect())return true;
            } else token.push_back(static_cast<char>(c));
        }
        if(inspect())return true;
    }
    return false;
}
void require_workspace_pip_install(const std::vector<std::string>& arguments){
    std::size_t start=0;while(start<arguments.size()&&arguments[start]=="-B")++start;
    if(arguments.size()<start+3||arguments[start]!="-m"||arguments[start+1]!="pip"||arguments[start+2]!="install")return;
    std::optional<std::string> target;
    for(std::size_t index=start+3;index<arguments.size();++index){
        const auto& argument=arguments[index];
        if(argument=="--prefix"||argument.starts_with("--prefix=")||argument=="--root"||argument.starts_with("--root=")||argument=="--user")
            throw ToolAccessDenied("Workspace pip installs must use a relative --target, never a shared prefix or user environment");
        if(argument=="--target"||argument.starts_with("--target=")){
            if(target)throw ToolAccessDenied("Workspace pip install has duplicate targets");
            if(argument=="--target"){if(++index==arguments.size())throw ToolAccessDenied("Workspace pip install target is missing");target=arguments[index];}
            else target=argument.substr(9);
        }
    }
    if(!target||target->empty()||target->front()=='-')throw ToolAccessDenied("Workspace pip installs require --target .xlang3-site; bundled xlang3 native wheels are resolved automatically");
    const auto path=std::filesystem::u8path(*target);
    if(path.is_absolute()||path.has_root_name()||path.has_root_directory())throw ToolAccessDenied("Workspace pip install target must be relative");
    for(const auto& part:path)if(part==L"..")throw ToolAccessDenied("Workspace pip install target cannot traverse outside its working directory");
}
std::optional<WorkspaceMembershipSnapshot> process_membership_for_run(PersistenceService& store,const std::string& run_id){
    std::set<std::string> visited;auto owner=run_id;
    for(std::size_t depth=0;depth<32;++depth){
        if(!visited.insert(owner).second)throw ToolAccessDenied("Process run ancestry contains a cycle");
        std::optional<WorkspaceMembershipSnapshot> snapshot;
        for(const auto& event:store.events(owner).get())if(event.kind=="agent.workspace_membership"){
            if(snapshot)throw ToolAccessDenied("Run contains duplicate workspace membership snapshots");
            Json value;try{value=Json::parse(event.json);}catch(const Json::exception&){throw ToolAccessDenied("Saved process workspace membership is invalid");}
            if(!value.is_object()||!value.contains("workspace_id")||!value["workspace_id"].is_string()||
               !value.contains("revision")||!value["revision"].is_number_integer()||
               !value.contains("primary_folder_id")||!value["primary_folder_id"].is_string()||
               !value.contains("folders")||!value["folders"].is_array()||value["folders"].empty()||value["folders"].size()>256)
                throw ToolAccessDenied("Saved process workspace membership is invalid");
            WorkspaceMembershipSnapshot parsed;parsed.workspace_id=value["workspace_id"].get<std::string>();parsed.revision=value["revision"].get<std::int64_t>();
            for(const auto& folder:value["folders"]){
                if(!folder.is_object()||folder.size()!=2||!folder.contains("folder_id")||!folder["folder_id"].is_string()||!folder.contains("root")||!folder["root"].is_string())
                    throw ToolAccessDenied("Saved process folder binding is invalid");
                parsed.folders.push_back({folder["folder_id"].get<std::string>(),folder["root"].get<std::string>()});
            }
            if(parsed.revision<1||parsed.workspace_id.empty()||parsed.folders.front().folder_id!=value["primary_folder_id"].get<std::string>())
                throw ToolAccessDenied("Saved process workspace membership is inconsistent");
            snapshot=std::move(parsed);
        }
        if(snapshot)return snapshot;
        const auto run=store.run(owner).get();if(run.parent_id.empty())return std::nullopt;owner=run.parent_id;
    }
    throw ToolAccessDenied("Process run ancestry exceeds workspace membership lookup limit");
}
std::string hex_bytes(std::string_view bytes) {
    constexpr char digits[]="0123456789abcdef";std::string encoded;encoded.reserve(bytes.size()*2);
    for(unsigned char b:bytes){encoded.push_back(digits[b>>4]);encoded.push_back(digits[b&15]);}
    return encoded;
}
Json captured(const std::string& bytes,std::uint64_t count) {
    if(bytes.empty() || MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,bytes.data(),static_cast<int>(bytes.size()),nullptr,0)>0)
        return {{"encoding","utf-8"},{"data",bytes},{"byte_count",count},{"retained_bytes",bytes.size()}};
    return {{"encoding","hex"},{"data",hex_bytes(bytes)},{"byte_count",count},{"retained_bytes",bytes.size()}};
}
// Journal retained raw bytes before clients see them. Hex preserves fragments
// across UTF-8 boundaries. Full 4 KiB chunks plus at most 64 early partial
// flushes and two final fragments bound one 64 KiB capture to 82 events.
class OutputJournal {
public:
    OutputJournal(PersistenceService& store,const std::string& run,const std::string& operation,const std::string& profile)
        :store_(store),run_(run),operation_(operation),profile_(profile) {}
    void append(bool error,std::string_view bytes) {
        constexpr std::size_t event_limit=65536;const auto pending_total=pending_[0].size()+pending_[1].size();const auto saved=static_cast<std::size_t>(offsets_[0]+offsets_[1])+pending_total;if(saved>=event_limit)return;
        const auto keep=std::min(bytes.size(),event_limit-saved);if(!keep)return;const auto channel=error?1:0;auto& pending=pending_[channel];pending.append(bytes.data(),keep);
        while(pending.size()>=4096)flush(channel,4096);
        const auto now=std::chrono::steady_clock::now();
        if(!pending.empty() && early_<64 && (early_==0 || now-last_>=std::chrono::milliseconds(100))) {
            flush(channel,pending.size());++early_;last_=now;
        }
    }
    void finish(){for(int channel=0;channel<2;++channel)if(!pending_[channel].empty())flush(channel,pending_[channel].size());}
private:
    void flush(int channel,std::size_t size) {
        const auto json=Json{{"operation_id",operation_},{"profile_id",profile_},{"channel",channel?"stderr":"stdout"},{"encoding","hex"},
            {"offset",offsets_[channel]},{"retained_bytes",size},{"data",hex_bytes(std::string_view(pending_[channel]).substr(0,size))}}.dump();
        store_.append_event(run_,"process.output",json).get();
        offsets_[channel]+=size;pending_[channel].erase(0,size);
    }
    PersistenceService& store_;const std::string& run_;const std::string& operation_;const std::string& profile_;
    std::string pending_[2];std::uint64_t offsets_[2]{};std::size_t early_=0;
    std::chrono::steady_clock::time_point last_{};
};
class OutputArtifactWriter {
public:
    OutputArtifactWriter(PersistenceService& store,const std::string& run,const std::string& operation)
        :store_(store),run_(run),operation_(operation),state_(store.begin_process_output(operation,run).get()){}
    ~OutputArtifactWriter(){if(!finished_)try{state_=store_.finish_process_output(operation_,run_,false).get();}catch(...) {}}
    void append(bool error,std::string_view bytes){if(bytes.empty())return;store_.append_process_output(operation_,run_,error,std::string(bytes)).get();state_.stdout_bytes+=(error?0:bytes.size());state_.stderr_bytes+=(error?bytes.size():0);}
    ProcessOutputArtifact finish(bool complete){if(!finished_){state_=store_.finish_process_output(operation_,run_,complete).get();finished_=true;}return state_;}
private:
    PersistenceService& store_;const std::string& run_;const std::string& operation_;ProcessOutputArtifact state_;bool finished_=false;
};
}
bool detail::repeats_powershell_command_option(const ProcessProfile& profile,std::string_view first_argument){
    if(!equals_ascii_option(first_argument,"-command")&&!equals_ascii_option(first_argument,"-c"))return false;
    const auto executable_name=utf8(std::filesystem::u8path(profile.executable).filename());
    return powershell_command_profile(executable_name,profile.prefix_arguments);
}
void validate_process_module_paths(const std::vector<std::string>& paths,bool require_directories){
    if(paths.size()>16)throw std::invalid_argument("PowerShell module path count exceeds limits");
    std::vector<std::wstring> seen;std::size_t bytes=0;
    for(const auto& value:paths){
        if(value.empty()||!text(value,4096)||(bytes+=value.size()+1)>8192||value.find(';')!=std::string::npos||std::any_of(value.begin(),value.end(),[](unsigned char c){return c<32;}))throw std::invalid_argument("Invalid trusted PowerShell module path");
        auto path=std::filesystem::u8path(value);if(!path.is_absolute())throw std::invalid_argument("PowerShell module paths must be absolute");
        const auto normalized=path.lexically_normal().make_preferred().native();
        for(const auto& previous:seen)if(CompareStringOrdinal(previous.data(),static_cast<int>(previous.size()),normalized.data(),static_cast<int>(normalized.size()),TRUE)==CSTR_EQUAL)throw std::invalid_argument("Duplicate PowerShell module path");
        seen.push_back(normalized);std::error_code error;if(require_directories&&!std::filesystem::is_directory(path,error))throw std::invalid_argument("PowerShell module directory is unavailable");
    }
}
ProcessExecutor::ProcessExecutor(PersistenceService& store,WorkspaceTools& workspace,std::string root,std::vector<ProcessProfile> profiles)
    :store_(store),workspace_(workspace),root_(std::move(root)),profiles_(std::move(profiles)) {
    if(profiles_.empty() || profiles_.size()>16 || !text(root_,32768) || !std::filesystem::u8path(root_).is_absolute())throw std::invalid_argument("Invalid process configuration");
    if(ForegroundProcess::directory_identity(root_)!=workspace_.identity())throw ToolAccessDenied("Process root is not the registered workspace");
    // Setup accepts equivalent paths only after verifying directory identity.
    // Keep the native handle's canonical spelling for subsequent binding and
    // launch checks; TEMP/profile paths may contain DOS aliases or dot segments.
    root_=workspace_.root_path();
    std::set<std::string> ids;
    for(auto& profile:profiles_) {
        if(profile.id.empty() || profile.id.size()>64 || !ids.insert(profile.id).second || profile.id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")!=std::string::npos || profile.revision<=0 || !text(profile.executable,32768) || !std::filesystem::u8path(profile.executable).is_absolute() || !std::filesystem::is_regular_file(std::filesystem::u8path(profile.executable)) || profile.prefix_arguments.size()>32 || profile.max_timeout<std::chrono::milliseconds(1) || profile.max_timeout>std::chrono::minutes(10))throw std::invalid_argument("Invalid trusted process profile");
        for(const auto& arg:profile.prefix_arguments)if(!text(arg))throw std::invalid_argument("Invalid trusted process prefix argument");
        validate_process_module_paths(profile.powershell_module_paths,true);
        if(profile.id=="xlang3"&&profile.xlang3_library.empty()){
            const auto adjacent=std::filesystem::u8path(profile.executable).parent_path()/L"stdlib";
            if(std::filesystem::is_directory(adjacent))profile.xlang3_library=utf8(adjacent);
        }
        if(!profile.xlang3_library.empty()&&(profile.id!="xlang3"||!text(profile.xlang3_library,32768)||
            !std::filesystem::u8path(profile.xlang3_library).is_absolute()||!std::filesystem::is_directory(std::filesystem::u8path(profile.xlang3_library))))
            throw std::invalid_argument("Invalid backend xlang3 pure-library binding");
        const auto actual=ForegroundProcess::executable_identity(profile.executable);
        if(profile.executable_id.empty())profile.executable_id=actual;
        else if(profile.executable_id!=actual)throw ProcessBeforeDispatchError("Registered process executable changed; administrator must reimport its profile");
    }
}
static void append_process_profile_limits(std::string& description,const std::vector<ProcessProfile>& profiles){
    description+=" Registered profile limits (session and agent permission policy still applies):";
    for(const auto& profile:profiles){
        const auto executable_name=utf8(std::filesystem::u8path(profile.executable).filename());
        description+=" "+profile.id+": max_timeout_ms="+std::to_string(profile.max_timeout.count())+", approval="+(profile.auto_approve?"preauthorized":"required")+", executable_name="+executable_name;
        if(powershell_command_profile(executable_name,profile.prefix_arguments))
            description+=", pass one complete PowerShell script as arguments[0] (the backend supplies -Command, omit both -Command and -c)";
        description+=";";
    }
    if(std::any_of(profiles.begin(),profiles.end(),[](const auto& profile){return profile.id=="cmd";}))description+=" For the cmd profile, pass one complete Windows command as arguments[0]; approval follows the registered profile and current permissions.";
}
static bool registered_cmake_profile(const ProcessProfile& profile){
    return profile.id=="cmake"&&profile.prefix_arguments.empty()&&
        equals_ascii_option(utf8(std::filesystem::u8path(profile.executable).filename()),"cmake.exe");
}
static void append_cmake_profile_guidance(std::string& description,const std::vector<ProcessProfile>& profiles,bool compact){
    for(const auto& profile:profiles){
        if(!profile.prefix_arguments.empty())continue;
        if(registered_cmake_profile(profile)){
            description+=compact?
                " For CMake projects, use cmake -S <source> -B <build> then cmake --build <build> --config <configuration>.":
                " Use the cmake profile for CMake projects. In the source directory, configure with ['-S','.','-B','<build-dir>'] plus the project's required flags. Build that directory with ['--build','<build-dir>','--config','<configuration>']. Follow the project's test recipe.";
        }else if(profile.id=="ctest"&&
            equals_ascii_option(utf8(std::filesystem::u8path(profile.executable).filename()),"ctest.exe")){
            description+=compact?
                " Use ctest for CTest suites: --test-dir <build> -C <configuration> --output-on-failure.":
                " Use the ctest profile for suites registered with CTest. Pass ['--test-dir','<build-dir>','-C','<configuration>','--output-on-failure']. Report the observed build and test results.";
            description+=" Build and run the registered suite early. Verify counts from CTest output instead of searching source for a number. Use -N for inventory only, never as a pass. Test the built artifacts, not an unrelated interpreter.";
        }
    }
}
ModelToolDefinition ProcessExecutor::definition() const {
    Json ids=Json::array();std::int64_t maximum_timeout=1;for(const auto& p:profiles_){ids.push_back(p.id);maximum_timeout=std::max(maximum_timeout,p.max_timeout.count());}
    Json properties=Json::object();
    properties["profile"]={{"type","string"},{"enum",ids}};
    properties["arguments"]={{"type","array"},{"items",{{"type","string"},{"maxLength",4096}}},{"maxItems",32},{"description","Arguments appended after the registered executable and its fixed prefix, which the backend prepends automatically. Do not repeat the profile's executable or program name in this array. For a script interpreter, begin with the script path or interpreter option. A shell profile takes one complete command script as described by that profile."}};
    properties["workdir"]={{"type","string"},{"maxLength",4096},{"description","Relative directory inside the selected workspace folder. The default is the folder root. Command paths are relative to workdir."}};
    properties["folder_id"]={{"type","string"},{"description","Optional registered workspace folder ID; omit it to use the primary folder."}};
    properties["timeout_ms"]={{"type","integer"},{"minimum",1},{"maximum",maximum_timeout},{"description","Must not exceed the selected profile's registered max_timeout_ms. Omit to use that profile's maximum."}};
    properties["background"]={{"type","boolean"}};
    properties["persistent"]={{"type","boolean"},{"description","Keep a bounded service running after this agent response; requires background=true and can be stopped with stop_process."}};
    const auto schema=Json{{"type","object"},{"properties",properties},{"required",Json::array({"profile","arguments"})},{"additionalProperties",false}}.dump();
    std::string description="Run a command through a registered backend profile with literal arguments and a relative workspace directory. The trusted backend profile determines whether each operation requires approval. Before reviewing changes, use the bounded workspace tools to inspect the relevant files and confirm the target directory is a Git repository before running Git diff commands. Do not chain Git status and diff commands: if the directory is not a repository, skip Git review and inspect the relevant files with workspace tools. Use background=true for bounded jobs that need asynchronous monitoring; then call wait_process with the returned job_id and inspect its terminal result before a final response. For a local development server or watcher that must remain after the response, set both background=true and persistent=true, choose a timeout of at least 30 seconds and within the trusted profile's limit, then call wait_process briefly to inspect startup output. Stop it later with stop_process using its job_id. Persistent jobs are bounded by the trusted profile timeout, stop when the backend shuts down, and do not resume after restart. A short timeout terminates the process tree and can quarantine uncertain effects. Never detach child processes with shell-level Start-Process, start, or output redirection. Nonpersistent background jobs retain the workspace/profile resource lock until completion; persistent services retain exact authorization and timeout but use a per-service resource claim so normal workspace commands can continue. A configured shell profile may interpret its arguments as shell text.";
    append_process_profile_limits(description,profiles_);
    append_cmake_profile_guidance(description,profiles_,false);
    if(std::any_of(profiles_.begin(),profiles_.end(),[](const auto& profile){return profile.id=="xlang3";})){
        description+=" Use the xlang3 profile for Python-compatible workspace scripts, tests and package commands. xMind supplies -B and the interpreter. Start arguments with the script path or interpreter option.";
        description+=" For an original unittest suite, set workdir to the directory containing those tests and pass ['-m','unittest','discover','-s','.','-p','*_test.py','-v']. Choose a pattern matching the original filenames. Use a directory for -s and a filename pattern for -p. Omit the workdir prefix from command paths when that directory is already selected. Report the observed exit status and test counts. Use pytest only when the project or user calls for it and it is available.";
        description+=" Pass module commands directly, for example ['-m','pip','install','--only-binary=:all:','--target','.xlang3-site','-r','requirements.txt'] or ['-c','print(1 + 1)']. Workspace pip installs require a relative --target. Never use --prefix or --user because they can modify shared packages. Bundled wheels provide the xlang3 native bindings through PIP_FIND_LINKS. Do not bypass dependency resolution with --no-deps or compile or load CPython extensions. Report an unavailable native dependency. The executable is pinned to the runtime paired with this backend. xMind adds the paired runtime modules and .xlang3-site in the selected working directory to PYTHONPATH when present.";
    }
    description+=" The native executor rejects direct CPython executable profiles and common python/python3.x/pythonw/py launcher names in registered shell commands before dispatch; use the xlang3 profile for Python-compatible work.";
    return {"run_process",std::move(description),
        schema};
}
// The model needs each ID/filename binding, but profiles often share their
// timeout and approval policy. Keep those shared values once on the wire.
static void append_compact_profile_limits(std::string& description,const std::vector<ProcessProfile>& profiles){
    std::map<std::pair<std::int64_t,bool>,Json> groups;
    std::vector<std::string> powershell_profiles;
    for(const auto& profile:profiles){
        const auto filename=utf8(std::filesystem::u8path(profile.executable).filename());
        groups[{profile.max_timeout.count(),profile.auto_approve}][profile.id]=filename;
        if(powershell_command_profile(filename,profile.prefix_arguments))
            powershell_profiles.push_back(profile.id);
    }
    description+=" Profile IDs map to executables below. Session and agent permissions apply.";
    for(const auto& [policy,executables]:groups){
        const auto& [max_ms,auto_approve]=policy;
        description+="\nMax "+std::to_string(max_ms)+" ms, "+
            (auto_approve?"preauthorized ":"approval required ")+executables.dump();
    }
    if(!powershell_profiles.empty())
        description+="\nFor "+Json(powershell_profiles).dump()+", pass one PowerShell script as arguments[0]. The backend supplies -Command. Omit both -Command and -c.";
    if(std::any_of(profiles.begin(),profiles.end(),[](const auto& profile){return profile.id=="cmd";}))
        description+="\nFor cmd, pass one Windows command as arguments[0].";
    description+='\n';
}
ModelToolDefinition ProcessExecutor::compact_coding_definition() const {
    auto tool=definition();
    auto schema=Json::parse(tool.input_schema_json);
    for(auto& [name,property]:schema.at("properties").items())
        if(name!="folder_id")property.erase("description");
    tool.input_schema_json=schema.dump();
    tool.description="Run in foreground. Omit background and persistent. Supply arguments after the fixed prefix. Paths are relative to workdir (default folder root). Never include the executable, detach, or launch CPython.";
    append_compact_profile_limits(tool.description,profiles_);
    append_cmake_profile_guidance(tool.description,profiles_,true);
    if(std::any_of(profiles_.begin(),profiles_.end(),[](const auto& profile){return profile.id=="xlang3";}))
        tool.description+=" Use xlang3 for Python-compatible commands; xMind adds -B. For unittest, use the tests' directory as workdir and pass ['-m','unittest','discover','-s','.','-p','*_test.py','-v'], adjusting the filename pattern as needed. Use pytest only when the project calls for it and it is available.";
    return tool;
}
ModelToolDefinition ProcessExecutor::wait_definition() const {
    const auto schema=Json{{"type","object"},{"properties",{{"job_id",{{"type","string"},{"minLength",1},{"maxLength",128}}},{"timeout_ms",{{"type","integer"},{"minimum",1},{"maximum",600000}}}}},{"required",Json::array({"job_id"})},{"additionalProperties",false}}.dump();
    return {"wait_process","Wait for a background run_process job owned by this run and return its actual exit status and retained output. Use the job_id returned by run_process; if it is still running, call again. Never report completion before this tool returns a terminal state.",schema};
}
ModelToolDefinition ProcessExecutor::stop_definition() const {
    const auto schema=Json{{"type","object"},{"properties",{{"job_id",{{"type","string"},{"minLength",1},{"maxLength",128}}}}},{"required",Json::array({"job_id"})},{"additionalProperties",false}}.dump();
    return {"stop_process","Stop a persistent run_process service from this session and workspace. The native backend waits for its process tree to exit and returns the recorded stop outcome; it does not undo effects the service already made.",schema};
}
ProcessExecutor::~ProcessExecutor(){
    std::lock_guard lock(workers_mutex_);for(auto& worker:workers_)worker.thread.request_stop();workers_.clear();
}
void ProcessExecutor::reap_workers(){
    std::lock_guard lock(workers_mutex_);
    for(auto it=workers_.begin();it!=workers_.end();){if(it->done->load(std::memory_order_acquire)){if(it->thread.joinable())it->thread.join();it=workers_.erase(it);}else ++it;}
}
std::string ProcessExecutor::execute_claimed(const std::string& id,const std::string& run,const std::string& profile,
        ProcessConfiguration launch,std::stop_token cancel,bool persistent,std::shared_ptr<std::atomic_bool> intentional_stop,
        std::function<void(const std::string&,std::stop_token)> before_effect) {
    auto finish=[&](OperationState state,const std::string& result){try{store_.finish_operation(id,state,result).get();}catch(...){throw ProcessOutcomeUnrecorded("Process outcome could not be recorded; claimed-effect recovery is required");}};
    if(before_effect){try{before_effect(id,cancel);}catch(...){finish(OperationState::failed,R"({"reason":"backend_authority_unavailable_before_process_dispatch"})");throw ProcessBeforeDispatchError("Backend process authority rejected dispatch before launch");}}
    try {
        OutputJournal output(store_,run,id,profile);OutputArtifactWriter artifact(store_,run,id);
        ProcessResult result;
        try {result=ForegroundProcess::run(launch,cancel,[&](bool error,std::string_view bytes){artifact.append(error,bytes);output.append(error,bytes);},[&](bool root_exited){
            if(persistent||intentional_stop)return; // Background jobs have their own status API.
            // Job accounting verified a live process. This is not tool output.
            const auto at=std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::system_clock::now().time_since_epoch()).count();
            store_.append_event(run,"process.status",Json{{"operation_id",id},{"state",root_exited?"waiting_for_children":"running"},{"at_ms",at}}.dump()).get();
        });}
        catch(const ProcessBeforeDispatchError&){(void)artifact.finish(true);finish(OperationState::failed,R"({"reason":"process_not_dispatched"})");throw;}
        catch(const std::invalid_argument&){(void)artifact.finish(true);finish(OperationState::failed,R"({"reason":"invalid_process_before_dispatch"})");throw;}
        catch(const ProcessEffectUncertain&){(void)artifact.finish(false);finish(OperationState::uncertain,R"({"reason":"process_effect_uncertain"})");throw;}
        catch(...){(void)artifact.finish(false);finish(OperationState::uncertain,R"({"reason":"unexpected_process_failure"})");throw ProcessEffectUncertain("Process dispatch outcome is not established");}
        output.finish();const auto captured_output=artifact.finish(true);
        const auto termination=result.termination==ProcessTermination::exited?"exited":result.termination==ProcessTermination::cancelled?"cancelled":"timed_out";
        auto encoded=Json{{"operation_id",id},{"job_id",id},{"profile_id",profile},{"pid",result.pid},{"exit_code",result.exit_code},{"termination",termination},{"elapsed_ms",result.elapsed_ms},{"stdout",captured(result.stdout_bytes,result.stdout_count)},{"stderr",captured(result.stderr_bytes,result.stderr_count)},{"truncated",result.truncated},{"output_artifact",{{"operation_id",id},{"stdout_bytes",captured_output.stdout_bytes},{"stderr_bytes",captured_output.stderr_bytes},{"state",captured_output.state}}},{"process_tree_retired",true},{"independently_verified",false}}.dump();
        const bool expected_service_stop=persistent&&intentional_stop&&intentional_stop->load(std::memory_order_acquire)&&result.termination==ProcessTermination::cancelled;
        if(result.termination!=ProcessTermination::exited&&!expected_service_stop){finish(OperationState::uncertain,encoded);throw ProcessEffectUncertain("Interrupted process tree was retired; possible effects remain quarantined");}
        if(expected_service_stop){auto stopped=Json::parse(encoded);stopped["service_stopped"]=true;encoded=stopped.dump();}
        finish(OperationState::succeeded,encoded);return encoded;
    }catch(const ProcessOutcomeUnrecorded&){throw;}
    catch(const ProcessEffectUncertain&){throw;}
    catch(const ProcessBeforeDispatchError&){throw;}
    catch(const std::invalid_argument&){throw;}
    catch(...){throw ProcessOutcomeUnrecorded("Claimed process outcome could not be encoded or preserved; recovery is required");}
}
std::string ProcessExecutor::invoke(const std::string& id,const std::string& run,const std::string& source,std::int64_t expiry,std::stop_token cancel,InstructionPrecondition guidance,bool allow_background,std::stop_token background_cancel) {
    return invoke_scoped(id,run,source,expiry,workspace_,root_,workspace_.identity(),workspace_.identity(),1,true,cancel,std::move(guidance),allow_background,background_cancel);
}
std::string ProcessExecutor::invoke(const AgentProcessInvocation& request,std::stop_token cancel,InstructionPrecondition guidance){
    const auto now=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
    if(request.protocol_version!=1||request.operation_id.empty()||!text(request.operation_id,256)||request.run_id.empty()||!text(request.run_id,256)||
       request.workspace_id.empty()||!text(request.workspace_id,256)||request.folder_id.empty()||!text(request.folder_id,256)||
       request.workspace_revision<1||request.arguments_json.size()>65536||!text(request.arguments_json,65536)||request.expires_unix_ms<=now)
        throw std::invalid_argument("Invalid run-scoped process invocation");
    if(auto membership=process_membership_for_run(store_,request.run_id)){
        if(request.workspace_id!=membership->workspace_id||request.workspace_revision!=membership->revision)
            throw ToolAccessDenied("Process invocation does not match the run's admitted workspace revision");
        WorkspaceToolSet tools(membership->workspace_id,membership->revision,std::move(membership->folders));
        const auto selected_index=tools.folder_index(request.folder_id);const auto& binding=tools.folders()[selected_index];auto& selected=tools.folder_tools(selected_index);
        if(selected.identity()!=binding.folder_id||selected.root_path()!=binding.root)
            throw ToolAccessDenied("Process folder identity differs from the durable workspace membership");
        return invoke_scoped(request.operation_id,request.run_id,request.arguments_json,request.expires_unix_ms,selected,
            binding.root,tools.workspace_id(),binding.folder_id,tools.revision(),selected_index==0,cancel,std::move(guidance),request.allow_background,request.background_cancel);
    }
    if(request.workspace_id!=workspace_.identity()||request.workspace_revision!=1||request.folder_id!=workspace_.identity())
        throw ToolAccessDenied("Process invocation does not match the admitted primary workspace");
    return invoke_scoped(request.operation_id,request.run_id,request.arguments_json,request.expires_unix_ms,workspace_,root_,
        request.workspace_id,request.folder_id,request.workspace_revision,true,cancel,std::move(guidance),request.allow_background,request.background_cancel);
}
std::string ProcessExecutor::invoke_scoped(const std::string& id,const std::string& run,const std::string& source,std::int64_t expiry,WorkspaceTools& workspace,const std::string& root,std::string workspace_id,std::string folder_id,std::int64_t workspace_revision,bool primary_folder,std::stop_token cancel,InstructionPrecondition guidance,bool allow_background,std::stop_token background_cancel) {
    if(source.size()>65536)throw std::invalid_argument("Process arguments exceed limits");
    if(workspace_id.empty()||folder_id.empty()||workspace_revision<1||workspace.identity()!=folder_id||workspace.root_path()!=root)throw ToolAccessDenied("Process folder binding is invalid");
    Json args;try{args=Json::parse(mcp_compact_object(source));}catch(const McpProtocolError&){throw std::invalid_argument("Invalid process argument JSON");}
    if(!args.is_object())throw std::invalid_argument("Invalid process argument object");
    for(auto it=args.begin();it!=args.end();++it)if(it.key()!="profile" && it.key()!="arguments" && it.key()!="workdir" && it.key()!="folder_id" && it.key()!="timeout_ms" && it.key()!="background" && it.key()!="persistent")throw std::invalid_argument("Unknown process argument");
    if(args.contains("folder_id")&&(!args["folder_id"].is_string()||args["folder_id"].get<std::string>()!=folder_id))throw ToolAccessDenied("Process folder does not match its admitted workspace folder");
    if(!args.contains("folder_id")&&!primary_folder)throw ToolAccessDenied("An attached process folder must be selected explicitly");
    if(!args.contains("profile") || !args["profile"].is_string() || !args.contains("arguments") || !args["arguments"].is_array() || args["arguments"].size()>32)throw std::invalid_argument("Invalid process profile/arguments");
    const auto selected=args["profile"].get<std::string>();const auto found=std::find_if(profiles_.begin(),profiles_.end(),[&](const auto& p){return p.id==selected;});
    if(found==profiles_.end())throw std::invalid_argument("Unknown registered process profile");
    if(args.contains("background")&&!args["background"].is_boolean())throw std::invalid_argument("Invalid process background mode");
    const bool background=args.value("background",false),persistent=args.value("persistent",false);if(background&&!allow_background)throw std::invalid_argument("Background process execution requires an agent owner");
    if(persistent&&!background)throw std::invalid_argument("Persistent services require background=true");
    if(persistent){
        const auto owner=store_.run(run).get();
        if(owner.graph_root||!owner.parent_id.empty())throw ToolAccessDenied("Persistent services can only be started by an ordinary session agent");
        // Attached folders have the same explicit membership, directory identity
        // and approval checks as foreground commands. The service belongs to
        // the admitting workspace; its target folder remains in the receipt.
        if(found->max_timeout<std::chrono::seconds(30))throw std::invalid_argument("Persistent services require a trusted process profile with at least a 30-second timeout");
        if(args.contains("timeout_ms")&&(!args["timeout_ms"].is_number_integer()||args["timeout_ms"]<30000))throw std::invalid_argument("Persistent service timeout must be at least 30 seconds; use the session terminal for shorter commands");
    }
    ProcessConfiguration launch;launch.executable=found->executable;launch.arguments=found->prefix_arguments;launch.timeout=found->max_timeout;launch.output_limit=65536;
    // Idle reusable MSBuild nodes can keep the owned CMake job alive after its command exits.
    // The Windows launcher disables node reuse for owned jobs regardless of
    // the profile name. Bind this to CMake approvals, including aliases.
    if(equals_ascii_option(utf8(std::filesystem::u8path(found->executable).filename()),"cmake.exe"))
        launch.environment.emplace_back("MSBUILDDISABLENODEREUSE","1");
    validate_process_module_paths(found->powershell_module_paths,true);
    if(!found->powershell_module_paths.empty()){
        std::string paths;for(const auto& path:found->powershell_module_paths){if(!paths.empty())paths.push_back(';');paths+=path;}
        launch.environment.emplace_back("PSModulePath",std::move(paths));
    }
    // xlang3 writes xlang3-specific .pyc files beside pure module facades by
    // default. Keep the paired, hash-verified runtime tree immutable during
    // workspace scripts and tests.
    if(found->id=="xlang3"&&std::find(launch.arguments.begin(),launch.arguments.end(),"-B")==launch.arguments.end())launch.arguments.insert(launch.arguments.begin(),"-B");
    launch.executable_id=found->executable_id;
    for(const auto& arg:args["arguments"]){if(!arg.is_string() || !text(arg.get<std::string>()))throw std::invalid_argument("Invalid literal process argument");launch.arguments.push_back(arg.get<std::string>());}
    if(found->id=="xlang3")require_workspace_pip_install(launch.arguments);
    if(invokes_cpython(launch.executable,launch.arguments))throw ToolAccessDenied("CPython execution is disabled; use the registered xlang3 profile for Python-compatible commands.");
    if(args.contains("timeout_ms")){if(!args["timeout_ms"].is_number_integer() || args["timeout_ms"]<1)throw std::invalid_argument("Invalid process timeout");if(args["timeout_ms"]>found->max_timeout.count())throw ProcessTimeoutLimitExceeded(found->max_timeout.count());launch.timeout=std::chrono::milliseconds(args["timeout_ms"].get<std::int64_t>());}
    std::string relative=".";if(args.contains("workdir")){if(!args["workdir"].is_string() || !text(args["workdir"].get<std::string>()))throw std::invalid_argument("Invalid process workdir");relative=args["workdir"].get<std::string>();}
    const auto path=std::filesystem::u8path(relative);
    if(relative.empty() || path.is_absolute() || path.has_root_name() || path.has_root_directory())throw ToolAccessDenied("Process workdir must be relative to its workspace");
    for(const auto& part:path)if(part==L"..")throw ToolAccessDenied("Process directory traversal is forbidden");
    const auto public_directory_id=workspace.directory_identity(relative,cancel);
    launch.workspace_root=root;launch.workspace_root_id=workspace.identity();
    if(ForegroundProcess::directory_identity(root)!=launch.workspace_root_id)throw ToolAccessDenied("Process workspace path identity changed");
    launch.working_directory=utf8((std::filesystem::u8path(root)/path).lexically_normal());launch.working_directory_id=ForegroundProcess::directory_identity(launch.working_directory);
    if(launch.working_directory_id!=public_directory_id)throw ToolAccessDenied("Process working directory changed during public workspace admission");
    if(found->id=="xlang3") {
        // Unlike -B, this policy also reaches child interpreters launched by
        // project test runners. Their imports must not mutate the runtime.
        launch.environment.emplace_back("PYTHONDONTWRITEBYTECODE","1");
        if(!found->xlang3_library.empty())launch.environment.emplace_back("XLANG3_PYTHON_LIB",found->xlang3_library);
        std::vector<std::filesystem::path> import_paths;
        const auto modules=std::filesystem::u8path(found->executable).parent_path()/L"modules";
        if(std::filesystem::is_directory(modules))import_paths.push_back(modules);
        const auto site_packages=std::filesystem::u8path(launch.working_directory)/L".xlang3-site";
        if(std::filesystem::is_directory(site_packages))import_paths.push_back(site_packages);
        const auto native_wheels=std::filesystem::u8path(found->executable).parent_path()/L"wheels";
        if(std::filesystem::is_directory(native_wheels))launch.environment.emplace_back("PIP_FIND_LINKS",file_uri(native_wheels));
        if(!import_paths.empty()) {
            std::string python_path;
            for(const auto& import_path:import_paths) {
                if(!python_path.empty())python_path.push_back(';');
                const auto value=import_path.u8string();python_path.append(reinterpret_cast<const char*>(value.data()),value.size());
            }
            launch.environment.emplace_back("PYTHONPATH",std::move(python_path));
        }
    }
    Json environment=Json::array();for(const auto& [name,value]:launch.environment)environment.push_back({{"name",name},{"value",value}});
    const auto process_resource=persistent?"process-service:"+id:"process-profile:"+found->id;
    OperationSpec spec{run,workspace_id,"run_process",Json{{"workspace_id",workspace_id},{"workspace_revision",workspace_revision},{"folder_id",folder_id},{"target_workspace_id",launch.workspace_root_id},{"profile_id",found->id},{"profile_revision",found->revision},{"executable",launch.executable},{"executable_id",launch.executable_id},{"arguments",launch.arguments},{"environment",std::move(environment)},{"workdir",utf8(path.lexically_normal())},{"directory_id",launch.working_directory_id},{"timeout_ms",launch.timeout.count()},{"output_limit",launch.output_limit},{"background",background},{"persistent",persistent}}.dump(),{process_resource}};
    guidance.validate();if(guidance.verify){auto payload=Json::parse(spec.arguments_json);payload["repository_guidance"]=Json::parse(guidance.metadata_json);spec.arguments_json=payload.dump();}
    const auto trusted_actor=found->auto_approve?"trusted-process-profile:"+found->id:std::string{};
    PermissionWaiter(store_).acquire(id,spec,expiry,cancel,trusted_actor);
    auto finish_before_dispatch=[&](const std::string& reason){try{store_.finish_operation(id,OperationState::failed,Json{{"reason",reason}}.dump()).get();}catch(...){throw ProcessOutcomeUnrecorded("Process outcome could not be recorded; claimed-effect recovery is required");}};
    if(guidance.verify){try{guidance.verify(cancel);}catch(...){finish_before_dispatch("repository_guidance_changed_or_unavailable_before_effect");throw;}}
    if(!background)return execute_claimed(id,run,found->id,std::move(launch),cancel,false,{},std::move(guidance.before_effect));
    reap_workers();
    auto done=std::make_shared<std::atomic_bool>(false);auto intentional_stop=std::make_shared<std::atomic_bool>(false);
    {
        std::lock_guard lock(workers_mutex_);
        if(workers_.size()>=16){finish_before_dispatch("background_process_capacity_exceeded");throw ProcessBeforeDispatchError("Background process capacity is full");}
        try {
            workers_.reserve(workers_.size()+1);
            auto* const self=this;const auto profile=found->id;auto owned_launch=std::move(launch);
            std::jthread worker([self,id,run,profile,launch=std::move(owned_launch),done,intentional_stop,owner_cancel=background_cancel.stop_possible()?background_cancel:cancel,persistent,before_effect=std::move(guidance.before_effect)](std::stop_token shutdown)mutable{
                std::stop_source stop;std::stop_callback stop_shutdown(shutdown,[&]{stop.request_stop();});std::stop_callback stop_owner(owner_cancel,[&]{stop.request_stop();});
                try{(void)self->execute_claimed(id,run,profile,std::move(launch),stop.get_token(),persistent,intentional_stop,std::move(before_effect));}
                catch(...){try{const auto current=self->store_.operation(id).get();if(current.state==OperationState::executing)self->store_.finish_operation(id,OperationState::uncertain,R"({"reason":"background_process_worker_failed"})").get();}catch(...) {}}
                done->store(true,std::memory_order_release);
            });
            workers_.push_back({id,done,intentional_stop,std::move(worker)});
        }catch(const ProcessOutcomeUnrecorded&){throw;}
        catch(...){finish_before_dispatch("background_process_start_failed");throw ProcessBeforeDispatchError("Background process could not be started");}
    }
    return Json{{"job_id",id},{"operation_id",id},{"profile_id",found->id},{"state","running"},{"background",true},{"persistent",persistent}}.dump();
}
std::string ProcessExecutor::wait(const std::string& run,const std::string& source,std::stop_token cancel){
    Json args;try{args=Json::parse(mcp_compact_object(source));}catch(const McpProtocolError&){throw std::invalid_argument("Invalid background process wait arguments");}
    if(!args.is_object()||!args.contains("job_id")||!args["job_id"].is_string()||args["job_id"].get_ref<const std::string&>().empty()||args["job_id"].get_ref<const std::string&>().size()>128||args.size()>(args.contains("timeout_ms")?2u:1u))throw std::invalid_argument("Invalid background process job ID");
    for(auto it=args.begin();it!=args.end();++it)if(it.key()!="job_id"&&it.key()!="timeout_ms")throw std::invalid_argument("Unknown background process wait argument");
    std::int64_t timeout=600000;if(args.contains("timeout_ms")){if(!args["timeout_ms"].is_number_integer()||args["timeout_ms"]<1||args["timeout_ms"]>600000)throw std::invalid_argument("Invalid background process wait timeout");timeout=args["timeout_ms"].get<std::int64_t>();}
    const auto id=args["job_id"].get<std::string>();const auto deadline=std::chrono::steady_clock::now()+std::chrono::milliseconds(timeout);
    for(;;){if(cancel.stop_requested())throw ToolCancelled("Background process wait was cancelled");const auto op=store_.operation(id).get();if(op.spec.tool!="run_process")throw ToolAccessDenied("Background process identity is invalid");
        Json binding;try{binding=Json::parse(op.spec.arguments_json);}catch(...){throw DatabaseError("Saved process binding is invalid");}if(!binding.value("background",false))throw std::invalid_argument("Operation is not a background process job");
        if(op.spec.run_id!=run&&(!binding.value("persistent",false)||store_.run(op.spec.run_id).get().session_id!=store_.run(run).get().session_id||op.spec.workspace!=workspace_.identity()||binding.value("workspace_id",std::string{})!=workspace_.identity()))throw ToolAccessDenied("Background process belongs to another session or workspace");
        if(op.state!=OperationState::executing){Json result={{"job_id",id},{"operation_id",id},{"state",to_string(op.state)}};if(op.state==OperationState::succeeded||op.state==OperationState::failed||op.state==OperationState::uncertain){try{result["result"]=Json::parse(op.result_json);}catch(...){throw DatabaseError("Saved process result is invalid");}}return result.dump();}
        if(std::chrono::steady_clock::now()>=deadline){Json result={{"job_id",id},{"operation_id",id},{"state","running"}};try{for(const auto* channel:{"stdout","stderr"}){const auto page=store_.read_process_output(id,channel,0,4096).get();if(!page.bytes.empty())result[channel]=captured(page.bytes,page.total_bytes);}}catch(const NotFound&){}return result.dump();}std::this_thread::sleep_for(std::chrono::milliseconds(50));
    }
}
std::vector<std::string> ProcessExecutor::join_run(const std::string& run,std::stop_token cancel){
    std::vector<std::string> completed;for(;;){if(cancel.stop_requested())throw ToolCancelled("Background process join was cancelled");const auto operations=store_.operations(run).get();auto found=std::find_if(operations.begin(),operations.end(),[](const auto& operation){if(operation.state!=OperationState::executing||operation.spec.tool!="run_process")return false;try{const auto args=Json::parse(operation.spec.arguments_json);return args.value("background",false)&&!args.value("persistent",false);}catch(...){return false;}});if(found==operations.end())return completed;
        const auto waited=Json::parse(wait(run,Json{{"job_id",found->id}}.dump(),cancel));if(waited.value("state",std::string{})=="running")continue;if(waited.value("state",std::string{})=="uncertain")throw ProcessEffectUncertain("Background process outcome is uncertain");completed.push_back(waited.dump());
    }
}
std::string ProcessExecutor::stop(const std::string& run,const std::string& source,std::stop_token cancel){
    Json args;try{args=Json::parse(mcp_compact_object(source));}catch(const McpProtocolError&){throw std::invalid_argument("Invalid persistent process stop arguments");}
    if(!args.is_object()||args.size()!=1||!args.contains("job_id")||!args["job_id"].is_string()||args["job_id"].get_ref<const std::string&>().empty()||args["job_id"].get_ref<const std::string&>().size()>128)throw std::invalid_argument("Invalid persistent process job ID");
    const auto id=args["job_id"].get<std::string>();const auto op=store_.operation(id).get();Json binding;try{binding=Json::parse(op.spec.arguments_json);}catch(...){throw DatabaseError("Saved process binding is invalid");}
    if(op.spec.tool!="run_process"||!binding.value("background",false)||!binding.value("persistent",false))throw ToolAccessDenied("Process is not a persistent service");
    if(store_.run(op.spec.run_id).get().session_id!=store_.run(run).get().session_id||op.spec.workspace!=workspace_.identity()||binding.value("workspace_id",std::string{})!=workspace_.identity())throw ToolAccessDenied("Persistent process belongs to another session or workspace");
    if(op.state!=OperationState::executing)return Json{{"job_id",id},{"state",to_string(op.state)},{"already_stopped",true}}.dump();
    bool found=false;{
        std::lock_guard lock(workers_mutex_);for(auto& worker:workers_)if(worker.id==id&&!worker.done->load(std::memory_order_acquire)){worker.intentional_stop->store(true,std::memory_order_release);worker.thread.request_stop();found=true;break;}
    }
    if(!found)throw ProcessOutcomeUnrecorded("Persistent process has no live backend owner; recovery is required");
    const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(30);for(;;){if(cancel.stop_requested())throw ToolCancelled("Persistent process stop was cancelled");const auto current=store_.operation(id).get();if(current.state!=OperationState::executing){Json result={{"job_id",id},{"state",to_string(current.state)}};if(current.state==OperationState::succeeded){try{result["result"]=Json::parse(current.result_json);}catch(...){throw DatabaseError("Saved process result is invalid");}}return result.dump();}if(std::chrono::steady_clock::now()>=deadline)return Json{{"job_id",id},{"state","stopping"}}.dump();std::this_thread::sleep_for(std::chrono::milliseconds(50));}
}
}

#include "agentflow/program_entries.hpp"
#include "lost_process_review.hpp"
#include "agentflow/machine_server.hpp"
#include "agentflow/windows_tray.hpp"
#include "agentflow/windows_service.hpp"
#include "agentflow/local_profile.hpp"
#include "agentflow/client_auth.hpp"
#include "agentflow/agent_worker.hpp"
#include "agentflow/agent_worker_entry.hpp"
#include "nlohmann/json.hpp"
#include <charconv>
#include <chrono>
#include <thread>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>
#include <set>
#if defined(_WIN32)
#include "xlang3/cpp/runtime.h"
#include "python_host.hpp"
#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#elif defined(__APPLE__) || defined(__linux__)
#include "posix_owner.hpp"
#endif
namespace {
void help(){
    std::cout<<"xMind Runtime, Coding Harness and AI Model Gateway\n"
        "Usage:\n"
        "  xmind | xmind serve                  Start the server if needed\n"
        "  xmind cli [connection options]       Interactive console\n"
        "  xmind [connection options] chat | --continue | --resume SESSION\n"
        "  xmind [connection options] -p PROMPT  Run once and emit JSONL. Use - for stdin.\n"
        "  xmind server-status\n"
        "  xmind [connection options] goal SESSION [REVISION]\n"
        "  xmind --workspace DIR app-grant SESSION observe|submit|cancel|submit-cancel SECONDS | TRUSTED_APP\n"
        "  xmind --workspace DIR app-revoke GRANT_ID\n"
        "  xmind [connection options] goal-set | goal-run | goal-accept SESSION --stdin\n"
#if defined(_WIN32)
        "  xmind tray\n"
        "  xmind service                        Windows Service Control Manager only\n"
        "  xmind service set-recovery           Apply recovery to this registered service image\n"
#endif
        "  xmind [connection options] watch RUN --after SEQ --jsonl [--stop-on-input] [--diagnostics] [--tool-receipts [--search-coverage]]\n"
        "  xmind [connection options] exec --workspace DIR --stdin --jsonl --protocol 1 [--diagnostics] [--tool-receipts [--search-coverage]]\n"
        "  xmind [connection options] --workspace DIR outcomes RUN --json\n"
        "  xmind [connection options] --workspace DIR usage SESSION [--limits] [--timing] [--diagnostics] --json\n"
        "  xmind [connection options] review RUN OP --json\n"
        "  xmind [connection options] decide RUN OP --stdin --json\n"
        "  xmind [connection options] capabilities --json\n"
        "  xmind [connection options] --workspace DIR commands SESSION --json\n"
        "  xmind [connection options] sessions --json | status RUN --json | cancel RUN --json\n"
#if defined(_WIN32)
        "  xmind ipc --endpoint lrpc:PORT host | connections list | connections save REV JSON_ARRAY | connections select ID REV | connections open ID REV | connections session-create ID REV SESSION TITLE | connections session-open ID REV SESSION | connections messages ID REV SESSION BEFORE_SEQUENCE COUNT | connections run-submit ID REV JSON_OBJECT | connections run-start ID REV RUN SESSION PROMPT | connections run-open ID REV RUN | connections run-cancel ID REV RUN | connections operations ID REV SESSION RUN | connections operation ID REV SESSION RUN OPERATION | connections operation-decide ID REV SESSION RUN OPERATION allow|deny | connections graphs ID REV | connections graph-children ID REV ROOT | connections graph-open ID REV ROOT | connections graph-submit ID REV JSON_OBJECT | connections graph-input ID REV ROOT NODE JSON_INPUT CHECKPOINT_REV | connections graph-tree-input ID REV ROOT OWNER NODE JSON_INPUT ROOT_REV OWNER_REV | connections graph-resume ID REV ROOT CHECKPOINT_REV | connections events ID REV SESSION RUN JSON_CURSOR | session create ID TITLE | session open ID | run open ID | run start ID SESSION PROMPT | run cancel ID\n"
#endif
#if defined(__APPLE__) || defined(__linux__)
        "  xmind [--workspace DIR] [COMMAND ARGS...]\n"
        "  xmind workspaces | workspace info\n"
        "  xmind serve --db FILE --workspace DIR [--port PORT] [--web-port PORT] [--web-workspaces FILE]  (installed package)\n"
#endif
        "  xmind serve --db FILE --modules DIR --stdlib DIR [--agent-execution thread|process-read|process-code] [server options]\n"
#if defined(_WIN32)
        "  xmind [--workspace DIR] [--profile-root DIR] [--config FILE] [--python-tools-config FILE] [--language-server-config FILE] [--process-config FILE] [--mcp-config FILE] [COMMAND ARGS...]\n"

        "  xmind [local profile options] profile-info\n"
        "  xmind [local profile options] workspaces\n"
        "  xmind [local profile options] workspace init\n"
        "  xmind --workspace DIR workspace info\n"
        "  xmind --workspace DIR workspace add-folder FOLDER\n"
#endif
        "  xmind --port PORT [--workspace DIR] [COMMAND ARGS...]\n"
        "  xmind [connection options] mcp-servers [--json]\n"
        "  xmind [connection options] mcp-check SERVER CONFIG_REV --json\n"
        "  xmind [connection options] mcp-enable SERVER true|false CONFIG_REV ACCESS_REV --json\n"
        "  xmind [connection options] mcp-auth\n"
        "  xmind [connection options] mcp-login SERVER\n"
        "  xmind [connection options] mcp-refresh SERVER\n"
        "  xmind [connection options] mcp-login-status REQUEST_ID\n"
        "  xmind [connection options] mcp-login-open REQUEST_ID\n"
        "  xmind [connection options] mcp-login-cancel REQUEST_ID\n"
        "  xmind [connection options] mcp-login-watch REQUEST_ID\n"
        "  xmind [connection options] git-status [FOLDER_ID]\n"
        "  xmind [connection options] reconcile-worker OPERATION_ID --acknowledge-possible-side-effects NOTE\n"
        "  xmind [connection options] reconcile-mcp-error OPERATION_ID --acknowledge-possible-side-effects NOTE\n"
        "  xmind [connection options] reconcile-process OPERATION_ID --acknowledge-possible-side-effects NOTE\n"
        "  xmind [connection options] "<<lost_process_review::usage<<"\n"
        "  xmind [connection options] git-info [FOLDER_ID]\n"
        "  xmind [connection options] git-branches [FOLDER_ID]\n"
        "  xmind [connection options] git-base [FOLDER_ID]\n"
        "  xmind [connection options] git-diff MODE [BASE [CONTEXT]] [--folder-id ID]\n"
        "  xmind worker         (private xlang3 agent tool worker)\n"
        "  xmind schema-worker   (private bounded schema protocol)\n"
#if defined(_WIN32)
        "  xmind view --ready-file FILE [local profile options]\n"
        "  xmind web --assets DIR [--workspace DIR] [--profile-root DIR] [--packages DIR] [--config FILE] [--mcp-config FILE]\n"
        "  xmind pip [pip arguments]   (embedded xlang3 package installer)\n"
        "  xmind admin [native administration arguments]\n"
        "  xmind client-auth get|put|seed|delete DIRECTORY ORIGIN   (private host credential bridge; token via stdin)\n"
        "Without --port, the console discovers or starts its persistent local workspace profile.\n"
        "workspace init uses --workspace (or the current directory) as the first folder. Add folders later with workspace add-folder; workspace info lists IDs accepted by Git commands.\n"
        "--config selects provider YAML; --python-tools-config selects trusted embedded xlang3 tools; --language-server-config selects trusted LSP servers; --process-config selects trusted process profiles; --mcp-config selects trusted MCP servers. --agent-execution selects thread, process-read or process-code for the managed backend.\n"
        "--upgrade-backend safely replaces the managed profile runtime when the current owner supports it.\n"
#else
        "Without --port or XMIND_BACKEND_PORT, attach to the running server over xlang3 IPC.\n"
#endif
        "Explicit --port attaches to an operator-selected backend using XMIND_AUTH_TOKEN.\n"
        "No key is accepted on the command line. Worker execution is private to the local runtime.\n"
        "Closing the console leaves backend runs alive; /cancel explicitly cancels a run.\n";
}
int port_number(const std::string& value){
    int port=0;const auto parsed=std::from_chars(value.data(),value.data()+value.size(),port);
    if(parsed.ec!=std::errc{}||parsed.ptr!=value.data()+value.size()||port<1||port>65535)
        throw std::invalid_argument("Invalid console port; use 1..65535");
    return port;
}
std::string path_text(const std::filesystem::path& path){
    const auto value=path.u8string();
    return {reinterpret_cast<const char*>(value.data()),value.size()};
}
#if defined(_WIN32)
std::string package_root(){
    std::wstring image(32768,L'\0');
    const auto size=GetModuleFileNameW(nullptr,image.data(),static_cast<DWORD>(image.size()));
    if(size==0||size>=image.size())throw std::runtime_error("Cannot resolve the unified xMind package directory");
    image.resize(size);
    if(_wcsicmp(std::filesystem::path(image).filename().c_str(),L"xmind.exe")!=0)
        throw std::runtime_error("Workspace registry commands require the unified xmind.exe package");
    return path_text(std::filesystem::path(image).parent_path());
}
int embedded_pip(int argc,char** argv){
    const auto package=package_root();X::Runtime runtime;
    std::vector<std::string> host_arguments;for(int i=0;i<argc;++i)host_arguments.emplace_back(argv[i]);
    agentflow::configure_python_host(runtime,package,host_arguments);
    X::Module system(runtime,"sys");
    if(system["implementation"]["name"].ToString()!="xlang3")throw std::runtime_error("Package installation requires embedded xlang3");
    if(argc==2&&std::string_view(argv[1])=="--version"){
        X::Module pip(runtime,"pip");std::cout<<"pip "<<pip["__version__"].ToString()<<" (xMind embedded xlang3)"<<std::endl;return 0;
    }
    X::Module command(runtime,"pip._internal.cli.main");auto arguments=runtime.List();
    for(int i=1;i<argc;++i)if(!arguments.Append(X::Value(runtime,std::string(argv[i]))))throw std::runtime_error("Cannot construct package arguments");
    X::Value result;if(!command["main"].Call(std::vector<X::Value>{arguments},result))throw std::runtime_error("Embedded pip failed: "+runtime.LastError());
    return static_cast<int>(result.ToInt64());
}
#endif
int dispatch(int argc,char** argv){
    if(argc<1||!argv||!argv[0])throw std::invalid_argument("Missing program identity");
    if(argc==1||(argc==2&&std::string_view(argv[1])=="serve")){
#if defined(_WIN32)
        agentflow::start_default_server();
        return 0;
#else
        return run_server(1,argv);
#endif
    }
    if(argc==2&&(std::string_view(argv[1])=="--help"||std::string_view(argv[1])=="help")){help();return 0;}
    if(argc>1){
        const std::string_view mode=argv[1];
#if defined(__APPLE__) || defined(__linux__)
        if(mode=="service"&&argc==2)return run_server(argc,argv);
#endif
        if(mode=="server-status"&&argc==2){
#if defined(_WIN32)
            agentflow::ServiceObservation service;
            const auto owner=agentflow::observe_desktop_status(service);
            if(!owner&&service.phase!=agentflow::ServicePhase::absent){
                nlohmann::json status={{"state","offline"},{"service_state",service.name()}};
                if(service.phase==agentflow::ServicePhase::failed)status["win32_exit_code"]=service.win32_exit_code;
                std::cout<<status.dump()<<'\n';return 1;
            }
#else
            const auto owner=agentflow::observe_machine_server();
#endif
            if(!owner){std::cout<<"{\"state\":\"offline\"}\n";return 1;}
            std::cout<<nlohmann::json{{"state",owner->state},{"process_id",owner->pid},
                {"generation",std::to_string(owner->generation)},{"api_version",agentflow::machine_service_version},
                {"ipc_endpoint","lrpc:"+std::to_string(agentflow::machine_server_port)},
                {"web_port",owner->web_port}}.dump()<<'\n';
            return owner->state=="ready"?0:1;
        }
#if defined(_WIN32)
        if(mode=="tray"&&argc==2)return agentflow::run_tray_client();
        if(mode=="service"){
            if(argc==2)return agentflow::dispatch_windows_service();
            if(argc==3&&std::string_view(argv[2])=="set-recovery"){
                agentflow::set_service_recovery();
                return 0;
            }
            throw std::invalid_argument("Unknown Windows service command");
        }
        if(mode=="web"&&argc==2){
            agentflow::start_default_server();
            const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(15);
            do{
                const auto owner=agentflow::observe_desktop_server();
                if(owner&&owner->state=="ready"&&owner->web_port){
                    const auto url=L"http://127.0.0.1:"+std::to_wstring(owner->web_port)+L"/ui/";
                    if(reinterpret_cast<INT_PTR>(ShellExecuteW(nullptr,L"open",url.c_str(),nullptr,nullptr,SW_SHOWNORMAL))<=32)
                        throw std::runtime_error("Could not open the xMind Web UI");
                    return 0;
                }
                std::this_thread::sleep_for(std::chrono::milliseconds(200));
            }while(std::chrono::steady_clock::now()<deadline);
            throw std::runtime_error("No Web UI published by this server. Check the packaged assets and web dependencies.");
        }
        if(mode=="client-auth")return agentflow::run_client_auth(argc-1,argv+1);
#endif
        int (*entry)(int,char**)=nullptr;
        if(mode=="serve")entry=run_server;
        else if(mode=="worker")entry=agentflow::run_agent_worker;
        else if(mode=="schema-worker")entry=run_schema_worker;
#if defined(_WIN32)
        else if(mode=="admin")entry=run_admin;
        else if(mode=="ipc")entry=agentflow::run_xmind_ipc_client;
        else if(mode=="view")entry=run_local_view;
        else if(mode=="web")entry=run_web;
        else if(mode=="pip")entry=embedded_pip;
        else if(mode=="agent-channel-worker")entry=agentflow::run_agent_channel_worker;
#endif
        if(entry){std::vector<char*> forwarded{argv[0]};for(int i=2;i<argc;++i)forwarded.push_back(argv[i]);forwarded.push_back(nullptr);return entry(static_cast<int>(forwarded.size()-1),forwarded.data());}
    }
    int first=1;std::string port="8765",workspace;bool named_port=false;agentflow::LocalProfileOptions options;std::set<std::string> seen;
    if(first<argc&&std::string_view(argv[first])=="cli")++first;
    while(first<argc&&std::string_view(argv[first]).starts_with("--")){
        if(std::string_view(argv[first])=="--continue"||std::string_view(argv[first])=="--resume")break;
        const std::string option=argv[first++];if(!seen.insert(option).second)throw std::invalid_argument("Duplicate console option");
        if(option=="--read-only"){options.approved_edits=false;continue;}
        if(option=="--workspace-edits"){
            if(first==argc||std::string_view(argv[first++])!="approved")throw std::invalid_argument("--workspace-edits requires the value approved");
            options.approved_edits=true;continue;
        }
        if(option=="--upgrade-backend"){options.upgrade_backend=true;continue;}
        if(option!="--port"&&option!="--workspace"&&option!="--profile-root"&&option!="--config"&&option!="--graphs-config"&&option!="--python-tools-config"&&option!="--language-server-config"&&option!="--process-config"&&option!="--mcp-config"&&option!="--agent-execution")throw std::invalid_argument("Unknown console option");
        if(first==argc||!*argv[first])throw std::invalid_argument("Console option requires a value");const std::string value=argv[first++];
        if(option=="--port"){named_port=true;port=std::to_string(port_number(value));}
        else if(option=="--workspace"){workspace=value;options.workspace=value;}
        else if(option=="--profile-root")options.profile_root=value;
        else if(option=="--config")options.provider_config=value;
        else if(option=="--python-tools-config")options.python_tools_config=value;
        else if(option=="--language-server-config")options.language_server_config=value;
        else if(option=="--process-config")options.process_config=value;
        else if(option=="--mcp-config")options.mcp_config=value;
        else if(option=="--agent-execution")options.agent_execution=value;
        else options.graphs_config=value;
    }
#if defined(__APPLE__) || defined(__linux__)
    // An embedding host can bind a child console to its authenticated
    // backend. Never search the project for credentials or guess a port.
    const bool inherited_port=!named_port && std::getenv("XMIND_BACKEND_PORT")!=nullptr;
    if(inherited_port){
        port=std::to_string(port_number(std::getenv("XMIND_BACKEND_PORT")));
        const auto* auth=std::getenv("XMIND_AUTH_TOKEN");
        if(!auth||!*auth)throw std::invalid_argument("Set XMIND_AUTH_TOKEN for the local client");
        named_port=true;
    }
#endif
    if(named_port&&(!options.profile_root.empty()||!options.provider_config.empty()||!options.graphs_config.empty()||!options.python_tools_config.empty()||!options.language_server_config.empty()||!options.process_config.empty()||!options.mcp_config.empty()||options.approved_edits||options.agent_execution||options.upgrade_backend))throw std::invalid_argument("Local profile launch options cannot change an explicitly selected backend");
    if(first<argc&&std::string_view(argv[first])=="exec"){
        const bool coverage=argc>first+2 && std::string_view(argv[argc-1])=="--search-coverage" &&
            std::string_view(argv[argc-2])=="--tool-receipts";
        const int end=argc-(coverage?2:std::string_view(argv[argc-1])=="--tool-receipts"?1:0);
        const bool diagnostics=first+8==end&&std::string_view(argv[end-1])=="--diagnostics";
        if((first+7!=end&&!diagnostics)||!workspace.empty()||std::string_view(argv[first+1])!="--workspace"||!*argv[first+2]){
            std::cerr<<"Usage: exec --workspace DIR --stdin --jsonl --protocol 1 [--diagnostics] [--tool-receipts [--search-coverage]]\n";return 2;
        }
        workspace=argv[first+2];options.workspace=workspace;
    }
    std::function<agentflow::LocalProfileConnection()> profile;
#if defined(_WIN32)
    if(!named_port)profile=[options]{return agentflow::connect_local_profile(options);};
#else
#if defined(__APPLE__) || defined(__linux__)
    if(!named_port){
        for(const auto& option:seen)if(option!="--workspace")
            throw std::invalid_argument("Only --workspace can select a running local server workspace");
        profile=[workspace]{return agentflow::connect_posix_owner(workspace);};
    }
    if(inherited_port && workspace.empty())workspace=path_text(std::filesystem::current_path());
#else
    if(!named_port)throw std::invalid_argument("Select the local backend with --port and set XMIND_AUTH_TOKEN");
#endif
#endif
    if(first<argc&&std::string_view(argv[first])=="profile-info"){
        if(named_port||first+1!=argc)throw std::invalid_argument("profile-info requires a managed local profile and no command arguments");
        const auto connected=profile();std::cout<<nlohmann::json{{"origin","http://127.0.0.1:"+std::to_string(connected.port)},{"workspace",connected.workspace},{"profile_directory",connected.directory},{"process_id",connected.process_id},{"started",connected.started},{"workspace_edits",connected.approved_edits?"approved":"read_only"},{"agent_execution",connected.agent_execution}}.dump()<<'\n';return 0;
    }
#if defined(_WIN32)
    if(first<argc&&std::string_view(argv[first])=="workspaces"){
        if(named_port||first+1!=argc)throw std::invalid_argument("workspaces requires local profile storage and no command arguments");
        const auto connection=agentflow::connect_workspace_catalogue(options.profile_root);
        std::cout<<(connection?agentflow::workspace_command(*connection,"List"):R"({"workspaces":[]})")<<'\n';return 0;
    }
#elif defined(__APPLE__) || defined(__linux__)
    if(first<argc&&std::string_view(argv[first])=="workspaces"){
        if(named_port||first+1!=argc)throw std::invalid_argument("workspaces requires a local server and no command arguments");
        std::cout<<agentflow::workspace_command(profile(),"List")<<'\n';return 0;
    }
#endif
    if(first<argc&&std::string_view(argv[first])=="workspace"){
        if(named_port)throw std::invalid_argument("Workspace registry commands require a managed local profile");
        if(first+1>=argc)throw std::invalid_argument("workspace requires init, info, or add-folder");
        const std::string_view action=argv[first+1];
        if(action=="init"){
            if(first+2!=argc)throw std::invalid_argument("workspace init takes its primary folder from --workspace or the current directory");
#if defined(_WIN32)
            const auto connected=profile();
            std::cout<<agentflow::workspace_command(connected,"Info")<<'\n';return 0;
#else
            throw std::invalid_argument("Managed local profiles currently require Windows");
#endif
        }
        if(action=="info"){
            if(first+2!=argc)throw std::invalid_argument("workspace info accepts no arguments");
#if defined(_WIN32)
            options.require_existing_profile=true;
            const auto connected=agentflow::connect_local_profile(options);
            std::cout<<agentflow::workspace_command(connected,"Info")<<'\n';return 0;
#elif defined(__APPLE__) || defined(__linux__)
            const auto connected=profile();
            std::cout<<agentflow::workspace_command(connected,"InfoFor",connected.workspace)<<'\n';return 0;
#else
            throw std::invalid_argument("Managed local profiles currently require Windows");
#endif
        }
        if(action=="add-folder"){
            if(first+3!=argc||!argv[first+2]||!*argv[first+2])throw std::invalid_argument("workspace add-folder requires one existing folder path");
#if defined(_WIN32)
            options.require_existing_profile=true;
            const auto connected=agentflow::connect_local_profile(options);
            std::cout<<agentflow::workspace_command(connected,"AddFolder",argv[first+2])<<'\n';return 0;
#else
            throw std::invalid_argument("Managed local profiles currently require Windows");
#endif
        }
        throw std::invalid_argument("Unknown workspace command");
    }
    std::string chat="chat";
    std::vector<char*> forwarded{argv[0],port.data()};
    if(first==argc)forwarded.push_back(chat.data());
    else for(int i=first;i<argc;++i)forwarded.push_back(argv[i]);
    forwarded.push_back(nullptr);return cli_main(static_cast<int>(forwarded.size()-1),forwarded.data(),workspace,profile);
}
int guarded(int argc,char** argv){try{return dispatch(argc,argv);}catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 2;}}
}
#if defined(_WIN32)
int wmain(int argc,wchar_t** argv){
    try{
        std::vector<std::string> arguments;arguments.reserve(argc);
        for(int i=0;i<argc;++i){
            const std::wstring value=argv[i];if(value.size()>32768)throw std::invalid_argument("Command argument exceeds limits");
            if(value.empty()){arguments.emplace_back();continue;}
            const int length=WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),nullptr,0,nullptr,nullptr);
            if(length<=0)throw std::invalid_argument("Invalid Unicode command argument");
            std::string bytes(length,'\0');
            if(WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,value.data(),static_cast<int>(value.size()),bytes.data(),length,nullptr,nullptr)!=length)
                throw std::invalid_argument("Cannot encode command argument");
            arguments.push_back(std::move(bytes));
        }
        std::vector<char*> pointers;for(auto& value:arguments)pointers.push_back(value.data());pointers.push_back(nullptr);
        return guarded(argc,pointers.data());
    }catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 2;}
}
#else
#include "foreground_guard.hpp"
int main(int argc,char** argv){
    if(argc==2&&std::string_view(argv[1])==agentflow::foreground_guard_arg)
        return agentflow::foreground_guard_main();
    return guarded(argc,argv);
}
#endif

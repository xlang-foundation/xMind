#include "agentflow/program_entries.hpp"
#include "agentflow/http_server.hpp"
#include "agentflow/workspace_tools.hpp"
#include "agentflow/xmind_ipc_api.hpp"
#include "agentflow/xmind_ipc_runtime.hpp"
#include "connection_run_recording_fixture.hpp"
#include "httplib.h"
#include "xlang3/cpp/runtime.h"
#include <windows.h>
#include <atomic>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <sstream>

namespace {
using namespace agentflow;
namespace fs=std::filesystem;
using Json=nlohmann::json;
void check(bool ok,const char* why){if(!ok)throw std::runtime_error(why);}
std::string utf8(const fs::path& path){
    const auto value=path.u8string();
    return {reinterpret_cast<const char*>(value.data()),value.size()};
}

// Only the test process sees EOF. Opening the REPL cannot submit a prompt.
struct Terminal {
    HANDLE saved=GetStdHandle(STD_INPUT_HANDLE);
    HANDLE input=CreateFileW(L"NUL",GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE,
                             nullptr,OPEN_EXISTING,0,nullptr);
    std::ostringstream output;
    std::streambuf* previous=nullptr;
    Terminal(){
        check(input!=INVALID_HANDLE_VALUE,"Cannot open empty console input");
        if(!SetStdHandle(STD_INPUT_HANDLE,input)){
            CloseHandle(input);
            throw std::runtime_error("Cannot redirect console input");
        }
        previous=std::cout.rdbuf(output.rdbuf());
    }
    ~Terminal(){
        std::cout.rdbuf(previous);
        SetStdHandle(STD_INPUT_HANDLE,saved);
        CloseHandle(input);
    }
};
struct WorkspaceExecutor final:test::RecordingExecutor {
    WorkspaceTools folder;
    WorkspaceExecutor(PersistenceService& store,const fs::path& path)
        :RecordingExecutor(store),folder(utf8(path)){}
    ExecutionWorkspaceMetadata execution_workspace()const override{
        return {true,folder.root_path(),folder.identity(),std::string(32,'a')};
    }
};
struct Scope {
    static constexpr std::uint16_t port=51321; // Host validation only, no HTTP listener.
    std::string secret;
    PersistenceService store;
    WorkspaceExecutor executor;
    HttpServer server;
    std::atomic<unsigned> selections=0,histories=0,writes=0;
    XMindIpcServer ipc;
    Scope(const fs::path& path,const std::vector<std::string>& imports,char owner)
        :secret(64,owner),store(utf8(path/"session.sqlite"),imports),executor(store,path),
         server(store,secret,&executor),ipc(store,&executor,secret){
        ipc.bind_web_requests([this,dispatch=server.embedded_requests(port)](auto& req,auto& res){
            if(req.method!="GET")++writes;
            if(req.path=="/v1/session-selection/continue")++selections;
            if(req.path.ends_with("/history"))++histories;
            dispatch(req,res);
        },port);
        store.create_session("older","First conversation").get();
        store.create_session("newer","Second conversation").get();
    }
    LocalProfileConnection connect(const std::string& requested){
        LocalProfileConnection connection{requested,"",port,GetCurrentProcessId(),false,
            SecretBytes({reinterpret_cast<const std::uint8_t*>(secret.data()),secret.size()}),
            false,"thread",ipc.endpoint(),{}};
        X3LrpcEndpointInfo info{};
        info.size=sizeof(info);
        check(x3_runtime_probe_remote(xmind_ipc_runtime().get(),ipc.endpoint().c_str(),1000,&info)==X3_STATUS_OK
              &&info.pid==connection.process_id&&info.session_id,"Missing fixture generation");
        connection.ipc_generation=info.session_id;
        return connection;
    }
};
void run(Scope& scope,const WorkspaceTools& requested,const std::string& expected,
         const std::string& marker,bool resume=false){
    std::string name="xmind",port=std::to_string(Scope::port),cmd=resume?"--resume":"--continue";
    auto id=expected;
    char* args[]={name.data(),port.data(),cmd.data(),resume?id.data():nullptr,nullptr};
    Terminal terminal;
    const auto root=requested.root_path();
    const int code=cli_main(resume?4:3,args,root,[&]{return scope.connect(root);});
    const auto output=terminal.output.str();
    if(expected.empty()){
        check(code!=0&&output.empty(),"Mismatched workspace disclosed chat data");
        return;
    }
    check(code==0,"Managed terminal failed to open");
    std::istringstream lines(output);
    std::string line;
    check(bool(std::getline(lines,line)),"Missing conversation identity");
    const auto session=Json::parse(line);
    check(session.at("type")=="session"&&session.at("session_id")==expected,"Wrong session");
    check(bool(std::getline(lines,line)),"Missing conversation history");
    const auto history=Json::parse(line);
    check(history.at("type")=="history"&&history.at("session_id")==expected&&
          history.at("history").size()==1&&line.find(marker)!=std::string::npos,
          "Conversation history crossed workspace boundaries");
}
}

void verify_managed_continuation(const fs::path& dir,const std::vector<std::string>& imports){
    // Also exercise the machine-readable interface under an interactive test runner.
    const auto* mode=std::getenv("XMIND_CLI_OUTPUT");
    struct RestoreMode {
        std::string previous;
        ~RestoreMode(){_putenv_s("XMIND_CLI_OUTPUT",previous.c_str());}
    } restore{mode?mode:""};
    check(_putenv_s("XMIND_CLI_OUTPUT","json")==0,"Cannot select JSON output for the test");
    const auto a=dir/"cli-a",b=dir/"cli-b";
    check(fs::create_directory(a)&&fs::create_directory(b),"Need fresh CLI project fixtures");
    {
        Scope first(a,imports,'a'),second(b,imports,'b');
        check(first.ipc.endpoint()==second.ipc.endpoint(),"Workspace services split their IPC listener");
        first.store.append_message("newer","user",R"({"content":"a-previous"})").get();
        first.store.append_message("older","user",R"({"content":"a-current"})").get();
        second.store.append_message("newer","user",R"({"content":"b-current"})").get();
        run(first,first.executor.folder,"older","a-current");
        run(second,second.executor.folder,"newer","b-current");
        run(first,first.executor.folder,"newer","a-previous",true);
        run(first,second.executor.folder,"","");
        check(first.selections==1&&second.selections==1&&first.histories==2&&second.histories==1,
              "Unexpected managed CLI route counts");
        check(!first.writes&&!second.writes&&!first.executor.calls&&!second.executor.calls,
              "Attaching a terminal dispatched work");
    }
    for(const auto& folder:{a,b}){
        for(const auto* file:{"session.sqlite","session.sqlite.backend-lock","session.sqlite-shm","session.sqlite-wal"})
            fs::remove(folder/file);
        fs::remove(folder);
    }
    std::cout<<"Managed CLI and shared xlang3 IPC workspace selection passed\n";
}

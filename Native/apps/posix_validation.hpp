#pragma once
#include "local_server_prompt.hpp"
#include "agentflow/instruction_precondition.hpp"
#include "agentflow/model_provider.hpp"
#include "agentflow/process.hpp"
#include <memory>
#include <algorithm>
#include <chrono>
#include <optional>
#include <charconv>
#include <iomanip>
#include <sstream>
#include <set>
#include <vector>
#include "nlohmann/json.hpp"

namespace agentflow {
// A directory hint is only taken from the validated process operation.
// Never follow a path printed by a test or proposed in the conversation.
inline std::string ctest_build_directory(const nlohmann::json& op,const std::string& root){
    if(!op.is_object()||!op.contains("workdir")||op["workdir"]!=root||
       !op.contains("executable")||!op["executable"].is_string()||
       !op["executable"].get_ref<const std::string&>().ends_with("/ctest")||
       !op.contains("arguments")||!op["arguments"].is_array())return {};
    const auto& args=op["arguments"];
    std::string dir;
    for(std::size_t i=0;i<args.size();++i){
        if(!args[i].is_string())return {};
        const auto& flag=args[i].get_ref<const std::string&>();
        if(!flag.starts_with("--test-dir"))continue;
        if(!dir.empty()||flag!="--test-dir"||++i>=args.size()||!args[i].is_string())return {};
        dir=args[i].get<std::string>();
        if(dir.empty()||dir.size()>96||dir.front()=='-'||dir.find_first_not_of(
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")!=dir.npos)return {};
    }
    return dir;
}

// Recognize only the simple, single-line form emitted by CTest. Never
// evaluate a CMake expression or resolve a path supplied by this file.
inline int ctest_registration_line(std::string_view content,std::string_view test){
    if(test.empty()||test.size()>128||test.find_first_not_of(
       "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_")!=test.npos)return 0;
    const auto prefix="add_test(\""+std::string(test)+"\" ";
    int line=0;
    for(int number=1;!content.empty();++number){
        const auto end=content.find('\n');
        const auto row=content.substr(0,end);
        if(row.starts_with(prefix)){
            if(line||!row.ends_with(')'))return 0;
            line=number;
        }
        if(end==content.npos)break;
        content.remove_prefix(end+1);
    }
    return line;
}

struct CTestLayout {
    std::string registration;
    std::set<std::string> files;
    void record(const std::string& dir,const std::string& path,const std::string& name){
        if(path==dir&&name=="CTestTestfile.cmake")registration=path+"/"+name;
        if(!name.empty()&&name.size()<=180&&name.front()!='.'&&name.find_first_not_of(
            "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")==name.npos)
            files.insert(path+"/"+name);
    }
    void enrich(std::string& artifacts,const std::string& root,const std::string& test,
                const nlohmann::json& page)const{
        using Json=nlohmann::json;
        if(registration.empty()||root.empty()||!page.is_object()||page.contains("error")||
           !page.contains("path")||page["path"]!=registration||!page.contains("lines_read")||
           page["lines_read"]!=1||!page.contains("offset")||!page["offset"].is_number_integer()||
           page["offset"]<1||!page.contains("content")||!page["content"].is_string())return;
        const auto& text=page["content"].get_ref<const std::string&>();
        const auto prefix="add_test(\""+test+"\" \""+root+"/";
        if(!text.starts_with(prefix)||ctest_registration_line(text,test)!=1)return;
        const auto end=text.find('"',prefix.size());
        if(end==text.npos||end+1>=text.size()||(text[end+1]!=')'&&text[end+1]!=' '))return;
        const auto executable=text.substr(prefix.size(),end-prefix.size());
        if(!files.contains(executable))return;
        auto layout=Json::parse(artifacts,nullptr,false);
        if(!layout.is_object()||!layout.contains("visible_outputs")||!layout["visible_outputs"].is_array())return;
        const auto parent=executable.substr(0,executable.rfind('/'));
        Json adjacent=Json::array();
        for(const auto& entry:layout["visible_outputs"]){
            if(!entry.is_object()||!entry.contains("directory")||!entry["directory"].is_string())continue;
            const auto& dir=entry["directory"].get_ref<const std::string&>();
            if(dir.starts_with(parent+"/")&&dir.rfind('/')==parent.size())adjacent.push_back(dir);
        }
        layout["test_command"]={{"registration",registration},{"line",page["offset"]},
            {"executable",executable},{"executable_directory",parent},{"listed_children",adjacent}};
        artifacts=layout.dump();
    }
};

// List existing, conventional CMake output directories only. Each lookup
// passes through the regular list_files tool, including its Activity event.
template<class List>
std::string observe_test_artifacts(const std::string& dir,const std::string& diagnostic,List list,CTestLayout* layout=nullptr){
    using Json=nlohmann::json;
    if(dir.empty()||diagnostic.empty())return {};
    const auto info=Json::parse(diagnostic,nullptr,false);
    if(!info.is_object()||!info.contains("missing_module")||!info["missing_module"].is_string())return {};
    const auto module=info["missing_module"].get<std::string>();
    if(module.empty()||module.size()>128||module.find_first_not_of(
        "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_")!=module.npos)return {};
    auto observed=Json::array();
    auto visit=[&](const std::string& path){
        const Json page=list(path);
        std::vector<std::string> children;
        if(!page.is_object()||page.contains("error")||!page.contains("path")||page["path"]!=path||
           !page.contains("entries")||!page["entries"].is_array()||page["entries"].size()>64||
           !page.contains("truncated")||!page["truncated"].is_boolean())return children;
        auto found=Json::array();
        bool partial=page["truncated"].get<bool>();
        for(const auto& entry:page["entries"]){
            if(!entry.is_object()||!entry.contains("kind")||!entry.contains("name")||!entry["name"].is_string())continue;
            const auto& name=entry["name"].get_ref<const std::string&>();
            if(entry["kind"]=="directory"){children.push_back(name);continue;}
            if(layout&&entry["kind"]=="file")layout->record(dir,path,name);
            if(entry["kind"]!="file"||name.size()>180||
               (!name.starts_with(module+".")&&!name.starts_with("lib"+module+"."))||
               name.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")!=name.npos||
               !(name.ends_with(".dylib")||name.ends_with(".so")||name.ends_with(".dll")||name.ends_with(".pyd")))continue;
            if(found.size()==4){partial=true;continue;}
            found.push_back(name);
        }
        observed.push_back({{"directory",path},{"visible_module_files",found},{"truncated",partial}});
        return children;
    };
    const auto root=visit(dir);
    const auto inspect=[&](const auto& entries,const std::string& base){
        for(auto leaf:{"modules","plugins","lib","bin"})
            if(observed.size()<10&&std::find(entries.begin(),entries.end(),leaf)!=entries.end())visit(base+"/"+leaf);
    };
    inspect(root,dir);
    for(auto config:{"Release","Debug","RelWithDebInfo","MinSizeRel"}){
        if(observed.size()>=10||std::find(root.begin(),root.end(),config)==root.end())continue;
        const auto base=dir+"/"+config;
        inspect(visit(base),base);
    }
    if(observed.empty())return {};
#if defined(__APPLE__)
    constexpr auto platform="macOS";
#elif defined(__linux__)
    constexpr auto platform="Linux";
#else
    constexpr auto platform="POSIX";
#endif
    return Json{{"host",platform},{"ctest_directory",dir},{"visible_outputs",observed}}.dump();
}
// Only emitted after recording the timed-out operation and retired group.
// The command's effects are still uncertain and must stay quarantined.
struct ProcessTimeoutUncertain final : ProcessEffectUncertain {
    using ProcessEffectUncertain::ProcessEffectUncertain;
};
class PersistenceService;
struct ExecutionWorkspaceMetadata;
struct LocalServerRequest {
    std::string action;
    int port=0;
    nlohmann::json arguments;
    std::string error;
};

// A local command never falls back to the provider. Reject the whole line
// before creating a tool event, including a quoted argument with trailing junk.
inline LocalServerRequest parse_local_server(const std::string& prompt,bool browser,bool prohibited){
    const auto invalid=[](std::string reason="server_invalid_command"){
        LocalServerRequest request;
        request.error=std::move(reason);
        return request;
    };
    if(prohibited)return invalid("server_command_restricted");
    if(prompt.find_first_of("\r\n")!=prompt.npos||prompt.find('\0')!=prompt.npos)return invalid();
    std::istringstream input(prompt);
    std::string prefix,action,number;
    if(!(input>>prefix)||prefix!="/server")return invalid();
    if(!(input>>action))return {"help",0,{},{}};
    if(!(input>>number))return invalid();
    int port=0;
    const auto end=number.data()+number.size();
    const auto parsed=std::from_chars(number.data(),end,port);
    if(parsed.ec!=std::errc{}||parsed.ptr!=end||port<1024||port>65535)return invalid();
    std::vector<std::string> args;
    while(input>>std::ws&&!input.eof()){
        const bool quoted=input.peek()=='"';
        std::string value;
        if(!(input>>std::quoted(value))||args.size()>=66||
           (!quoted&&value.find('"')!=value.npos)||
           (!input.eof()&&input.peek()!=std::char_traits<char>::eof()&&input.peek()!=' '&&input.peek()!='\t'))
            return invalid();
        args.push_back(std::move(value));
    }
    nlohmann::json body={{"action",action},{"port",port}};
    if(action=="start"){
        if(args.size()<2||args[0].empty()||args[1].empty())return invalid();
        body["path"]=args[0];
        body["executable"]=args[1];
        body["arguments"]=std::vector<std::string>(args.begin()+2,args.end());
    }else if(action=="status"){
        if(args.size()>1)return invalid();
        if(!args.empty())body["path"]=args.front();
    }else if(action=="stop"||action=="restart"){
        if(!args.empty())return invalid();
    }else if(action=="check"||action=="input"){
        if(!browser)return invalid("server_browser_disabled");
        body.erase("action");
        if(action=="input"){
            if(args.size()!=3)return invalid();
            body["placeholder"]=args[0];body["type"]=args[1];body["expect"]=args[2];
            action="check";
        }else{
            if(args.size()>2)return invalid();
            if(!args.empty())body["expect"]=args[0];
            if(args.size()>1)body["click"]=args[1];
        }
    }else return invalid();
    return {action,port,std::move(body),{}};
}

inline void protect_server_history(ModelMessage& message) {
    if(message.role==MessageRole::user && local_server_prompt(message.content))
        message=ModelMessage{MessageRole::user,"[Local development server command. Arguments withheld.]"};
}

// Keep raw server arguments out of every provider projection. Only a
// conversation-only question about the last server port can use the
// validated start port. This is intent, never a process or HTTP receipt.
inline void protect_server_history(ModelRequest& request) {
    ModelMessage* latest=nullptr;
    ModelMessage* server=nullptr;
    for(auto& message:request.messages){
        if(message.role!=MessageRole::user)continue;
        latest=&message;
        if(local_server_prompt(message.content))server=&message;
    }
    int port=0;
    if(request.answer_only && request.tools.empty() && server && latest!=server &&
       latest->content.size()<=1024){
        auto question=latest->content;
        for(auto& c:question)if(c>='A'&&c<='Z')c+='a'-'A';
        const auto phrase=[&](std::string_view words){
            const auto pos=question.find(words);
            constexpr std::string_view boundary=" \t,.?!";
            return pos!=question.npos && (!pos||boundary.find(question[pos-1])!=boundary.npos) &&
                (pos+words.size()==question.size()||boundary.find(question[pos+words.size()])!=boundary.npos);
        };
        if((phrase("what port")||phrase("which port"))&&
           (phrase("last server")||phrase("previous server")||phrase("last /server")||phrase("previous /server"))){
            const auto parsed=parse_local_server(server->content,false,false);
            if(parsed.action=="start"&&parsed.error.empty())port=parsed.port;
        }
    }
    for(auto& message:request.messages)protect_server_history(message);
    if(port)server->content="[Local server start request for port "+std::to_string(port)+
        ". Other arguments withheld. This request does not confirm execution.]";
}

// Keep the activity row and the root command in agreement. Publish only
// known failure categories, never the server output or browser page text.
inline std::string server_failure(std::string_view action,const nlohmann::json& result) {
    if(result.contains("error")){
        const auto code=result.at("error").value("code","");
        if(code=="permission_denied" || code=="no_server_in_session" || code=="port_in_use" ||
           code=="already_started_use_status" || code=="invalid_page_path" || code=="server_not_ready")return code;
        return "server_request_failed";
    }
    if(action=="check")return result.value("passed",false)?"":"browser_check_failed";
    const auto state=result.value("state","");
    if(action=="stop")return state=="stopped"?"":"server_stop_unconfirmed";
    if(state=="http_error")return "server_http_error";
    if(state=="stopped")return "server_exited";
    return state=="ready"?"":"server_not_ready";
}
// Only for bare names absent from the trusted executable search. This
// condition precedes approval, dispatch and every process side effect.
struct ExecutableUnavailable final : ProcessBeforeDispatchError {
    ExecutableUnavailable():ProcessBeforeDispatchError("Executable not found"){}
};

class PosixValidation {
public:
    PosixValidation(std::string configuration, const ExecutionWorkspaceMetadata& workspace, std::string library = {});
    ~PosixValidation();
    std::string server(PersistenceService&, const std::string& run, const std::string& operation,
        const std::string& request, std::int64_t expiry, std::stop_token, const InstructionPrecondition& guidance = {});
    std::string output(PersistenceService&,const std::string& run,const std::string& request) const;
    std::string observation(PersistenceService&,const std::string& run,const std::string& receipt) const;
    void restore_test_counts(PersistenceService&,const std::string& run,ModelRequest&,
                             std::string_view diagnostic_test={},std::string* build_directory=nullptr) const;
    bool has_profiles() const;
    std::string command(PersistenceService&, const std::string& run, const std::string& operation,
        std::string executable, std::vector<std::string> arguments, std::int64_t expiry, std::stop_token, const InstructionPrecondition& guidance = {},
        std::optional<std::chrono::steady_clock::time_point> turn_deadline = {});
    ModelToolDefinition definition() const;
    std::string execute(PersistenceService& store, const std::string& run, const std::string& operation,
        const std::string& profile, std::int64_t expiry, std::stop_token cancel, const InstructionPrecondition& guidance = {});
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

#pragma once
#include "agentflow/instruction_precondition.hpp"
#include "agentflow/model_provider.hpp"
#include <memory>
#include <charconv>
#include <iomanip>
#include <sstream>
#include <vector>
#include "nlohmann/json.hpp"

namespace agentflow {
class PersistenceService;
struct ExecutionWorkspaceMetadata;
// Recognize local intent even when the backend has commands disabled. A
// disabled or malformed command must never fall through to model execution.
inline bool local_server_prompt(std::string_view text) {
    const auto first=text.find_first_not_of(" \t\r\n");
    if(first==text.npos)return false;
    text.remove_prefix(first);
    constexpr std::string_view verb="/server";
    if(text.size()<verb.size())return false;
    for(std::size_t i=0;i<verb.size();++i){
        const auto c=text[i];
        if((c>='A'&&c<='Z'?c-'A'+'a':c)!=verb[i])return false;
    }
    return text.size()==verb.size() || std::string_view(" \t\r\n").find(text[verb.size()])!=text.npos;
}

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
class PosixValidation {
public:
    PosixValidation(std::string configuration, const ExecutionWorkspaceMetadata& workspace);
    ~PosixValidation();
    std::string server(PersistenceService&, const std::string& run, const std::string& operation,
        const std::string& request, std::int64_t expiry, std::stop_token, const InstructionPrecondition& guidance = {});
    std::string output(PersistenceService&,const std::string& run,const std::string& request) const;
    std::string observation(PersistenceService&,const std::string& run,const std::string& receipt) const;
    bool has_profiles() const;
    std::string command(PersistenceService&, const std::string& run, const std::string& operation,
        std::string executable, std::vector<std::string> arguments, std::int64_t expiry, std::stop_token, const InstructionPrecondition& guidance = {});
    ModelToolDefinition definition() const;
    std::string execute(PersistenceService& store, const std::string& run, const std::string& operation,
        const std::string& profile, std::int64_t expiry, std::stop_token cancel, const InstructionPrecondition& guidance = {});
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

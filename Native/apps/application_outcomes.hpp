#pragma once
#include "agentflow/console_transport.hpp"
#include "agentflow/watch_protocol.hpp"
#include "agentflow/reported_tests.hpp"
#include <iostream>
#include <set>
#include <vector>

namespace agentflow::application_outcomes {
using Json=nlohmann::json;

// Reject ambiguous records before projecting any fields to stdout.
inline Json parse(const std::string& body) {
    std::vector<std::set<std::string>> keys;
    return Json::parse(body,[&](int depth,Json::parse_event_t event,Json& field){
        if(depth>32)throw std::invalid_argument("Excessive nesting");
        if(event==Json::parse_event_t::object_start)keys.emplace_back();
        if(event==Json::parse_event_t::object_end)keys.pop_back();
        if(event==Json::parse_event_t::key&&!keys.back().insert(field.get<std::string>()).second)
            throw std::invalid_argument("Duplicate field");
        return true;
    });
}
inline bool safe_text(const std::string& text) {
    return !text.empty()&&text.size()<=8192&&std::ranges::none_of(text,[](unsigned char c){return c<32||c==127;});
}
inline bool relative_path(std::string_view path) {
    if(path.find_first_of(":\\")!=path.npos)return false;
    for(;;){
        const auto slash=path.find('/');
        const auto part=path.substr(0,slash);
        if(part.empty()||part=="."||part=="..")return false;
        if(slash==path.npos)return true;
        path.remove_prefix(slash+1);
    }
}
inline bool digest(const std::string& value) {
    return value.size()==64&&value.find_first_not_of("0123456789abcdef")==value.npos;
}
// Direct POSIX removal stores the patch identity in the plan and operation
// ID. Its receipt describes the removed file instead of repeating the batch.
inline bool removal_receipt(const Json& op,const Json& plan,const Json& result) {
    const auto& patch=plan.at("patch_id").get_ref<const std::string&>();
    const auto& bytes=plan.at("before_content").get_ref<const std::string&>();
    const auto& parent=plan.at("parent_id").get_ref<const std::string&>();
    return plan.at("posix_removal_version").is_number_integer()&&plan.at("posix_removal_version")==1&&
        !patch.empty()&&patch.size()<=96&&patch.find_first_not_of("0123456789abcdef")==patch.npos&&
        op.at("id")==patch+"-0"&&plan.at("patch_index").is_number_integer()&&plan.at("patch_index")==0&&
        plan.at("patch_file_count").is_number_integer()&&plan.at("patch_file_count")==1&&
        plan.at("action")=="delete"&&plan.at("before_exists")==true&&plan.at("after_exists")==false&&
        plan.at("after_content")==""&&plan.at("folder_id")==op.at("workspace_id")&&
        plan.at("target_workspace_id")==op.at("workspace_id")&&plan.at("workspace_revision")==1&&
        safe_text(parent)&&result.at("parent_id")==parent&&result.at("after_exists")==false&&
        result.at("removed_size").is_number_unsigned()&&result.at("removed_size")==bytes.size()&&
        !result.contains("patch_id")&&!result.contains("patch_index");
}
inline Json file_change(const Json& op,const Json& plan,const Json& result) {
    const auto source=plan.at("path").get<std::string>();
    const auto path=result.at("path").get<std::string>();
    const auto folder=plan.at("folder_id").get<std::string>();
    const auto revision=plan.at("workspace_revision");
    if(!safe_text(source)||!relative_path(source)||!safe_text(path)||!relative_path(path)||
       !safe_text(folder)||folder.size()>256||!revision.is_number_integer()||revision<1||revision>watch_protocol::max_cursor||
       plan.at("workspace_id")!=op.at("workspace_id")||plan.at("target_workspace_id")!=result.at("workspace_id")||
       !safe_text(result.at("workspace_id").get<std::string>())||!safe_text(result.at("file_id").get<std::string>()))return nullptr;
    const bool patch=op.at("tool")=="patch_file";
    const std::string action=patch?plan.at("action").get<std::string>():op.at("tool")=="create_file"?"add":"update";
    if(patch){
        if(result.at("state")!="succeeded"||result.at("operation_id")!=op.at("id")||
           result.at("action")!=action)return nullptr;
        if(plan.contains("posix_removal_version")){
            if(!removal_receipt(op,plan,result))return nullptr;
        }else if(result.at("patch_id")!=plan.at("patch_id")||
                 result.at("patch_index")!=plan.at("patch_index"))return nullptr;
    }
    if(action!="add"&&action!="update"&&action!="delete"&&action!="move")return nullptr;
    if(action!="add"&&(plan.at("file_id")!=result.at("file_id")||
       !digest(plan.at("before_sha256").get<std::string>())))return nullptr;
    if(action=="add"&&!patch&&(plan.at("before_exists")!=false||
       plan.at("parent_id")!=result.at("parent_id")))return nullptr;
    if(action=="update"&&plan.at("before_sha256")!=result.at("before_sha256"))return nullptr;
    if(action=="delete"){
        if(result.at("removed_sha256")!=plan.at("before_sha256"))return nullptr;
    }else if(!digest(plan.at("after_sha256").get<std::string>())||
             result.at("after_sha256")!=plan.at("after_sha256"))return nullptr;
    Json change={{"action",action},{"folder_id",folder},{"workspace_revision",revision},{"path",path}};
    if(action=="move"){
        if(path==source||plan.at("destination_path")!=path||result.at("source_path")!=source||
           result.at("before_sha256")!=plan.at("before_sha256"))return nullptr;
        change["source_path"]=source;
    }else if(path!=source)return nullptr;
    return change;
}
// A complete artifact can outlive the inline preview. Project only
// validated counts from the backend, never arbitrary diagnostic fields.
inline Json saved_counts(const Json& op,const Json& result){
    try{
        if(op.at("state")!="succeeded"||result.at("truncated")!=true||result.at("termination")!="exited")return nullptr;
        const auto& source=op.at("test_output");
        const auto& artifact=result.at("output_artifact");
        const auto& bytes=source.at("stdout_bytes");
        if(source.at("run_id")!=op.at("run_id")||source.at("operation_id")!=op.at("id")||
           artifact.at("operation_id")!=op.at("id")||artifact.at("state")!="complete"||
           !bytes.is_number_integer()||bytes<=0||bytes>262144||bytes!=artifact.at("stdout_bytes")||
           bytes!=result.at("stdout").at("byte_count"))return nullptr;
        const auto& report=op.at("reported_tests");
        const auto& runner=report.at("runner").get_ref<const std::string&>();
        if(runner!="CTest"&&runner!="Node"&&runner!="TAP"&&runner!="Vitest"&&runner!="Rust")return nullptr;
        const auto count=[&](const char* key){
            const auto& value=report.at(key);
            return value.is_number_integer()&&value>=0&&value<=99999999?value.get<int>():-1;
        };
        return reported_tests::Counts{count("total"),count("passed"),count("failed"),count("skipped"),
            count("todo"),report.contains("cancelled")?count("cancelled"):0}.summary(runner.c_str());
    }catch(const Json::exception&){return nullptr;}
}
inline Json process(const Json& op,const Json& plan,const Json& result) {
    const auto& code=result.at("exit_code");
    const auto& ms=result.at("elapsed_ms");
    const auto& end=result.at("termination");
    if(plan.at("workspace_id")!=op.at("workspace_id")||result.at("process_tree_retired")!=true||
       result.at("operation_id")!=op.at("id")||result.at("profile_id")!=plan.at("profile_id")||
       !safe_text(result.at("profile_id").get<std::string>())||
       !code.is_number_integer()||code<0||code>4294967295LL||
       !ms.is_number_integer()||ms<0||ms>watch_protocol::max_cursor||
       (end!="exited"&&end!="timed_out"&&end!="cancelled"))return nullptr;
    Json summary={{"termination",end},{"exit_code",code},{"elapsed_ms",ms}};
    auto counts=reported_tests::from_result(result,op.at("id").get_ref<const std::string&>());
    if(counts.is_null())counts=saved_counts(op,result);
    if(!counts.is_null())summary["reported_tests"]=std::move(counts);
    return summary;
}
// A successful MCP exchange can carry a failed assertion. Expose only the
// bound check result, never arguments, page content or arbitrary peer errors.
inline Json browser_check(const Json& op,const Json& plan) {
    const auto result=parse(op.at("result_json").get_ref<const std::string&>());
    const auto& revision=plan.at("config_revision");
    const auto& request=result.at("request_id").get_ref<const std::string&>();
    if(!revision.is_number_integer()||revision<1||revision>watch_protocol::max_cursor||
       !result.at("config_revision").is_number_integer()||result.at("config_revision")!=revision||
       result.at("server_config_id")!=plan.at("server_config_id")||result.at("operation_id")!=op.at("id")||
       result.at("acknowledged_by_peer")!=true||!watch_protocol::identity(request))return nullptr;
    const auto reply=parse(result.at("response_json").get_ref<const std::string&>());
    if(reply.at("jsonrpc")!="2.0"||reply.at("id")!=request||reply.contains("error"))return nullptr;
    const auto& body=reply.at("result");
    const auto& content=body.at("content");
    if((body.contains("isError")&&body.at("isError")!=false)||!content.is_array()||
       content.size()!=1||content.at(0).at("type")!="text")return nullptr;
    const auto page=parse(content.at(0).at("text").get_ref<const std::string&>());
    if(page.at("passed")==false){
        Json failure={{"passed",false}};
        if(page.contains("reason")&&page.at("reason")=="expect")failure["reason"]="expect";
        return failure;
    }
    const auto args=parse(plan.at("arguments_json").get_ref<const std::string&>());
    const auto& status=page.at("status");
    if(page.at("passed")!=true||!page.at("errors").is_number_integer()||page.at("errors")!=0||
       !status.is_number_integer()||status<200||status>=300||!args.is_object()||!args.contains("url")||
       args.contains("placeholder")!=args.contains("type")||page.at("typed")!=args.contains("type")||
       page.at("clicked")!=args.contains("click")||page.at("matched")!=args.contains("expect"))return nullptr;
    for(const auto& [key,value]:args.items())
        if((key!="url"&&key!="placeholder"&&key!="type"&&key!="click"&&key!="expect")||
           !value.is_string()||value.get_ref<const std::string&>().empty())return nullptr;
    return Json{{"passed",true}};
}
inline int read(ConsoleTransport& client,const httplib::Headers& headers,const std::string& run) {
    const auto fail=[](int code,const char* message){std::cerr<<message<<'\n';return code;};
    try{
        const auto path="/v1/runs/"+run;
        const auto get=[&](const std::string& route)->Json{
            const auto response=client.Get(route,headers);
            if(!response)throw std::runtime_error("Unavailable");
            if(response->status==401||response->status==403)throw ConsoleScopeDenied("Denied");
            if(response->status==404)return nullptr;
            if(response->status!=200||response->body.size()>64*1024*1024)throw std::runtime_error("Unavailable");
            auto body=parse(response->body);
            if(body.is_null())throw std::runtime_error("Missing response");
            return body;
        };
        const auto root=get(path);
        if(root.is_null())return fail(1,"run_not_found");
        const auto session=root.at("session_id").get<std::string>(),state=root.at("state").get<std::string>();
        if(root.at("id")!=run||!watch_protocol::identity(session)||root.at("parent_id")!=""||
           root.at("graph_root")!=false||root.at("node_id")!=""||!watch_protocol::terminal(state))
            return fail(5,"terminal_root_required");
        const auto operations=get(path+"/operations");
        if(!operations.is_array())return fail(5,"operations_unavailable");
        std::set<std::string> seen;
        Json rows=Json::array();
        for(const auto& op:operations){
            const auto id=op.at("id").get<std::string>(),tool=op.at("tool").get<std::string>();
            const auto phase=op.at("state").get<std::string>();
            static const std::set<std::string> phases={"awaiting_approval","ready","executing","denied","expired","cancelled","uncertain","failed","succeeded"};
            if(op.at("run_id")!=run||!watch_protocol::identity(id)||!seen.insert(id).second||
               !watch_protocol::identity(tool)||!phases.contains(phase))return fail(5,"invalid_operation_identity");
            if(op.at("workspace_id")!=client.workspace_id())return fail(3,"workspace_denied");
            Json row={{"operation_id",id},{"tool",tool},{"state",phase}};
            const bool command=tool=="run_process";
            const bool file=tool=="create_file"||tool=="replace_file"||tool=="patch_file";
            if((phase=="succeeded"&&(command||file))||((phase=="failed"||phase=="uncertain")&&command)){
                Json receipt=nullptr;
                try{
                    const auto plan=parse(op.at("arguments_json").get_ref<const std::string&>());
                    const auto result=parse(op.at("result_json").get_ref<const std::string&>());
                    receipt=command?process(op,plan,result):file_change(op,plan,result);
                }catch(const std::exception&){/* Never emit raw evidence or parser errors. */}
                row[command?"process":"change"]=std::move(receipt);
            }
            if(tool=="mcp_tool"&&phase=="succeeded"){
                try{
                    const auto plan=parse(op.at("arguments_json").get_ref<const std::string&>());
                    if(plan.at("server_config_id")=="xmind-browser"&&plan.at("peer_tool")=="browser_check"){
                        row["browser_check"]=nullptr;
                        row["browser_check"]=browser_check(op,plan);
                    }
                }catch(const std::exception&){/* Unreadable evidence cannot establish a pass. */}
            }
            rows.push_back(std::move(row));
        }
        Json result={{"schema_version",1},{"run_id",run},{"session_id",session},{"state",state},
                     {"workspace_id",client.workspace_id()},{"operations",std::move(rows)}};
        std::cout<<result.dump(-1,' ',true)<<'\n';
        return std::cout?0:5;
    }catch(const ConsoleScopeDenied&){return fail(3,"access_denied");}
    catch(const std::exception&){return fail(5,"outcomes_unavailable");}
}
}

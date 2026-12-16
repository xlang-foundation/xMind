#pragma once
#include "agentflow/context_records.hpp"
#include "agentflow/operation.hpp"
#include "agentflow/workspace_tools.hpp"
#include "nlohmann/json.hpp"
#include <variant>

namespace agentflow {
// The request supplies only a journal identity. Never take replacement
// bytes, target names or expected hashes from a restore client.
inline WorkspaceEditPlan inverse_saved_edit(const Operation& op,const std::string& workspace){
    using Json=nlohmann::json;
    const auto invalid=[](){throw ToolAccessDenied("Invalid saved workspace edit");};
    if(op.state!=OperationState::succeeded||op.spec.tool!="replace_file"||
       op.spec.workspace!=workspace||workspace.empty())invalid();
    const auto args=Json::parse(op.spec.arguments_json,nullptr,false);
    const auto result=Json::parse(op.result_json,nullptr,false);
    if(!args.is_object()||!result.is_object()||!args.contains("workspace_revision")||
       args["workspace_revision"]!=1)invalid();
    for(auto key:{"folder_id","workspace_id","target_workspace_id"})
        if(!args.contains(key)||args[key]!=workspace)invalid();
    for(auto key:{"workspace_id","path","file_id","before_sha256","after_sha256"})
        if(!args.contains(key)||!args[key].is_string()||args[key]==""||
           !result.contains(key)||result[key]!=args[key])invalid();
    for(auto key:{"before_content","after_content","parent_id"})
        if(!args.contains(key)||!args[key].is_string())invalid();
    const auto& before=args["before_content"].get_ref<const std::string&>();
    const auto& after=args["after_content"].get_ref<const std::string&>();
    if(args["parent_id"]==""||before==after||!result.contains("size")||result["size"]!=after.size()||
       args["before_sha256"]!=context_digest(before)||args["after_sha256"]!=context_digest(after))invalid();
    return {{args["path"],after,workspace,args["file_id"],args["after_sha256"]},
            before,args["before_sha256"],1,args["parent_id"]};
}

using SavedInverse=std::variant<WorkspaceEditPlan,WorkspaceRemovalPlan,WorkspaceCreatePlan>;
inline SavedInverse inverse_saved_operation(const Operation& op,const std::string& workspace){
    using Json=nlohmann::json;
    if(op.spec.tool=="replace_file")return inverse_saved_edit(op,workspace);
    const auto invalid=[](){throw ToolAccessDenied("Invalid saved creation or removal");};
    const bool removing=op.spec.tool=="create_file";
    if((!removing&&op.spec.tool!="patch_file")||op.state!=OperationState::succeeded||
       workspace.empty()||op.spec.workspace!=workspace)invalid();
    const auto a=Json::parse(op.spec.arguments_json,nullptr,false);
    const auto r=Json::parse(op.result_json,nullptr,false);
    if(!a.is_object()||!r.is_object()||!a.contains("workspace_revision")||a["workspace_revision"]!=1)invalid();
    for(auto key:{"folder_id","workspace_id","target_workspace_id"})
        if(!a.contains(key)||a[key]!=workspace)invalid();
    for(auto key:{"workspace_id","path","parent_id"})
        if(!a.contains(key)||!a[key].is_string()||a[key]==""||!r.contains(key)||r[key]!=a[key])invalid();
    if(!r.contains("file_id")||!r["file_id"].is_string()||r["file_id"]=="")invalid();
    for(auto key:{"before_content","after_content","before_exists"})if(!a.contains(key))invalid();
    if(!a["before_content"].is_string()||!a["after_content"].is_string())invalid();
    const auto& bytes=a[removing?"after_content":"before_content"].get_ref<const std::string&>();
    const auto hash=context_digest(bytes);
    if(removing){
        if(a["before_exists"]!=false||a["before_content"]!=""||!a.contains("after_sha256")||
           a["after_sha256"]!=hash||!r.contains("after_sha256")||r["after_sha256"]!=hash||
           !r.contains("size")||r["size"]!=bytes.size())invalid();
        return WorkspaceRemovalPlan{{a["path"],bytes,workspace,r["file_id"],hash},a["parent_id"]};
    }
    // Only reverse single-file deletions emitted by the direct restore owner.
    if(!a.contains("patch_id")||!a["patch_id"].is_string()||a["patch_id"].get<std::string>()+"-0"!=op.id||
       !a.contains("patch_index")||a["patch_index"]!=0||!a.contains("patch_file_count")||a["patch_file_count"]!=1||
       !a.contains("action")||a["action"]!="delete"||a["before_exists"]!=true||a["after_content"]!=""||
       !a.contains("after_exists")||a["after_exists"]!=false||!a.contains("before_sha256")||a["before_sha256"]!=hash||
       !a.contains("file_id")||a["file_id"]!=r["file_id"]||!r.contains("operation_id")||r["operation_id"]!=op.id||
       !r.contains("action")||r["action"]!="delete"||!r.contains("state")||r["state"]!="succeeded"||
       !r.contains("after_exists")||r["after_exists"]!=false||!r.contains("removed_sha256")||r["removed_sha256"]!=hash||
       !r.contains("removed_size")||r["removed_size"]!=bytes.size())invalid();
    return WorkspaceCreatePlan{a["path"],workspace,a["parent_id"],bytes,hash,{}};
}
}

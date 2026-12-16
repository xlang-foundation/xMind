#pragma once
#include "agentflow/context_records.hpp"
#include "agentflow/operation.hpp"
#include "agentflow/workspace_tools.hpp"
#include "nlohmann/json.hpp"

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
}

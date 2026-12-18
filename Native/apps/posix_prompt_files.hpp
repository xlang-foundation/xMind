#pragma once
#include "../src/posix_workspace_files.hpp"
#include "agentflow/run_executor.hpp"
#include "nlohmann/json.hpp"
#include <set>

namespace agentflow {
struct PromptFileCapture {
    PosixEditVersions versions;
    bool unavailable=false;
    bool supplied=false;
};

// Capture through the same descriptor-relative, no-follow reader as read_file.
// A queued prompt is bound to paths at enqueue and to bytes at admission.
inline PromptFileCapture capture_posix_prompt_files(nlohmann::json& input,
        const PosixWorkspaceFiles& workspace, const std::vector<PromptFileAttachment>& files,
        bool queued, bool allowed=true) {
    using Json=nlohmann::json;
    if(files.empty())return {};
    if(files.size()>32)throw std::invalid_argument("At most 32 workspace attachments are allowed");
    auto summary=input.at("content").get<std::string>()+"\n\nAttached workspace files:";
    Json metadata=Json::array();
    for(const auto& file:files){
        summary+="\n- "+file.path;
        metadata.push_back({{"path",file.path},{"folder_id",file.folder_id},{"name",file.name}});
    }
    PromptFileCapture capture;
    auto snapshots=metadata;
    std::set<std::string> paths;
    std::size_t remaining=512*1024;
    try {
        if(!allowed)throw ToolAccessDenied("File attachments cannot accompany this command");
        for(std::size_t i=0;i<files.size();++i){
            const auto& file=files[i];
            if((!file.folder_id.empty() && file.folder_id!=workspace.identity()) ||
               file.path.empty() || file.path.size()>4096 || file.path.find_first_of("\r\n")!=std::string::npos ||
               !paths.insert(file.path).second)
                throw ToolAccessDenied("Invalid or duplicate workspace attachment");
            auto snapshot=workspace.snapshot_file(file.path);
            if(snapshot.content.size()>remaining)
                throw ToolFileError("Attachments exceed 512 KiB in total");
            remaining-=snapshot.content.size();
            capture.versions.read(snapshot);
            snapshots[i]["content"]=std::move(snapshot.content);
            if(!file.description.empty())snapshots[i]["description"]=file.description;
            if(!file.mention.empty())snapshots[i]["mention"]=file.mention;
        }
        if(snapshots.dump().size()+summary.size()>1800*1024)
            throw ToolFileError("Encoded attachments exceed the prompt limit");
    } catch(const ToolAccessDenied&){capture.unavailable=true;}
      catch(const ToolFileError&){capture.unavailable=true;}
      catch(const ToolContentConflict&){capture.unavailable=true;}
    if(capture.unavailable){
        if(!queued)throw std::invalid_argument("Cannot attach files. Select distinct readable workspace text files up to 512 KiB in total.");
        // Claim the exact queued identity once so a removed file cannot cause
        // an endless admission loop. Do not persist partial file contents.
        for(auto& file:metadata)file["unavailable"]=true;
        input["files"]=std::move(metadata);
    }else{
        input["files"]=std::move(snapshots);
        capture.supplied=true;
    }
    input["content"]=std::move(summary);
    return capture;
}
}

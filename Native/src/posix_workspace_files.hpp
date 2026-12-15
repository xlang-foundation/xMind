#pragma once
#include "agentflow/workspace_tools.hpp"
#include "agentflow/instruction_precondition.hpp"
#include <memory>
#include <map>

namespace agentflow {
class PersistenceService;
// Per run. Never store source bytes or trust a hash supplied by the model.
// A read in the same response as an edit cannot supersede the version used
// to generate that edit. Advance only when the next response is available.
class PosixEditVersions {
    std::map<std::string, WorkspaceFingerprint> known_, pending_;
    static WorkspaceFingerprint stamp(const WorkspaceSnapshot& s) {
        return {s.path,s.workspace_id,s.file_id,s.content_sha256,s.content.size()};
    }
public:
    void read(const WorkspaceSnapshot& s) {pending_.insert_or_assign(s.path,stamp(s));}
    void written(const WorkspaceSnapshot& s) {
        pending_.erase(s.path);
        known_.insert_or_assign(s.path,stamp(s));
    }
    void advance() {
        for(auto& [path,value]:pending_)known_.insert_or_assign(path,std::move(value));
        pending_.clear();
    }
    const WorkspaceFingerprint* expected(const std::string& path) const {
        for(const auto* versions:{&known_,&pending_}){
            const auto it=versions->find(path);
            if(it!=versions->end())return &it->second;
        }
        return nullptr;
    }
};
// POSIX file effects shared by the workspace browser and native tool owners.
// apply_plan requires the caller's durable edit claim, like WorkspaceTools.
class PosixWorkspaceFiles {
public:
    explicit PosixWorkspaceFiles(const std::string& root);
    ~PosixWorkspaceFiles();
    const std::string& identity() const;
    const std::string& root_path() const;
    WorkspaceListing browse_files(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceSearch search_files(const std::string& query, const std::string& path = ".",
        std::size_t limit = 20, std::stop_token cancel = {}) const;
    WorkspaceFile browse_file(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceSnapshot snapshot_file(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceSnapshot execute_creation(PersistenceService& store, const std::string& operation_id,
        const std::string& run_id, const std::string& path, const std::string& content,
        std::int64_t expires_unix_ms, std::stop_token cancel = {}, InstructionPrecondition guidance = {}) const;
    WorkspaceEditPlan plan_replacement(const std::string& path, const std::string& old_text,
        const std::string& new_text, std::size_t expected = 1, std::stop_token cancel = {},
        const WorkspaceFingerprint* observed = nullptr) const;
    WorkspaceSnapshot execute_edit(PersistenceService& store, const std::string& operation_id,
        const std::string& run_id, const WorkspaceEditPlan& plan, std::int64_t expires_unix_ms,
        std::stop_token cancel = {}, InstructionPrecondition guidance = {}) const;
private:
    friend class SkillContext;
    std::optional<std::string> instruction_directory_identity(const std::string&, std::stop_token) const;
    std::optional<WorkspaceSnapshot> instruction_file(const std::string&, std::stop_token) const;
    WorkspaceListing list_files(const std::string&, std::stop_token) const;
    WorkspaceListing enumerate(const std::string&, std::stop_token, bool skills) const;
    WorkspaceSnapshot apply_plan(const WorkspaceEditPlan& plan, std::stop_token cancel) const;
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

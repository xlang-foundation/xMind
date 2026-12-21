#pragma once
#include "agentflow/workspace_tools.hpp"
#include "agentflow/instruction_precondition.hpp"
#include <memory>
#include <map>
#include <filesystem>
#include <functional>

namespace agentflow {
class PersistenceService;
struct ToolCreationTargetExists : ToolContentConflict {
    using ToolContentConflict::ToolContentConflict;
};
struct ToolEditTooManyMatches : ToolEditLiteralMismatch {
    using ToolEditLiteralMismatch::ToolEditLiteralMismatch;
};
// Per run. Never store source bytes or trust a hash supplied by the model.
// A read in the same response as an edit cannot supersede the version used
// to generate that edit. Advance only when the next response is available.
class PosixEditVersions {
    using Versions = std::map<std::filesystem::path, WorkspaceFingerprint>;
    Versions known_, pending_;
    struct SavedEdit {
        WorkspaceFingerprint file;
        std::string digest, operation;
    };
    std::map<std::string,SavedEdit> saved_edits_;
    static std::string edit_digest(std::string_view old_text,std::string_view new_text);
    static WorkspaceFingerprint stamp(const WorkspaceSnapshot& s) {
        return {s.path,s.workspace_id,s.file_id,s.content_sha256,s.content.size()};
    }
    static bool same_file(const WorkspaceFingerprint& a, const WorkspaceFingerprint& b) {
        return a.workspace_id == b.workspace_id && a.file_id == b.file_id;
    }
    static void remember(Versions& versions, const WorkspaceFingerprint& value) {
        // Preserve every spelling for detecting replacement at a known path.
        for (auto& [path, prior] : versions) {
            if (same_file(prior, value)) {
                prior.content_sha256 = value.content_sha256;
                prior.size = value.size;
            }
        }
        versions.insert_or_assign(value.path, value);
    }
public:
    void read(const WorkspaceSnapshot& s) { remember(pending_, stamp(s)); }
    void written(const WorkspaceSnapshot& s) {
        const auto value = stamp(s);
        std::erase_if(pending_, [&](const auto& item) {
            return item.first == s.path || same_file(item.second, value);
        });
        remember(known_, value);
    }
    // Record only committed writes. A fresh plan must still pass verify()
    // before a replay can be suppressed, including after an intervening read.
    void edited(const WorkspaceSnapshot& saved,std::string_view old_text,std::string_view new_text,
                const std::string& operation) {
        written(saved);
        saved_edits_.insert_or_assign(saved.file_id,SavedEdit{
            stamp(saved),edit_digest(old_text,new_text),operation});
    }
    std::string prior_edit(const WorkspaceSnapshot& current,std::string_view old_text,
                           std::string_view new_text) const {
        const auto it=saved_edits_.find(current.file_id);
        if(it==saved_edits_.end())return {};
        const auto& saved=it->second;
        if(current.workspace_id!=saved.file.workspace_id ||
           current.content_sha256!=saved.file.content_sha256 ||
           current.content.size()!=saved.file.size ||
           edit_digest(old_text,new_text)!=saved.digest)return {};
        return saved.operation;
    }
    void advance() {
        for (const auto& [path, value] : pending_) remember(known_, value);
        pending_.clear();
    }
    std::optional<WorkspaceFingerprint> pending_read(const std::string& path) const {
        if(auto it=pending_.find(path);it!=pending_.end())return it->second;
        return {};
    }
    bool observed(const std::string& path) const {
        return known_.contains(path) || pending_.contains(path);
    }
    void verify(const WorkspaceSnapshot& current,
                const std::function<bool(const std::filesystem::path&)>& resolves_to_current = {}) const {
        const auto value = stamp(current);
        for (const auto* versions : {&known_, &pending_}) {
            bool matched = false;
            for (const auto& [path, prior] : *versions) {
                const bool same = same_file(prior, value);
                if (!same && path != current.path) continue;
                matched = true;
                if (!same || prior.content_sha256 != value.content_sha256 || prior.size != value.size)
                    throw ToolEditObservationStale("Edit target differs from the observed file");
            }
            // An editor may have replaced the inode and the model may use
            // another spelling. Check each batch separately so a pending
            // read of the replacement cannot mask an earlier observation.
            if (!matched && resolves_to_current) {
                for (const auto& [path, prior] : *versions)
                    if (prior.workspace_id == value.workspace_id && resolves_to_current(path))
                        throw ToolEditObservationStale("Observed file was replaced");
            }
        }
    }
};
struct PosixGitCheckout {
    std::string state,branch,revision,directory_id;
    bool operator==(const PosixGitCheckout&) const = default;
};

// POSIX file effects shared by the workspace browser and native tool owners.
// apply_plan requires the caller's durable edit claim, like WorkspaceTools.
class PosixWorkspaceFiles {
public:
    explicit PosixWorkspaceFiles(const std::string& root);
    ~PosixWorkspaceFiles();
    const std::string& identity() const;
    const std::string& root_path() const;
    PosixGitCheckout git_checkout(std::stop_token cancel = {}) const;
    std::optional<WorkspaceSnapshot> directory_instructions(const std::string& directory, std::stop_token cancel = {}) const;
    std::optional<WorkspaceSnapshot> root_instructions(std::stop_token cancel = {}) const;
    WorkspaceListing browse_files(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceSearch search_files(const std::string& query, const std::string& path = ".",
        std::size_t limit = 20, std::stop_token cancel = {}, std::string_view filename = {}) const;
    WorkspaceFile browse_file(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceSnapshot snapshot_file(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceSnapshot execute_creation(PersistenceService& store, const std::string& operation_id,
        const std::string& run_id, const std::string& path, const std::string& content,
        std::int64_t expires_unix_ms, std::stop_token cancel = {}, InstructionPrecondition guidance = {},
        const std::string& expected_parent = {}) const;
    void recover_interrupted_removals(PersistenceService& store) const;
    void execute_removal(PersistenceService& store,const std::string& patch,const std::string& run,
        const WorkspaceRemovalPlan& plan,std::int64_t expiry,std::stop_token cancel,InstructionPrecondition guidance={}) const;
    WorkspaceEditPlan plan_replacement(const std::string& path, const std::string& old_text,
        const std::string& new_text, std::size_t expected = 1, std::stop_token cancel = {},
        const PosixEditVersions* versions = nullptr) const;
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

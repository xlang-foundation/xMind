#pragma once
#include "agentflow/workspace_tools.hpp"
#include "agentflow/instruction_precondition.hpp"
#include <memory>
#include <map>
#include <filesystem>
#include <functional>

namespace agentflow {
class PersistenceService;
// Per run. Never store source bytes or trust a hash supplied by the model.
// A read in the same response as an edit cannot supersede the version used
// to generate that edit. Advance only when the next response is available.
class PosixEditVersions {
    using Versions = std::map<std::filesystem::path, WorkspaceFingerprint>;
    Versions known_, pending_;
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
    void advance() {
        for (const auto& [path, value] : pending_) remember(known_, value);
        pending_.clear();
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

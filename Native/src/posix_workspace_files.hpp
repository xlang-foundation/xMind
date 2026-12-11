#pragma once
#include "agentflow/workspace_tools.hpp"
#include <memory>

namespace agentflow {
// POSIX file effects shared by the workspace browser and native tool owners.
// apply_plan requires the caller's durable edit claim, like WorkspaceTools.
class PosixWorkspaceFiles {
public:
    explicit PosixWorkspaceFiles(const std::string& root);
    ~PosixWorkspaceFiles();
    const std::string& identity() const;
    const std::string& root_path() const;
    WorkspaceListing browse_files(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceFile browse_file(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceSnapshot snapshot_file(const std::string& path, std::stop_token cancel = {}) const;
    WorkspaceEditPlan plan_replacement(const std::string& path, const std::string& old_text,
        const std::string& new_text, std::size_t expected = 1, std::stop_token cancel = {}) const;
    WorkspaceSnapshot apply_plan(const WorkspaceEditPlan& plan, std::stop_token cancel = {}) const;
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

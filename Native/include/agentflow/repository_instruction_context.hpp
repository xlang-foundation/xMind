#pragma once
#include "agentflow/workspace_tools.hpp"
#include "agentflow/instruction_precondition.hpp"
#include "agentflow/skill_context.hpp"
#include <map>
#include <set>
namespace agentflow {
// Per-run model context. Discovery never grants an effect. A new/changed scope
// must reach the next provider request before a scoped tool can proceed.
class RepositoryInstructionContext {
public:
    RepositoryInstructionContext(WorkspaceTools& workspace,std::vector<WorkspaceSnapshot> root);
    std::string prepare(std::stop_token cancel={});
    std::string metadata() const;
    bool ready(const std::string& directory,std::stop_token cancel={});
    // Queue an explicitly discovered scope even when skill delivery is pending.
    // This never marks guidance delivered or authorizes a requested effect.
    void request_scope(const std::string& directory,std::stop_token cancel={});
    InstructionPrecondition precondition(const std::string& directory);
    SkillContext& skills(){return skills_;}
    std::string activate_skill(const std::string& arguments,std::size_t base_instruction_bytes,std::stop_token cancel={});
    static std::string file_directory(const std::string& path);
private:
    using Scopes=std::map<std::string,std::vector<WorkspaceSnapshot>>;
    static std::string render(const Scopes& scopes);
    void queue_scope(const std::string& directory,std::vector<WorkspaceSnapshot> files,std::stop_token cancel);
    WorkspaceTools& workspace_;
    SkillContext skills_;
    Scopes delivered_,requested_;
    // Keep explicit replacements visible even after a child drops its own rules.
    std::set<std::string> published_scopes_;
};
}

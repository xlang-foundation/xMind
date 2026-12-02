#pragma once
#include "agentflow/agent_worker_read_host.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/context_manager.hpp"
#include "agentflow/model_provider.hpp"
#include <mutex>
#include <string_view>
#include "agentflow/instruction_precondition.hpp"

namespace agentflow {
class RepositoryInstructionContext;
struct AgentWorkerPlanningServices;
struct AgentWorkerContextPolicy {ContextRuntimePolicy runtime;ContextBinding binding;};
inline bool is_agent_worker_primary_file_tool(std::string_view name){
    return name=="read_file"||name=="list_files"||name=="search_files"||name=="find_files"||name=="glob_files"||
           name=="edit_file"||name=="create_file"||name=="apply_patch";
}
struct AgentWorkerCompactInputRecovery {
    std::string instructions;
    ModelToolDefinition process_tool;
};
struct AgentWorkerReadRequestPolicy {
    std::string instructions;
    // An empty catalogue captures an agent's explicit tools: [] policy. It
    // must remain empty; it never selects the backend's default capabilities.
    std::vector<ModelToolDefinition> tools;
    bool include_usage=false;
    std::optional<std::int64_t> max_output_tokens;
    std::string instruction_suffix;
    // Backend-only canonical session history owner and captured provider route.
    std::optional<ProviderHistoryOwner> history_owner;
    std::optional<ChatProviderConfig> history_provider;
    std::optional<AgentWorkerContextPolicy> context;
    std::shared_ptr<AgentWorkerPlanningServices> planning;
    // Backend-only child context budget; never supplied by the worker.
    std::shared_ptr<RootExecutionBudget> context_budget;
    // Backend-only orchestration. The worker supplies no assistant or result.
    std::function<AgentReadToolResult(const AgentWorkspaceInvocation&,const std::string&,std::stop_token)> delegation;
    bool show_execution_budget=false; // Backend-owned coding advisory only.
    bool single_primary_workspace_tools=false; // Model catalogue only, independent of native folder authority.
    bool observed_line_edits=false; // Fresh ordinary uncounted coding owner only.
    bool native_process_failure_feedback=false; // Set by the coding owner after resolving callable names.
    bool native_missing_path_feedback=false; // Native read_file and list_files only.
    std::optional<ModelToolDefinition> compact_process_tool; // Model view for an explicit native read/edit/run catalogue.
    std::optional<AgentWorkerCompactInputRecovery> compact_input_recovery;
};
// Backend-owned ordinary read context. Preparing a request works on copies of
// real native guidance state. Only admission of a claimed, exact model request
// updates delivered state; a preview never makes a scoped read ready.
class AgentWorkerReadContext final:public AgentReadToolHost {
public:
    AgentWorkerReadContext(AgentRunJournal&,PersistenceService&,AgentWorkerLeaseSpec,
        AgentReadToolOwnerContext,AgentWorkerReadRequestPolicy,std::stop_token owner_cancel={});
    ~AgentWorkerReadContext();
    ModelRequest prepare(std::stop_token={});
    void admit(const std::string& attempt,const ModelRequest&,std::stop_token={},const ModelRequest* full_window=nullptr);
    AgentReadToolResult invoke(const AgentWorkspaceInvocation&,std::stop_token={})override;
    InstructionPrecondition planning_guidance(const std::string&,std::stop_token={});
    const AgentWorkerLeaseSpec& lease()const noexcept{return lease_;}
private:
    friend class AgentWorkerCodingContext;
    struct Preview;
    Preview preview(std::stop_token,std::optional<std::uint32_t> proposed_chat_limit={},bool propose_compact=false);
    ModelRequest prepare(std::stop_token,std::optional<std::uint32_t> proposed_chat_limit,bool propose_compact=false);
    void check(std::stop_token);
    void remember_continued_read(const AgentWorkspaceInvocation&,const AgentReadToolResult&);
    PersistenceService& store_;
    AgentWorkerLeaseSpec lease_;
    AgentReadToolOwnerContext owner_;
    AgentWorkerReadRequestPolicy policy_;
    std::stop_token owner_cancel_;
    std::vector<std::unique_ptr<RepositoryInstructionContext>> contexts_;
    std::unique_ptr<AgentWorkerReadHost> native_;
    std::string admitted_attempt_;
    std::vector<NativeModelReadPage> admitted_read_pages_;
    std::vector<NativeModelReadPage> delivered_read_pages_;
    std::vector<NativeModelTestOutline> delivered_test_outlines_;
    std::vector<NativeModelReadContinuation> continued_read_pages_;
    std::string recovered_literal_read_call_id_;
    std::string prepared_budget_advisory_;
    std::optional<std::uint32_t> recovered_chat_input_limit_;
    bool compact_chat_input_recovered_=false;
    std::size_t inspection_calls_completed_=0;
    bool paging_progress_advised_=false;
    std::mutex mutex_;
};
}

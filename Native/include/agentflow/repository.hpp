#pragma once
#include "agentflow/records.hpp"
#include "agentflow/secret_protection.hpp"
#include "agentflow/operation.hpp"
#include "agentflow/delegation_records.hpp"
#include "agentflow/dynamic_plan_records.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/graph_context_records.hpp"
#include "agentflow/skill_records.hpp"
#include "agentflow/agent_definition_records.hpp"
#include "agentflow/session_model_records.hpp"
#include "agentflow/session_goal_records.hpp"
#include "agentflow/backend_owner.hpp"
#include "agentflow/mcp_oauth_refresh_records.hpp"
#include "agentflow/mcp_input_records.hpp"
#include "agentflow/workspace_tools.hpp"
#include "agentflow/agent_worker_records.hpp"
#include <memory>
#include <functional>
#include <vector>
#include <optional>

namespace agentflow {
class BackendLease;
class GraphPlan;
struct RootRunRecord {Run run;std::optional<std::int64_t> status_ms;std::int64_t status_sequence;};
struct RootRunPage {std::vector<RootRunRecord> entries;std::int64_t total,watermark;bool more;};
struct StatusTimeUnavailable : std::runtime_error {using std::runtime_error::runtime_error;};
struct CredentialMetadata {
    std::string scope,id,purpose,label;
    std::int64_t revision;
};
struct ResolvedCredential {CredentialMetadata metadata;SecretBytes secret;};
struct McpOAuthRefreshClaim {McpOAuthRefreshRecord record;std::optional<ResolvedCredential> grant;};
struct RejectedModelTiming {
    std::int64_t elapsed_ms;
    std::optional<std::int64_t> first_token_ms;
};
// Target repository: C++ contracts, all database operations through xlang3.
// Construct/use/destroy on the persistence thread. No direct SQLite linkage.
class Repository {
public:
    Repository(const std::string& database,const std::vector<std::string>& import_roots,
        const BackendLease* startup_lease=nullptr,const BackendOwnerBootstrap* bootstrap=nullptr,
        const std::string& startup_generation={},const LegacyOwnerBootstrap* legacy=nullptr);
    ~Repository();
    void relocate(BackendLease&,std::string destination,const std::function<bool()>& commit);
    Repository(const Repository&)=delete;
    Repository& operator=(const Repository&)=delete;
    // Native owner control; each mutation verifies the actual exclusive lease.
    BackendOwnerState open_backend_owner(const BackendLease&,const std::string& generation,const BackendOwnerBootstrap* bootstrap=nullptr);
    BackendOwnerState backend_owner();
    BackendOwnerState quiesce_backend_owner(const BackendLease&,const BackendOwnerPrecondition&,const std::string& receipt);
    BackendOwnerState resume_backend_owner(const BackendLease&,const BackendOwnerReceipt&);
    BackendOwnerState request_backend_retirement(const BackendLease&,const BackendOwnerReceipt&,std::optional<BackendOwnerTarget> target={});
    BackendOwnerState activate_backend_replacement(const BackendLease&,const BackendOwnerReceipt&,const BackendOwnerTarget&);
    Session create_session(const std::string& id,const std::string& title);
    SessionGoal session_goal(const std::string& session,std::int64_t revision=0);
    GoalChange revise_goal(const std::string& session,std::int64_t expected,
                           const std::string& objective,const std::vector<std::string>& criteria);
    SessionGoal accept_goal(const std::string& session,std::int64_t expected,
                            const std::string& root,const std::vector<std::string>& evidence);
    Session import_session(const std::string& id,const std::string& title,const std::vector<Message>& messages,std::optional<AgentDefinition> agent={});
    SessionArchive export_session(const std::string& id);
    Session fork_session(const std::string& id,const std::string& source_id,std::optional<std::int64_t> before_sequence={});
    Session rename_session(const std::string& id,const std::string& title,const std::string& expected_title);
    Session session(const std::string& id);
    std::vector<Session> sessions();
    std::optional<std::string> continuation_session();
    void delete_session(const std::string& id);
    Run create_run(const std::string& id,const std::string& session_id);
    std::optional<Run> incoming_message(const std::string& message,const std::string& context,const std::string& identity,const std::string& content);
    Run start_incoming_message(const std::string& id,const std::string& context,const std::string& message,const std::string& prompt_json,const std::string& identity,std::optional<RootBudgetSpec> budget={},std::optional<DynamicPlanCapabilities> dynamic={});
    std::optional<Run> a2a_continuation(const std::string& message,const std::string& task,const std::string& context,const std::string& identity,const std::string& content,const std::string& payload);
    Run continue_a2a_message(const std::string& task,const DynamicHumanInputSpec& answer,const std::string& message,const std::string& context,const std::string& identity,const std::string& content,const std::string& payload);
    std::optional<std::vector<Message>> task_history(const std::string& id);
    std::optional<std::string> incoming_message_payload(const std::string& run_id,const std::string& message_id={});
    Run start_prompt_run(const std::string& id,const std::string& session_id,const std::string& prompt_json,std::optional<RootBudgetSpec> budget={},std::optional<DynamicPlanCapabilities> dynamic={},const std::string& inbox_id={},std::int64_t inbox_workspace_revision=0);
    DynamicPlanCapabilities dynamic_capabilities(const std::string& root);
    DynamicPlanCapabilities finalize_dynamic_capabilities(const std::string& root,const std::string& backend_identity,const std::string& catalogue_json,const std::vector<DynamicPresetCapability>& presets);
    DynamicPlanRecord dynamic_plan(const std::string& plan);
    std::optional<DynamicPlanRecord> dynamic_plan_for_root(const std::string& root);
    std::optional<DynamicPlanRecord> dynamic_plan_for_owner(const std::string& owner);
    std::vector<DynamicPlanRecord> dynamic_plans_for_root(const std::string& root);
    DynamicPlanCallRecord dynamic_plan_call(const std::string& call);
    // Backend-only call records contain exact private provider receipts.
    // HTTP/CLI observation must project a fixed public field whitelist.
    std::vector<DynamicPlanCallRecord> dynamic_plan_calls(const std::string& root);
    std::vector<DynamicPlanRevisionRecord> dynamic_plan_revisions(const std::string& plan);
    DynamicPlanRevisionRecord dynamic_plan_revision(const std::string& plan,std::int64_t revision);
    DynamicPlanCallRecord accept_dynamic_plan_change(const DynamicPlanChangeSpec& spec);
    DynamicFrontierClaim admit_dynamic_frontier(const DynamicFrontierSpec& spec);
    DynamicNodeRecord settle_dynamic_child(const std::string& child);
    DynamicPlanStepResult settle_dynamic_plan_step(const std::string& call);
    DynamicHumanRequest publish_dynamic_human(const DynamicHumanRequestSpec& spec);
    DynamicHumanRequest dynamic_human_request(const std::string& plan,const std::string& request);
    std::vector<DynamicHumanRequest> dynamic_human_requests(const std::string& plan);
    DynamicHumanRequest input_dynamic_human(const DynamicHumanInputSpec& spec);
    DynamicHumanRequest expire_dynamic_human(const std::string& plan,const std::string& request);
    DynamicBudgetSegment open_dynamic_budget_segment(const DynamicSegmentSpec& spec);
    DynamicBudgetSegment dynamic_budget_segment(const std::string& root);
    DynamicPauseBinding dynamic_owner_pause(const std::string& root);
    std::optional<ContextPausePin> dynamic_context_pause(const std::string& root);
    Run suspend_dynamic_owner(const DynamicPauseSpec& spec);
    DynamicResumeRecord resume_dynamic_owner(const DynamicResumeSpec& spec);
    void commit_dynamic_tool_turn(const std::string& root,const std::string& call);
    void record_rejected_dynamic_tool_turn(const std::string& root,const std::string& origin_attempt_id,const std::string& actual_assistant_json,const std::string& safe_code);
    ModelCallReservation reserve_dynamic_continuation(const std::string& call,const std::string& attempt,const AgentWorkerLeaseSpec* worker=nullptr);
    Run retire_dynamic_owner(const std::string& root,RunState terminal_state,const std::string& reason_json,const std::string& segment_id={},std::int64_t measured_active_elapsed_ms=0,const AgentWorkerLeaseSpec* worker=nullptr);
    Run complete_dynamic_owner(const std::string& root,const std::string& assistant_json,const std::string& segment_id,std::int64_t measured_active_elapsed_ms,const AgentWorkerLeaseSpec* worker=nullptr,const std::string& worker_attempt={});
    RootBudgetRecord root_budget(const std::string& id);
    ModelCallReservation reserve_model_call(const std::string& root,const std::string& owner,const std::string& attempt,ModelCallRole role,const AgentWorkerLeaseSpec* worker=nullptr);
    ModelCallReservation start_model_call(const std::string& root,const std::string& owner,const std::string& attempt,const AgentWorkerLeaseSpec* worker=nullptr);
    ModelCallReservation finish_model_call(const std::string& root,const std::string& owner,const std::string& attempt,std::optional<std::string> actual_assistant_json={},const AgentWorkerLeaseSpec* worker=nullptr,
        std::optional<RejectedModelTiming> rejected={});
    ContextSnapshot context_snapshot(const ContextScope& scope,const ContextBinding& binding,ContextReadBound bound={});
    ContextStatusObservation context_status_observation(const ContextScope& scope,const ContextBinding& binding);
    std::vector<ContextGroupPayload> context_group_payloads(const ContextSnapshot& snapshot,const std::vector<std::int64_t>& ordinals,ContextReadBound bound={});
    std::vector<ContextHistoryPayload> context_history_payloads(const ContextSnapshot& snapshot,const std::vector<std::int64_t>& ordinals,ContextReadBound bound={});
    void record_context_history_replay(const ContextHistoryReplaySpec& spec);
    ProviderHistorySnapshot provider_history(const ProviderHistoryOwner& owner,const ProviderHistorySelection& selection={});
    void record_provider_history_replay(const ProviderHistoryReplaySpec& spec);
    std::optional<ContextProjection> context_projection(const ContextScope& scope,const ContextBinding& binding,ContextReadBound bound={});
    ContextStepReservation begin_context_compaction(const ContextCompactionSpec& spec);
    ContextStepReservation start_context_compaction(const std::string& id,const std::string& maintenance_attempt);
    ContextProjection record_context_compaction_response(const ContextCompactionCommit& result);
    ContextProjection commit_context_compaction(const ContextCompactionCommit& result);
    void retire_context_compaction(const ContextCompactionFailure& failure);
    ContextManualRequest request_context_compaction(const ContextManualRequestSpec& spec);
    ContextManualRequest context_manual_request(const std::string& id,const ContextBinding& binding,std::optional<ContextScope> expected_scope={});
    std::optional<ContextManualRequest> context_current_manual_request(const ContextScope& scope,const ContextBinding& binding);
    ContextManualRequest retire_context_request(const std::string& id,const ContextBinding& binding,ContextFailureCode code);
    IdleContextOwnerRecord claim_idle_context_owner(const IdleContextOwnerSpec& spec);
    IdleContextOwnerRecord idle_context_owner(const std::string& id);
    void retire_idle_context_owner(const std::string& id,ContextFailureCode code,std::int64_t measured_elapsed_ms);
    ContextMeasureReservation begin_context_measure(const ContextMeasureRequestSpec& spec);
    ContextMeasureReservation start_context_measure(const std::string& id);
    void finish_context_measure(const ContextInputMeasure& measure);
    void retire_context_measure(const std::string& id,ContextFailureCode code,std::int64_t elapsed_ms);
    InferenceStepRecord reserve_inference_step(const InferenceStepSpec& spec);
    InferenceStepRecord inference_step(const std::string& id);
    InferenceStepRecord finish_inference_attempt(const InferenceAttemptResult& result);
    InferenceStepRecord reserve_inference_rebuild(const InferenceRebuildSpec& spec);
    DelegationBatchRecord accept_delegation_batch(const DelegationBatchSpec& spec);
    DelegationBatchRecord delegation_batch(const std::string& id);
    std::vector<DelegationBatchRecord> delegation_batches(const std::string& parent);
    DelegationTaskRecord settle_delegation_child(const std::string& child);
    DelegationBatchRecord settle_delegation_batch(const std::string& id);
    ChildAdmissionRecord child_admission(const std::string& child);
    std::vector<OwnedChildRecord> owned_children(const std::string& parent);
    std::vector<Message> owned_child_history(const std::string& parent,const std::string& child);
    std::vector<Event> tree_events(const std::string& parent,std::int64_t after=0,std::size_t count=256);
    Run start_graph_run(const std::string& id,const std::string& session_id,const std::string& graph_id,std::int64_t revision,const GraphPlan& plan,const std::string& prompt_json,std::optional<RootBudgetSpec> budget={},std::optional<GraphContextSpec> context={},std::optional<WorkspaceMembershipSnapshot> membership={});
    GraphContextOwnerRecord graph_context_owner(const std::string& root);
    GraphContextOpenRecord open_graph_context_owner(const GraphContextOpenSpec& spec);
    GraphContextOpenRecord resume_graph_context_owner(const GraphContextOpenSpec& spec);
    GraphRootRecord suspend_graph_context_owner(const GraphContextBoundarySpec& spec);
    Run complete_graph_context_owner(const GraphContextBoundarySpec& spec,const std::string& actual_join_json);
    Run retire_graph_context_owner(const std::string& root,RunState terminal,const std::string& reason_json,const std::string& segment_id={},std::int64_t measured_elapsed_ms=0);
    GraphRootRecord graph_run(const std::string& id);
    // Backend metadata admission only. Derives the child from the parent's
    // immutable binding; does not launch execution or create a session root.
    GraphRootRecord start_graph_invocation(const std::string& id,const std::string& parent_id,const std::string& node_id,std::int64_t expected_checkpoint_revision);
    Run start_graph_child(const std::string& id,const std::string& parent_id,const std::string& node_id,const std::string& prompt_json,std::int64_t expected_checkpoint_revision=0);
    GraphRootRecord settle_graph_child(const std::string& child_id,std::int64_t expected_checkpoint_revision=0);
    GraphRootRecord start_graph_human(const std::string& id,const std::string& node_id,std::int64_t expected_checkpoint_revision);
    GraphRootRecord input_graph_tree_human(const std::string& root_id,const std::string& owner_id,const std::string& node_id,const std::string& input_json,const std::string& actor,std::int64_t expected_root_revision,std::int64_t expected_owner_revision);
    GraphRootRecord input_graph_human(const std::string& id,const std::string& node_id,const std::string& input_json,const std::string& actor,std::int64_t expected_checkpoint_revision);
    GraphRootRecord skip_graph_node(const std::string& id,const std::string& node_id,std::int64_t expected_checkpoint_revision);
    Run retire_graph_run(const std::string& id,RunState terminal_state,const std::string& reason_json);
    std::vector<Run> children(const std::string& parent_id);
    std::vector<Message> run_history(const std::string& id);
    std::vector<Event> graph_events(const std::string& id,std::int64_t after=0);
    void append_user_message(const std::string& session_id,const std::string& json);
    SkillSelections initialize_run_skills(const std::string& run_id,const std::string& workspace_id);
    SkillSelections run_skills(const std::string& run_id);
    SessionSkillState session_skills(const std::string& session_id,const std::string& workspace_id);
    SessionSkillState replace_session_skills(const std::string& session_id,const SkillSelections& selections,std::int64_t expected_revision);
    SessionAgentState session_agent(const std::string& session_id);
    SessionAgentState replace_session_agent(const std::string& session_id,std::optional<AgentDefinition> selected,std::int64_t expected_revision);
    std::vector<SessionAgentEvent> session_agent_events(const std::string& session_id,std::int64_t after,std::size_t count);
    SessionModelState session_model(const std::string& session_id);
    SessionModelState replace_session_model(const std::string& session_id,std::optional<SessionModelSelection> selected,std::int64_t expected_revision);
    void record_tool_turn(const std::string& run_id,const std::string& assistant_json,const std::vector<std::string>& tool_json,const std::optional<SkillSelections>& skills={});
    Run complete_run(const std::string& run_id,const std::string& assistant_json,const AgentWorkerLeaseSpec* worker=nullptr,const std::string& worker_attempt={});
    Run run(const std::string& id);
    std::vector<Run> runs(const std::string& session_id);
    RootRunPage list_root_runs(const std::string& context,const std::string& state,std::optional<std::int64_t> since,std::size_t count,
        std::int64_t watermark=0,std::optional<std::int64_t> cursor_ms={},std::int64_t cursor_sequence=0);
    Run transition(const std::string& id,RunState expected,RunState next,const std::string& json="{}",const AgentWorkerLeaseSpec* worker=nullptr);
    Event append_event(const std::string& id,const std::string& kind,const std::string& json);
    bool append_a2a_task_event(const std::string& run_id,const std::string& operation_id,const std::string& json);
    std::vector<Event> events(const std::string& id,std::int64_t after=0);
    std::optional<std::string> latest_a2a_event_id(const std::string& run_id,const std::string& operation_id);
    std::vector<Event> event_batch(const std::string& id,std::int64_t after,std::size_t count,bool response_times=false,bool diagnostics=false);
    ProcessOutputArtifact begin_process_output(const std::string& operation_id,const std::string& run_id);
    ProcessOutputArtifact append_process_output(const std::string& operation_id,const std::string& run_id,bool stderr_channel,const std::string& bytes);
    ProcessOutputArtifact finish_process_output(const std::string& operation_id,const std::string& run_id,bool complete);
    ProcessOutputPage read_process_output(const std::string& operation_id,const std::string& channel,std::uint64_t offset,std::size_t limit);
    void append_message(const std::string& id,const std::string& role,const std::string& json);
    SessionInboxItem enqueue_session_input(const std::string& id,const std::string& session_id,const std::string& content,const std::string& files_json="[]",const std::string& workspace_id={},std::int64_t workspace_revision=0);
    std::vector<std::string> queued_session_ids();
    std::optional<SessionInboxItem> recovering_input(const std::string& session);
    void begin_inbox_dispatch(const std::string& run);
    bool retire_recovering_input(const std::string& run,bool cancelled);
    std::vector<SessionInboxItem> session_inbox(const std::string& session_id,const std::string& input_id={});
    std::vector<SessionInboxItem> inbox_receipt_context(const std::string& session_id,const std::string& input_id);
    SessionInboxItem claimed_input(const std::string& session,const std::string& id);
    void cancel_session_input(const std::string& session_id,const std::string& input_id);
    Message message(const std::string& id,std::int64_t sequence);
    std::vector<Message> history(const std::string& id);
    MessagePage history_page(const std::string& id,std::optional<std::int64_t> before_sequence,std::size_t count);
    void put_information(const std::string& category,const std::string& id,const std::string& json);
    // Trusted backend dispatcher only; these are deliberately absent from the
    // worker journal port. Each mutation validates and commits atomically.
    AgentWorkerLeaseRecord admit_agent_worker(const AgentWorkerLeaseSpec&);
    AgentWorkerLeaseRecord agent_worker_lease(const std::string& generation);
    void validate_agent_worker_model_window(const AgentWorkerLeaseSpec&);
    AgentWorkerJournalValue read_agent_worker_journal(const AgentWorkerLeaseSpec&,const AgentWorkerJournalRead&);
    Event record_agent_worker_model_event(const AgentWorkerModelClaimSpec&,const std::string& kind,const std::string& json);
    Event agent_worker_model_event(const AgentWorkerLeaseSpec&,const std::string& attempt,std::int64_t ordinal,const std::string& kind,const std::string& json);
    AgentWorkerLeaseRecord retire_agent_worker(const std::string& generation,const std::string& reason);
    Run paused_agent_worker(const AgentWorkerLeaseSpec&,const std::string& segment);
    Run retire_paused_agent_worker(const AgentWorkerLeaseSpec&,const std::string& segment);
    // Backend supervisor only, after physical work has drained. No execution authority.
    Run terminate_agent_worker(const AgentWorkerLeaseSpec&,RunState outcome,const std::string& reason);
    AgentWorkerPlanningClaimRecord claim_agent_worker_planning(const AgentWorkerLeaseSpec&,const std::string& attempt,const std::string& call);
    AgentWorkerPlanningClaimRecord agent_worker_planning_claim(const std::string& root,const std::string& attempt);
    AgentWorkerPlanningClaimRecord adopt_agent_worker_planning(const AgentWorkerLeaseSpec&,const std::string& call);
    std::string commit_agent_worker_plan_inspection(const AgentWorkerLeaseSpec&,const std::string& attempt);
    AgentWorkerModelClaimRecord claim_agent_worker_model(const AgentWorkerModelClaimSpec&);
    AgentWorkerModelClaimRecord interrupt_agent_worker_model(const AgentWorkerModelClaimSpec&,
        AgentWorkerModelFailure=AgentWorkerModelFailure::unknown,std::optional<TransportTimeoutDetails> timeout={},
        std::optional<ProviderInputLimitDetails> input_limit={},std::optional<ProviderAvailability> availability={});
    AgentWorkerModelClaimRecord agent_worker_model_claim(const std::string& root,const std::string& attempt);
    AgentWorkerModelClaimRecord record_agent_worker_model_response(const AgentWorkerModelClaimSpec&,const std::string& actual_response_json,const std::string& actual_assistant_json={});
    AgentWorkerReadClaimRecord claim_agent_worker_read(const AgentWorkerLeaseSpec&,const AgentWorkspaceInvocation&);
    AgentWorkerReadClaimRecord start_agent_worker_read(const AgentWorkerLeaseSpec&,const AgentWorkspaceInvocation&);
    AgentWorkerReadClaimRecord record_agent_worker_read_result(const AgentWorkerLeaseSpec&,const AgentWorkspaceInvocation&,bool success,const std::string& actual_output_json);
    AgentWorkerReadClaimRecord agent_worker_read_claim(const std::string& root,const std::string& attempt,const std::string& call);
    AgentWorkerFileClaimRecord claim_agent_worker_file(const AgentWorkerLeaseSpec&,const AgentFileToolInvocation&);
    AgentWorkerFileClaimRecord start_agent_worker_file(const AgentWorkerLeaseSpec&,const AgentFileToolInvocation&);
    AgentWorkerFileClaimRecord claim_agent_worker_file_effect(const AgentWorkerLeaseSpec&,const AgentFileToolInvocation&,const std::string& operation_id);
    AgentWorkerFileClaimRecord record_agent_worker_file_result(const AgentWorkerLeaseSpec&,const AgentFileToolInvocation&,bool success,const std::string& actual_output_json);
    AgentWorkerFileClaimRecord agent_worker_file_claim(const std::string& root,const std::string& attempt,const std::string& call);
    AgentWorkerProcessClaimRecord claim_agent_worker_process(const AgentWorkerLeaseSpec&,const AgentProcessToolInvocation&);
    AgentWorkerProcessClaimRecord start_agent_worker_process(const AgentWorkerLeaseSpec&,const AgentProcessToolInvocation&);
    AgentWorkerProcessClaimRecord claim_agent_worker_process_effect(const AgentWorkerLeaseSpec&,const AgentProcessToolInvocation&,const std::string& operation_id);
    AgentWorkerProcessClaimRecord record_agent_worker_process_result(const AgentWorkerLeaseSpec&,const AgentProcessToolInvocation&,bool success,const std::string& actual_output_json);
    AgentWorkerProcessClaimRecord agent_worker_process_claim(const std::string& root,const std::string& attempt,const std::string& call);
    AgentWorkerRemoteClaimRecord claim_agent_worker_remote(const AgentWorkerLeaseSpec&,const AgentRemoteToolInvocation&);
    void admit_agent_worker_callable_catalogue(const AgentWorkerLeaseSpec&,const std::vector<ModelToolDefinition>&);
    AgentWorkerCallableClaimRecord claim_agent_worker_callable(const AgentWorkerLeaseSpec&,const AgentCallableInvocation&);
    AgentWorkerRemoteClaimRecord start_agent_worker_remote(const AgentWorkerLeaseSpec&,const AgentRemoteToolInvocation&);
    AgentWorkerCallableClaimRecord start_agent_worker_callable(const AgentWorkerLeaseSpec&,const AgentCallableInvocation&);
    AgentWorkerRemoteClaimRecord claim_agent_worker_remote_effect(const AgentWorkerLeaseSpec&,const AgentRemoteToolInvocation&,const std::string& operation_id);
    AgentWorkerCallableClaimRecord claim_agent_worker_callable_effect(const AgentWorkerLeaseSpec&,const AgentCallableInvocation&,const std::string& operation_id);
    AgentWorkerRemoteClaimRecord record_agent_worker_remote_result(const AgentWorkerLeaseSpec&,const AgentRemoteToolInvocation&,bool success,const std::string& actual_output_json);
    AgentWorkerCallableClaimRecord record_agent_worker_callable_result(const AgentWorkerLeaseSpec&,const AgentCallableInvocation&,bool success,const std::string& actual_output_json);
    AgentWorkerRemoteClaimRecord agent_worker_remote_claim(const std::string& root,const std::string& attempt,const std::string& call);
    AgentWorkerCallableClaimRecord agent_worker_callable_claim(const std::string& root,const std::string& attempt,const std::string& call);
    AgentWorkerToolTurnRecord commit_agent_worker_read_turn(const AgentWorkerLeaseSpec&,const std::string& attempt);
    // Backend coding admission only; results come from captured read/file claims.
    AgentWorkerToolTurnRecord commit_agent_worker_workspace_turn(const AgentWorkerLeaseSpec&,const std::string& attempt);
    Event agent_worker_tool_event(const AgentWorkerLeaseSpec&,const std::string& attempt,std::int64_t ordinal,bool returned);
    Event agent_worker_workspace_tool_event(const AgentWorkerLeaseSpec&,const std::string& attempt,std::int64_t ordinal,bool returned);
    // Exact durable compare-and-swap; null expected means create only if absent.
    void compare_information(const std::string& category,const std::string& id,const std::string& json,const std::optional<std::string>& expected);
    std::string information(const std::string& category,const std::string& id);
    // Effect journal and one-operation permissions. Backend callers authorize
    // controller access before deciding; only an owning executor claims/finishes.
    SessionAccessMode session_access(const std::string& session,const std::string& workspace);
    SessionAccessMode set_session_access(const std::string& session,const std::string& workspace,const std::string& mode,std::int64_t expected_revision);
    Operation request_operation(const std::string& id,const OperationSpec& spec,std::int64_t expires_unix_ms);
    Operation operation(const std::string& id);
    std::vector<Operation> operations(const std::string& run_id);
    // Pending controller requests aggregated over every run owned by a session.
    std::vector<Operation> pending_operations_for_session(const std::string& session_id);
    // Actor is derived from the backend's authenticated controller context.
    Operation decide_operation(const std::string& id,OperationDecision decision,const std::string& actor);
    Operation decide_permission_operation(const std::string& id,const std::string& actor,const OperationGrantPublication& grant);
    Operation claim_operation(const std::string& id,const OperationSpec& actual);
    Operation cancel_operation(const std::string& id,const OperationSpec& actual);
    Operation expire_operation(const std::string& id);
    Operation finish_operation(const std::string& id,OperationState outcome,const std::string& result_json);
    McpInputRequest publish_mcp_input_request(const McpInputRequestSpec& spec);
    McpInputRequest mcp_input_request(const std::string& id);
    std::vector<McpInputRequest> mcp_input_requests(const std::string& run_id);
    McpInputRequest answer_mcp_input_request(const std::string& run_id,const std::string& id,const std::string& response_json,const std::string& actor);
    McpInputRequest retire_mcp_input_request(const std::string& id,const std::string& reason);
    // Explicitly releases a retired, fully captured run_process quarantine.
    // The operator note is durable audit data; this never claims the command
    // had no side effects or retries it.
    Operation reconcile_interrupted_process(const std::string& id,const std::string& actor,const std::string& note);
    Operation acknowledge_lost_process(const std::string& id,const std::string& actor,const std::string& note,const std::string& run_id);
    // Operator acknowledgment of an intact, correlated MCP error reply only.
    // Lost replies and other unknown effects remain quarantined; never replay.
    Operation reconcile_retired_xlang_worker(const std::string& id,const std::string& actor,const std::string& note);
    Operation reconcile_acknowledged_mcp_error(const std::string& id,const std::string& actor,const std::string& note,bool browser_review=false);
    // Backend-internal operations. Service must authorize scope before calling.
    // expected_revision=0 creates; positive revisions rotate with stale-write rejection.
    // Deleted identities are retired permanently to prevent stale-reference reuse.
    CredentialMetadata put_credential(const std::string& scope,const std::string& id,
        const std::string& purpose,const std::string& label,const SecretBytes& secret,
        std::int64_t expected_revision);
    std::vector<CredentialMetadata> credentials(const std::string& scope);
    SecretBytes resolve_credential(const std::string& scope,const std::string& id,
        const std::string& purpose);
    ResolvedCredential resolve_credential_snapshot(const std::string& scope,const std::string& id,
        const std::string& purpose);
    void delete_credential(const std::string& scope,const std::string& id,std::int64_t expected_revision);
    // Typed connector ownership. Only a new claim returns the private snapshot;
    // duplicate requests observe their receipt and never receive a retry right.
    McpOAuthRefreshClaim claim_mcp_oauth_refresh(const McpOAuthRefreshSpec&);
    McpOAuthRefreshRecord mcp_oauth_refresh(const std::string& request_id);
    McpOAuthRefreshRecord dispatch_mcp_oauth_refresh(const std::string& request_id,const std::string& generation);
    McpOAuthRefreshRecord abandon_mcp_oauth_refresh(const std::string& request_id,const std::string& generation);
    McpOAuthRefreshRecord publish_mcp_oauth_refresh(const std::string& request_id,const std::string& generation,const SecretBytes& complete_grant);
    std::size_t recover_interrupted(const BackendLease& owner,std::vector<std::string>* interrupted_removals=nullptr);
    void record_removal_rollback(const std::string& id,const std::string& workspace);
private:
    DynamicNodeRecord settle_dynamic_child_owned(const std::string& child);
    Event agent_worker_tool_event_impl(const AgentWorkerLeaseSpec&,const std::string& attempt,std::int64_t ordinal,bool returned,bool allow_files);
    AgentWorkerToolTurnRecord commit_agent_worker_tool_turn(const AgentWorkerLeaseSpec&,const std::string& attempt,bool allow_files);
    struct Impl;
    Operation decide_operation_control(const std::string& id,OperationDecision decision,const std::string& actor,const OperationGrantPublication* grant);
    std::unique_ptr<Impl> impl_;
};
}

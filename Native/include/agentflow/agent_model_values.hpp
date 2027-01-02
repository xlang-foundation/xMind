#pragma once
#include "agentflow/model_provider.hpp"
#include <string_view>
namespace agentflow {
struct Message;
bool offer_inspection_findings(ModelRequest&);
void collect_inspection_findings(ModelCompletion&);
bool inspection_only_round(const ModelCompletion&);
inline constexpr std::size_t inspection_checkpoint_rounds=12;
// Both the runner and its model owner observe the same settled proposals.
// A review never replays a call or classifies user text.
class InspectionReview {
    std::size_t inspections_=0;
    bool closed_=false;
public:
    bool observe(const ModelRequest&,const ModelCompletion&);
};
bool pause_repeated_discovery(ModelRequest&,std::size_t inspection_rounds=0);
struct WorkspaceToolFolder;
// One shared history projection for the native loop and backend-owned windows.
ModelMessage model_message_from_history(const Message&);
// The coding owner verifies these are captured native tools before projecting them.
bool project_compact_native_coding_palette(ModelRequest&,const ModelToolDefinition& compact_process);
struct RepeatedFileReadProjection {
    std::size_t omitted_pairs=0;
    std::size_t feedback_observations=0;
    std::size_t omitted_directory_listings=0;
    std::size_t earlier_pages_bounded=0;
    std::size_t empty_read_references=0;
    std::size_t continued_read_pairs_omitted=0;
    bool paging_progress_ready=false;
    std::size_t earlier_test_outlines_retained=0;
};
struct NativeModelReadPage {
    std::string call_id, path, folder_id, source_binding, projected_result;
    std::size_t offset, next_offset;
    std::vector<std::size_t> truncated_lines;
};
struct NativeModelTestOutline {
    std::string call_id, source_binding, projected_result;
};
struct NativeModelReadContinuation {
    NativeModelReadPage page;
    std::string call_id, source_binding;
};
struct SmallChatHistoryScope {
    std::string_view workspace_id;
    std::int64_t workspace_revision;
    std::string_view native_read_primary_folder;
    bool native_process_offered=false;
    const std::vector<NativeModelReadContinuation>* continuations=nullptr;
    const std::vector<NativeModelReadPage>* earlier_pages=nullptr;
    std::vector<NativeModelReadPage>* offered_pages=nullptr;
    bool check_paging_progress=false;
    bool recovering_provider_input_limit=false;
    const std::vector<NativeModelTestOutline>* earlier_test_outlines=nullptr;
    std::vector<NativeModelTestOutline>* offered_test_outlines=nullptr;
};
// Shorten only closed read-only groups before the latest user message.
bool compact_prior_inspections(ModelRequest&);
// Project inspection and process observations for the model without changing
// stored results. Remap protected provider-message positions when supplied.
bool bound_historical_file_reads(ModelRequest&,std::vector<std::size_t>* protected_indices=nullptr,
                                 RepeatedFileReadProjection* repeated_reads=nullptr,bool compact_history=false,
                                 const SmallChatHistoryScope* small_chat=nullptr, bool bounded_coding_history=false);
struct RecoveredLiteralEditProjection {
    std::size_t prior_omitted_pairs=0;
    std::size_t current_omitted_pairs=0;
    explicit operator bool()const noexcept{return prior_omitted_pairs||current_omitted_pairs;}
};
// The native coding owner supplies the call ID of a successful recovery read.
RecoveredLiteralEditProjection reference_recovered_literal_edits(ModelRequest&,const std::string& recovery_read_call_id,
    std::vector<std::size_t>* protected_indices=nullptr);
// Called only for backend-owned native read_file and list_files results.
bool add_native_missing_path_feedback(ModelRequest&,std::string_view workspace_id,std::int64_t workspace_revision,
                                      const std::vector<std::size_t>& protected_indices={});
// The owner supplies the admitted folder roster, with the primary folder first.
bool add_native_attached_folder_feedback(ModelRequest&,const std::vector<WorkspaceToolFolder>&,
                                         const std::vector<std::size_t>& protected_indices={});
// Called only when the backend owns the native run_process binding.
bool add_native_process_failure_feedback(ModelRequest&,const std::vector<std::size_t>& protected_indices={});
std::string execution_budget_advisory(std::int64_t remaining_ms,std::size_t inspections);
// Owned native DTOs, not provider configuration or credential envelopes.
// Opaque provider strings/canonical windows retain exact supplied bytes.
std::string encode_agent_model_request(const ModelRequest&);
ModelRequest decode_agent_model_request(const std::string&);
std::string encode_agent_model_completion(const ModelCompletion&);
ModelCompletion decode_agent_model_completion(const std::string&);
std::string encode_agent_model_event(const ModelEvent&);
ModelEvent decode_agent_model_event(const std::string&);
// Shared native assistant rendering; timing/context are supplied by the owner.
std::string format_agent_model_assistant(const ModelCompletion&,const std::string& model,std::int64_t elapsed_ms,std::optional<std::int64_t> first_token_ms,const std::string& provider_context_json={});
}

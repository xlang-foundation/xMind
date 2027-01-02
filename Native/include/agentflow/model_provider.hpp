#pragma once
#include "agentflow/model_stream.hpp"
#include "agentflow/http_stream_transport.hpp"
#include "agentflow/responses_context.hpp"
#include <cstdint>
#include <map>
#include <optional>
#include <stdexcept>

namespace agentflow {
inline constexpr char cantorserve_chat_endpoint[]="https://serve.cantorai.com/v1/chat/completions";
class IncompatibleProviderHistory : public std::invalid_argument {
public:
    using std::invalid_argument::invalid_argument;
};
class ModelRequestCapacityExceeded : public std::invalid_argument {
public:
    using std::invalid_argument::invalid_argument;
};
enum class Capability {unknown,unsupported,supported};
enum class ProviderWire {chat_completions,responses,anthropic_messages,gemini_generate_content};
enum class ReasoningEffort {none,minimal,low,medium,high,xhigh,max};
enum class MessageRole {system,developer,user,assistant,tool};
struct ModelMessage {
    MessageRole role=MessageRole::user;
    std::string content;
    std::vector<ModelToolCall> tool_calls;
    std::string tool_call_id;
    std::string refusal;
    std::string provider_items_json="[]";
};
struct ModelToolDefinition {std::string name,description,input_schema_json;};
struct ModelRecoveryRead {
    std::string path;
    std::optional<std::string> folder_id;
};
struct ModelRequest {
    std::vector<ModelMessage> messages;
    std::vector<ModelToolDefinition> tools;
    bool include_usage=false;
    std::optional<std::int64_t> max_output_tokens;
    // Private validated provider-native context. The Responses adapter places
    // it after current trusted instructions and before original tail messages.
    std::optional<ResponsesCanonicalWindow> canonical_window;
    // Backend-owned, one-request restriction for a native coding recovery.
    std::optional<ModelRecoveryRead> recovery_read;
    // Ephemeral and never part of the persisted message history.
    std::string browser_jpeg;
    // In-memory draft for the CantorServe text adapter only. Never dispatch it.
    std::string unfinished_file;
    // Keep the text adapter for earlier tool history, even with no current tools.
    bool answer_only=false;
    // Ephemeral formatting hint only. Grants no tool or execution permission.
    bool retry_invalid_command=false;
    bool retry_invalid_edit=false;
    // Backend-observed indices for a single, approval-bound search selection.
    std::vector<int> browser_result_indices;
    // Ephemeral, allowlisted facts from a prior test receipt in this session.
    // May narrow read-only search choices. Never stored or used to grant permissions.
    std::string prior_test_diagnostic;
    std::string test_artifact_observation;
    // Set only by the model owner for standalone inference. Never persisted
    // or accepted from a tool, transcript or worker request.
    bool preserve_conversation_cache=false;
};
// Reject a provider completion that fails a backend-owned read restriction.
void validate_model_recovery_read(const ModelRequest&,const ModelCompletion&);
struct ChatProviderConfig {
    // Backend-selected endpoint and model. Gemini uses a versioned endpoint
    // base; its model resource is bound into the path by the native adapter.
    std::string endpoint,model;
    Capability tools=Capability::unknown,stream_usage=Capability::unknown,output_limit=Capability::unknown;
    std::chrono::milliseconds deadline{120000},idle_timeout{60000};
    ProviderWire wire=ProviderWire::chat_completions;
    Capability reasoning=Capability::unknown;
    std::optional<ReasoningEffort> reasoning_effort;
    // Explicit backend dialect; never inferred from an endpoint or model ID.
    ChatDialect chat_dialect=ChatDialect::openai;
    // Set per dispatch by the native coding owner. The admitted tools stay intact.
    bool omit_plan_revision=false;
    // Route-owned, exact model input limits used by native Chat projection.
    std::map<std::string,std::uint32_t> model_input_limits;
    std::function<void()> observe_body_activity;
    // Optional specialization of observe_body_activity for comment-only SSE reads.
    std::function<void()> observe_stream_comment;
    std::function<bool()> first_output_expired;
    bool document_after_empty_stream=false;
    // A first attempt with a complete response, not a correction or retry.
    bool complete_verification_reply=false;
    // Per-attempt wire projection only, never persisted in provider settings.
    bool retry_named_action=false;
    // Native text adapter only. Place a format clarification after a tool
    // receipt so the original system prompt and conversation stay reusable.
    bool retry_after_tool=false;
    // Owner-only hint for a budgeted review of an inspection-only answer.
    bool review_after_tool=false;
    std::optional<std::uint32_t> max_input_tokens() const {
        if(wire!=ProviderWire::chat_completions)return std::nullopt;
        const auto limit=model_input_limits.find(model);
        if(limit==model_input_limits.end())return std::nullopt;
        return limit->second;
    }
};
// Validate saved native provider receipts and make a per-request canonical
// projection when conversation history crosses provider wires. The persisted
// history is never modified.
ModelRequest project_provider_history(const ChatProviderConfig& target,const ModelRequest& request);
// Explicit request-only re-projection after native receipt provenance proves an
// authority change. Validate every source receipt; retain canonical conversation
// fields and omit only the selected old provider continuations. Never mutate the
// transcript or label old opaque state as belonging to the new authority.
ModelRequest reproject_authority_history(const ModelRequest&,const std::vector<std::size_t>& message_indices);
// Only active native owners may select these checked provider originals.
// This pure step validates their wire receipts and keeps canonical public data.
ModelRequest reproject_checked_provider_history(const ModelRequest&,const std::vector<std::size_t>& message_indices);
// Apply the selected wire's restrictions without inventing its private state.
ModelRequest reproject_checked_provider_history(const ChatProviderConfig&,const ModelRequest&,const std::vector<std::size_t>& message_indices);
std::string serialize_provider_history_projection(const ChatProviderConfig&,const ModelRequest&);
// Pure native request serialization; no model/provider availability is inferred.
std::string serialize_chat_request(const ChatProviderConfig& config,const ModelRequest& request);
// Mistral uses the Chat Completions shape with its documented max_tokens field.
std::string serialize_mistral_request(const ChatProviderConfig& config,const ModelRequest& request);
// Common field/correlation validation for the bounded Responses input window.
// Returns the common field representation, not a transport request.
std::string serialize_responses_request_fields(const ChatProviderConfig& config,const ModelRequest& request);
std::string serialize_responses_request(const ChatProviderConfig& config,const ModelRequest& request);
// Claude Messages request component; transport/routing enrollment is separate.
// Bounded provider default used when a saved profile chooses its model per session.
std::int64_t anthropic_default_output_tokens(const std::string& model);
std::string serialize_anthropic_request(const ChatProviderConfig& config,const ModelRequest& request);
// Transport-backed provider adapter. Credentials remain caller/backend owned.
// Available on Windows until other native transport implementations are added.
bool supports_empty_stream_recovery(const ChatProviderConfig&,const ModelRequest&);
bool prefer_complete_verification_reply(const ChatProviderConfig&,const ModelRequest&);
ModelCompletion complete_chat(const ChatProviderConfig& config,const ModelRequest& request,
    const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel={});
ModelCompletion complete_model(const ChatProviderConfig& config,const ModelRequest& request,
    const SecretBytes* bearer,ChatCompletionStream::Sink sink,std::stop_token cancel={});
}

#pragma once
#include "agentflow/agent_discovery_history.hpp"
#include "agentflow/agent_model_values.hpp"
#include "agentflow/agent_model_gateway.hpp"
#include "agentflow/agent_worker_records.hpp"
#include "agentflow/agent_worker_model_admission.hpp"
#include <mutex>
#include <functional>

namespace agentflow {
struct AgentWorkerModelOutcomeUnrecorded:std::runtime_error {using std::runtime_error::runtime_error;};
// An owner has durably rejected a no-output Chat request and prepared a smaller one.
struct AgentWorkerTimeoutRetry final:std::exception {};
struct AgentWorkerEmptyRetry final:std::exception {};
struct AgentWorkerChatInputRetry final:ProviderHttpError {
    AgentWorkerChatInputRetry():ProviderHttpError(400){code="context_length_exceeded";}
};
struct AgentWorkerModelPolicy {
    bool include_usage=false;
    std::optional<std::int64_t> max_output_tokens;
    std::string assistant_provider_context_json;
    // Backend-only pair. Preview does not mark guidance delivered. Admission
    // runs after the durable model claim and before actual gateway dispatch.
    std::function<ModelRequest(std::stop_token)> request_context;
    std::function<void(const std::string&,const ModelRequest&,std::stop_token)> admit_context;
    std::function<bool(const std::string&,const ModelRequest&,std::int64_t,std::stop_token)> reject_context;
    std::function<ModelRequest(const std::string&,const ModelRequest&,std::stop_token)> rebuild_context;
    bool project_plan_revision=false;
    std::function<std::optional<ModelRequest>(const std::string&,const ModelRequest&,const ProviderInputLimitDetails&,std::stop_token)> try_chat_input_recovery;
    std::function<void(const ModelRequest&,const ModelCompletion&)> validate_completion;
};
// Backend-only model authority. The child can supply an owned request and exact
// funded attempt, never provider configuration, credentials or a replacement
// tool catalogue. Streaming/response RPC encoding is a separate adapter.
class AgentWorkerModelHost {
public:
    AgentWorkerModelHost(PersistenceService&,AgentWorkerLeaseSpec,ChatProviderConfig,
        std::vector<ModelToolDefinition> admitted_tools,AgentWorkerModelPolicy,std::shared_ptr<AgentModelGateway>,
        std::chrono::steady_clock::time_point root_deadline,std::stop_token owner_cancel={});
    ModelCompletion complete(const std::string& attempt,const ModelRequest&,ChatCompletionStream::Sink,std::stop_token={});
    ModelRequest prepare_request(std::stop_token={});
    ModelRequest rebuild_request(const std::string&,const ModelRequest&,std::stop_token={});
    AgentWorkerModelAdmission admission(std::stop_token={});
    const AgentWorkerLeaseSpec& lease()const noexcept{return lease_;}
private:
    PersistenceService& store_;
    AgentWorkerLeaseSpec lease_;
    ChatProviderConfig provider_;
    enum class Correction { none, empty, invalid_action, trailing_action, bare_patch, upstream_timeout };
    Correction pending_correction_=Correction::none;
    std::string pending_source_review_;
    bool source_reviewed_=false;
    std::size_t inspection_rounds_=0;
    DiscoveryHistory discovery_;
    InspectionReview inspection_review_;
    bool length_pending_=false, inspection_review_pending_=false;
    unsigned incomplete_replies_=0;
    std::vector<ModelToolDefinition> tools_;
    AgentWorkerModelPolicy policy_;
    std::shared_ptr<AgentModelGateway> gateway_;
    std::chrono::steady_clock::time_point deadline_;
    std::stop_token owner_cancel_;
    std::mutex invocation_;
};
}

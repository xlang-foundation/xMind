#include "agentflow/provider_setup.hpp"
#include "agentflow/execution_platform.hpp"
#include "agentflow/mcp_wire.hpp"
#include "agentflow/http_stream_transport.hpp"
#include <set>
#include <algorithm>
#include "nlohmann/json.hpp"
#include <mutex>
#include <random>
#include <sstream>
#include <iomanip>
#include <array>
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
namespace agentflow {
namespace {
using Json=nlohmann::json;
void model_id(const std::string& model){if(model.empty() || model.size()>256 || model.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:/-")!=std::string::npos)throw std::invalid_argument("Invalid provider model identity");}
bool credential_identity(const std::string& model){return model.starts_with("sk-");}
bool responses_model(const std::string& model){for(const auto* family:{"gpt-5.4","gpt-5.5","gpt-5.6","gpt-6","gpt-6.1"})if(model==family||model.starts_with(std::string(family)+"-"))return true;return false;}
bool same_secret(const std::string& model,const SecretBytes& secret){const auto bytes=secret.view();std::size_t difference=model.size()^bytes.size();for(std::size_t i=0;i<bytes.size();++i)difference|=bytes[i]^(i<model.size()?static_cast<unsigned char>(model[i]):0);return difference==0;}
std::string identifier(){std::random_device random;std::ostringstream value;value<<"setup-"<<std::hex<<std::setfill('0');for(int i=0;i<4;++i)value<<std::setw(8)<<random();return value.str();}
std::string purpose(const std::string& endpoint){BCRYPT_ALG_HANDLE algorithm=nullptr;std::array<UCHAR,32> hash{};if(BCryptOpenAlgorithmProvider(&algorithm,BCRYPT_SHA256_ALGORITHM,nullptr,0)<0)throw DatabaseError("Cannot bind provider setup credential");const auto status=BCryptHash(algorithm,nullptr,0,reinterpret_cast<PUCHAR>(const_cast<char*>(endpoint.data())),static_cast<ULONG>(endpoint.size()),hash.data(),static_cast<ULONG>(hash.size()));BCryptCloseAlgorithmProvider(algorithm,0);if(status<0)throw DatabaseError("Cannot bind provider setup credential");std::ostringstream result;result<<"provider:setup:"<<std::hex<<std::setfill('0');for(auto byte:hash)result<<std::setw(2)<<static_cast<unsigned>(byte);return result.str();}
}
struct ProviderRuntime::Impl {
    PersistenceService& store;AgentSettings base;std::size_t workers,capacity;std::string endpoint,binding,discovery_endpoint,credential_id,chat_endpoint,responses_endpoint;mutable std::mutex mutex;ProviderSetupMetadata metadata;std::unique_ptr<ExecutionPlatform> service;
    Impl(PersistenceService& persistence,AgentSettings settings,std::size_t count,std::size_t limit,std::string destination,std::string responses):store(persistence),base(std::move(settings)),workers(count),capacity(limit),endpoint(std::move(destination)),binding(purpose(endpoint)),chat_endpoint(endpoint),responses_endpoint(std::move(responses)){
        if(count<1 || count>16 || limit<1 || limit>4096)throw std::invalid_argument("Invalid provider worker capacity");
        if(endpoint.empty() || endpoint.size()>8192 || responses_endpoint.size()>8192)throw std::invalid_argument("Invalid provider setup endpoint");
        if(responses_endpoint.empty()&&chat_endpoint=="https://api.openai.com/v1/chat/completions")responses_endpoint="https://api.openai.com/v1/responses";
        if(responses_endpoint.empty()&&base.provider.wire==ProviderWire::responses)responses_endpoint=chat_endpoint;
        metadata.provider="openai";metadata.endpoint=endpoint;metadata.wire=base.provider.wire;
        std::string source;try{source=store.information("native-provider","active").get();}catch(const NotFound&){return;}
        try{
            const auto value=Json::parse(mcp_compact_object(source));if((value.size()!=5&&value.size()!=6) || value.at("provider")!="openai" || !value.at("revision").is_number_integer())throw DatabaseError("Stored provider setup differs from backend policy");
            const auto stored_endpoint=value.at("endpoint").get<std::string>();auto wire=base.provider.wire;
            if(value.size()==6){if(value.at("wire")=="responses")wire=ProviderWire::responses;else if(value.at("wire")=="chat-completions")wire=ProviderWire::chat_completions;else throw DatabaseError("Invalid stored provider wire");}
            if((wire==ProviderWire::responses && (responses_endpoint.empty()||stored_endpoint!=responses_endpoint)) || (wire==ProviderWire::chat_completions&&stored_endpoint!=chat_endpoint))throw DatabaseError("Stored provider endpoint differs from backend policy");
            endpoint=stored_endpoint;binding=purpose(endpoint);const auto revision=value.at("revision").get<std::int64_t>();if(revision<1 || revision>9007199254740991)throw DatabaseError("Invalid stored provider revision");const auto model=value.at("model").get<std::string>(),id=value.at("credential_id").get<std::string>();model_id(model);auto secret=store.resolve_credential("server",id,binding).get();const bool invalid=credential_identity(model)||same_secret(model,secret);credential_id=id;if(!invalid){auto configured=configuration(model,id,endpoint,binding,wire);service=std::make_unique<ExecutionPlatform>(store,std::move(configured),workers,capacity);}metadata={revision,"openai",invalid?"":model,endpoint,true,wire};
        }catch(const DatabaseError&){throw;}catch(...){throw DatabaseError("Stored provider setup is unavailable or invalid");}
    }
    AgentSettings configuration(const std::string& model,const std::string& id,const std::string& destination,const std::string& credential_binding,ProviderWire wire){auto configured=base;configured.provider.model=model;configured.provider.endpoint=destination;configured.provider.wire=wire;configured.provider.tools=Capability::supported;configured.provider.stream_usage=Capability::supported;configured.selectable_models.clear();configured.credential=CredentialReference{"server",id,credential_binding};return configured;}
};
ProviderRuntime::ProviderRuntime(PersistenceService& store,AgentSettings base,std::size_t count,std::size_t capacity,std::string endpoint,std::string discovery,std::string responses):impl_(std::make_unique<Impl>(store,std::move(base),count,capacity,std::move(endpoint),std::move(responses))){impl_->discovery_endpoint=std::move(discovery);if(!impl_->service)impl_->service=std::make_unique<ExecutionPlatform>(store,impl_->base,count,capacity);}
ProviderRuntime::~ProviderRuntime()=default;
ProviderSetupMetadata ProviderRuntime::configuration() const{std::lock_guard lock(impl_->mutex);return impl_->metadata;}
std::vector<std::string> ProviderRuntime::discover(SecretBytes secret,std::int64_t expected){
    {std::lock_guard lock(impl_->mutex);if(expected<0 || expected!=impl_->metadata.revision)throw Conflict("Provider configuration revision changed");if(secret.view().empty()){if(impl_->credential_id.empty())throw std::invalid_argument("Configure an OpenAI API key first");secret=impl_->store.resolve_credential("server",impl_->credential_id,impl_->binding).get();}}
    HttpStreamRequest request;request.url=impl_->discovery_endpoint;request.deadline=std::chrono::seconds(10);request.idle_timeout=std::chrono::seconds(10);
    const auto source=get_json(request,&secret);
    std::vector<std::string> models;
    try{
        std::vector<std::set<std::string>> fields;
        const auto value=Json::parse(source,[&](int depth,Json::parse_event_t event,Json& parsed){
            if(depth>16)throw TransportError("Invalid provider model catalogue");
            if(event==Json::parse_event_t::object_start)fields.emplace_back();
            else if(event==Json::parse_event_t::object_end)fields.pop_back();
            else if(event==Json::parse_event_t::key && !fields.back().insert(parsed.get<std::string>()).second)throw TransportError("Invalid provider model catalogue");
            return true;
        });
        if(!value.is_object() || value.at("object")!="list" || !value.at("data").is_array() || value.at("data").size()>4096)throw TransportError("Invalid provider model catalogue");
        std::set<std::string> unique;
        for(const auto& item:value.at("data")){if(!item.is_object() || item.at("object")!="model")throw TransportError("Invalid provider model catalogue");auto id=item.at("id").get<std::string>();model_id(id);if(unique.insert(id).second)models.push_back(std::move(id));}
    }catch(...){throw TransportError("Invalid provider model catalogue");}
    std::sort(models.begin(),models.end());
    {std::lock_guard lock(impl_->mutex);if(expected!=impl_->metadata.revision)throw Conflict("Provider configuration changed during model discovery");}
    return models;
}
ProviderSetupMetadata ProviderRuntime::configure(std::string model,SecretBytes secret,std::int64_t expected){
    model_id(model);if(credential_identity(model))throw std::invalid_argument("Choose a model from provider discovery; API keys are not model identities");
    std::unique_lock lock(impl_->mutex);if(expected<0 || expected!=impl_->metadata.revision)throw Conflict("Provider configuration revision changed");if(impl_->metadata.revision>=9007199254740991)throw std::overflow_error("Provider setup revision exhausted");if(impl_->service && !impl_->service->idle())throw Conflict("Wait for active runs before changing provider configuration");
    if(secret.view().empty()){if(impl_->credential_id.empty())throw std::invalid_argument("Configure an OpenAI API key first");secret=impl_->store.resolve_credential("server",impl_->credential_id,impl_->binding).get();}
    if(secret.view().size()>32768)throw std::invalid_argument("Provider key exceeds limits");for(auto byte:secret.view())if(byte<33 || byte>126)throw std::invalid_argument("Provider key must contain printable bytes without spaces");
    if(same_secret(model,secret))throw std::invalid_argument("API keys are not model identities");
    const bool reasoning_wire=!impl_->responses_endpoint.empty()&&responses_model(model);
    auto destination=reasoning_wire?impl_->responses_endpoint:impl_->chat_endpoint;
    const auto wire=reasoning_wire?ProviderWire::responses:impl_->base.provider.wire;
    auto candidate_binding=purpose(destination);
    auto id=identifier();const auto revision=impl_->metadata.revision+1;impl_->store.put_credential("server",id,candidate_binding,"OpenAI model provider",std::move(secret),0).get();
    // Use a new credential identity per candidate. Failed setup never rotates
    // the active credential; an unreferenced encrypted candidate is retained.
    auto candidate=std::make_unique<ExecutionPlatform>(impl_->store,impl_->configuration(model,id,destination,candidate_binding,wire),impl_->workers,impl_->capacity);
    ProviderSetupMetadata next{revision,"openai",model,destination,true,wire};const auto result=next;
    Json record={{"provider","openai"},{"endpoint",destination},{"model",model},{"credential_id",id},{"revision",revision}};if(wire==ProviderWire::responses)record["wire"]="responses";
    impl_->store.put_information("native-provider","active",record.dump()).get();
    auto previous=std::move(impl_->service);impl_->service=std::move(candidate);impl_->metadata=std::move(next);impl_->credential_id=std::move(id);impl_->endpoint=std::move(destination);impl_->binding=std::move(candidate_binding);lock.unlock();previous.reset();return result;
}
Run ProviderRuntime::submit(std::string id,std::string session,std::string prompt){return submit_model(std::move(id),std::move(session),std::move(prompt),{});}
Run ProviderRuntime::submit_model(std::string id,std::string session,std::string prompt,std::string model){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Configure a provider before running an agent");return impl_->service->submit_model(std::move(id),std::move(session),std::move(prompt),std::move(model));}
Run ProviderRuntime::submit_queued(std::string id,std::string session,std::string prompt,std::string model,std::string inbox_id,std::optional<WorkspaceAdmission> workspace,std::optional<ProviderProfileAdmission> profile,std::vector<PromptFileAttachment> files){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Configure a provider before running an agent");if(profile)throw RunUnavailable("Provider profile authority is unavailable on this provider runtime");return impl_->service->submit_queued(std::move(id),std::move(session),std::move(prompt),std::move(model),std::move(inbox_id),workspace,{},std::move(files));}
Run ProviderRuntime::submit_message(std::string id,std::string context,std::string message,std::string content,std::string identity){std::lock_guard lock(impl_->mutex);return impl_->service->submit_message(std::move(id),std::move(context),std::move(message),std::move(content),std::move(identity));}
Run ProviderRuntime::continue_a2a_task(std::string task,std::string message,std::string context,std::string identity,std::string content,std::string payload,std::string input,std::string human_request_id){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("A2A task continuation is unavailable");return impl_->service->continue_a2a_task(std::move(task),std::move(message),std::move(context),std::move(identity),std::move(content),std::move(payload),std::move(input),std::move(human_request_id));}
ExecutionWorkspaceMetadata ProviderRuntime::execution_workspace()const{
    std::lock_guard lock(impl_->mutex);
    if(!impl_->service && impl_->base.workspace)throw RunUnavailable("Configure a provider before queuing workspace work");
    return impl_->service?impl_->service->execution_workspace():ExecutionWorkspaceMetadata{};
}
WorkspaceMembershipSnapshot ProviderRuntime::workspace_membership_snapshot()const{
    std::lock_guard lock(impl_->mutex);
    if(!impl_->service)throw RunUnavailable("The queued workspace is unavailable");
    return impl_->service->workspace_membership_snapshot();
}
std::vector<std::string> ProviderRuntime::models() const{std::lock_guard lock(impl_->mutex);return impl_->service?impl_->service->models():std::vector<std::string>{};}
void ProviderRuntime::initialize_vcs(std::string_view provider,std::string folder_id){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Workspace VCS is unavailable");impl_->service->initialize_vcs(provider,std::move(folder_id));}
std::vector<WorkspaceVcsFileStatus> ProviderRuntime::vcs_status(std::string folder_id)const{std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Workspace VCS is unavailable");return impl_->service->vcs_status(std::move(folder_id));}
WorkspaceVcsInfo ProviderRuntime::vcs_info(std::string folder_id)const{std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Workspace VCS is unavailable");return impl_->service->vcs_info(std::move(folder_id));}
std::optional<WorkspaceVcsReviewBase> ProviderRuntime::vcs_base(std::string folder_id)const{std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Workspace VCS is unavailable");return impl_->service->vcs_base(std::move(folder_id));}
std::vector<WorkspaceVcsFileDiff> ProviderRuntime::vcs_diff(std::string_view mode,std::optional<std::string> base,unsigned context,std::string folder_id)const{std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Workspace VCS is unavailable");return impl_->service->vcs_diff(mode,std::move(base),context,std::move(folder_id));}
bool ProviderRuntime::supports_delegation()const{std::lock_guard lock(impl_->mutex);return impl_->service&&impl_->service->supports_delegation();}
bool ProviderRuntime::supports_dynamic_planning()const{std::lock_guard lock(impl_->mutex);return impl_->service&&impl_->service->supports_dynamic_planning();}
Run ProviderRuntime::plan_input(const std::string& root,const std::string& request,std::string input,const std::string& actor,std::int64_t revision,std::int64_t sequence){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Native dynamic input is unavailable");return impl_->service->plan_input(root,request,std::move(input),actor,revision,sequence);}
Run ProviderRuntime::resume_plan(const std::string& root,const std::string& actor,std::int64_t revision,std::int64_t sequence){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Native dynamic resume is unavailable");return impl_->service->resume_plan(root,actor,revision,sequence);}
void ProviderRuntime::cancel(const std::string& id){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Provider is not configured");impl_->service->cancel(id);}
bool ProviderRuntime::healthy() const{std::lock_guard lock(impl_->mutex);return !impl_->service || impl_->service->healthy();}
bool ProviderRuntime::available() const{std::lock_guard lock(impl_->mutex);return impl_->service && impl_->service->available();}
std::vector<GraphExecutionMetadata> ProviderRuntime::graphs() const{std::lock_guard lock(impl_->mutex);return impl_->service->graphs();}
Run ProviderRuntime::restore_operation(std::string id,std::string session,std::string operation_id){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Provider is not configured");return impl_->service->restore_operation(std::move(id),std::move(session),std::move(operation_id));}
Run ProviderRuntime::submit_graph(std::string id,std::string session,std::string graph,std::int64_t revision,std::string prompt,std::string model){std::lock_guard lock(impl_->mutex);return impl_->service->submit_graph(std::move(id),std::move(session),std::move(graph),revision,std::move(prompt),std::move(model));}
bool ProviderRuntime::supports_graph_tree_human_input()const{std::lock_guard lock(impl_->mutex);return impl_->service&&impl_->service->supports_graph_tree_human_input();}
GraphRootRecord ProviderRuntime::tree_human_input(const std::string& root,const std::string& owner,const std::string& node,const std::string& input,const std::string& actor,std::int64_t root_revision,std::int64_t owner_revision){std::lock_guard lock(impl_->mutex);if(!impl_->service)throw RunUnavailable("Nested graph human input is unavailable");return impl_->service->tree_human_input(root,owner,node,input,actor,root_revision,owner_revision);}
GraphRootRecord ProviderRuntime::human_input(const std::string& root,const std::string& node,const std::string& input,const std::string& actor,std::int64_t revision){std::lock_guard lock(impl_->mutex);return impl_->service->human_input(root,node,input,actor,revision);}

}

#include "agentflow/agent_authority.hpp"
#include "agentflow/agent_runner.hpp"
#include "agentflow/mcp_http_transport.hpp"
#include "nlohmann/json.hpp"
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
#include <array>
#include <algorithm>
#include <iomanip>
#include <map>
#include <set>
#include <sstream>
#include <tuple>

namespace agentflow {
namespace {
using Json=nlohmann::json;
using Reference=std::tuple<std::string,std::string,std::string>;
void text(const std::string& value,std::size_t bound,bool required=true){
    if((required&&value.empty())||value.size()>bound||value.find('\0')!=std::string::npos)
        throw std::invalid_argument("Invalid private agent authority binding");
    try{(void)Json(value).dump();}catch(const Json::type_error&){throw std::invalid_argument("Invalid UTF-8 agent authority binding");}
}
std::set<Reference> references(const AgentSettings& settings){
    if(settings.mcp_servers.size()>16)throw std::invalid_argument("Agent authority MCP count exceeds limits");
    std::set<Reference> result;
    if(settings.credential)result.emplace(settings.credential->scope,settings.credential->id,settings.credential->purpose);
    for(const auto& server:settings.mcp_servers){
        text(server.id,64);
        if(server.transport=="http") {
            text(server.endpoint,8192);validate_mcp_http_endpoint(server.endpoint);
            if(server.revision<1 || !server.executable.empty() || !server.working_directory.empty() || !server.arguments.empty() || !server.credentials.empty())throw std::invalid_argument("Invalid HTTP agent authority configuration");
            if(server.bearer){text(server.bearer->scope,128);text(server.bearer->id,256);if(server.bearer->scope!="server")throw std::invalid_argument("HTTP MCP credential scope is unavailable");if(server.enabled)result.emplace(server.bearer->scope,server.bearer->id,mcp_credential_purpose(server,"BEARER"));}
            if(server.oauth){if(server.bearer)throw std::invalid_argument("HTTP MCP requires one credential method");text(server.oauth->scope,128);text(server.oauth->id,256);const auto purpose=mcp_credential_purpose(server,"OAUTH");if(server.enabled)result.emplace(server.oauth->scope,server.oauth->id,purpose);}
            continue;
        }
        if(server.transport!="stdio" || !server.endpoint.empty() || server.bearer || server.oauth)throw std::invalid_argument("Invalid MCP agent authority transport");
        text(server.executable,32768);text(server.working_directory,32768);
        if(server.arguments.size()>64||server.credentials.size()>32||server.revision<1)
            throw std::invalid_argument("Agent authority MCP configuration exceeds limits");
        for(const auto& argument:server.arguments)text(argument,4096,false);
        for(const auto& credential:server.credentials){text(credential.name,128);text(credential.scope,256);text(credential.id,256);
            if(server.enabled)
            result.emplace(credential.scope,credential.id,mcp_credential_purpose(server,credential.name));
        }
    }
    for(const auto& [scope,id,purpose]:result){text(scope,256);text(id,256);text(purpose,4096);}
    return result;
}
std::string wire(ProviderWire value){
    switch(value){case ProviderWire::chat_completions:return "chat-completions";
    case ProviderWire::responses:return "responses";case ProviderWire::anthropic_messages:return "anthropic-messages";
    case ProviderWire::gemini_generate_content:return "gemini-generate-content";}
    throw std::invalid_argument("Invalid agent authority provider wire");
}
int capability(Capability value){
    switch(value){case Capability::unknown:return 0;case Capability::unsupported:return 1;case Capability::supported:return 2;}
    throw std::invalid_argument("Invalid agent authority capability");
}
int effort(ReasoningEffort value){
    switch(value){case ReasoningEffort::none:return 0;case ReasoningEffort::minimal:return 1;
    case ReasoningEffort::low:return 2;case ReasoningEffort::medium:return 3;case ReasoningEffort::high:return 4;
    case ReasoningEffort::xhigh:return 5;case ReasoningEffort::max:return 6;}
    throw std::invalid_argument("Invalid agent authority reasoning policy");
}
std::string digest(const std::string& bytes){
    if(bytes.size()>1024*1024)throw std::invalid_argument("Private agent authority binding exceeds limits");
    BCRYPT_ALG_HANDLE algorithm=nullptr;
    if(BCryptOpenAlgorithmProvider(&algorithm,BCRYPT_SHA256_ALGORITHM,nullptr,0)<0)
        throw DatabaseError("Cannot bind admitted agent authority");
    std::array<UCHAR,32> value{};
    const auto status=BCryptHash(algorithm,nullptr,0,
        reinterpret_cast<PUCHAR>(const_cast<char*>(bytes.data())),static_cast<ULONG>(bytes.size()),
        value.data(),static_cast<ULONG>(value.size()));
    BCryptCloseAlgorithmProvider(algorithm,0);
    if(status<0)throw DatabaseError("Cannot bind admitted agent authority");
    std::ostringstream result;result<<std::hex<<std::setfill('0');
    for(const auto byte:value)result<<std::setw(2)<<static_cast<unsigned>(byte);
    return result.str();
}
}
std::vector<AgentAuthorityCredentialVersion> agent_authority_credentials(
    PersistenceService& store,const AgentSettings& settings){
    std::set<std::string> scopes;std::vector<CredentialMetadata> available;
    for(const auto& [scope,id,purpose]:references(settings)){
        (void)id;(void)purpose;
        if(scopes.insert(scope).second){
            auto& source=scope==AgentSettings::owner_model_scope?settings.model_store(store):store;
            auto values=source.credentials(scope).get();
            if(std::any_of(values.begin(),values.end(),[&](const auto& value){return value.scope!=scope;}))
                throw Conflict("Configured agent credential metadata scope changed");
            available.insert(available.end(),values.begin(),values.end());}
    }
    return select_agent_authority_credentials(settings,available);
}
std::vector<AgentAuthorityCredentialVersion> select_agent_authority_credentials(
    const AgentSettings& settings,const std::vector<CredentialMetadata>& available){
    std::vector<AgentAuthorityCredentialVersion> result;
    for(const auto& [scope,id,purpose]:references(settings)){
        const CredentialMetadata* match=nullptr;
        for(const auto& value:available)if(value.scope==scope&&value.id==id){
            if(match||value.purpose!=purpose||value.revision<1||value.revision>9007199254740991)
                throw Conflict("Configured agent credential metadata changed");
            match=&value;
        }
        if(!match)throw Conflict("Configured agent credential metadata is unavailable");
        result.push_back({scope,id,purpose,match->revision});
    }
    return result;
}
static std::string execution_authority_identity(const AgentSettings& settings,const std::string& selected_model,
    const std::string& workspace,const std::vector<AgentAuthorityCredentialVersion>& credentials,bool for_context){
    const auto& model=selected_model.empty()?settings.provider.model:selected_model;
    text(model,256);text(workspace,4096);text(settings.provider.endpoint,4096);
    text(settings.instructions,65536,false);text(settings.instruction_policy.instructions,32768,false);
    if(!settings.workspace&&!for_context)throw std::invalid_argument("Planning authority requires a configured workspace");
    if(!settings.workspace&&workspace!="workspace:none")throw std::invalid_argument("Absent context workspace identity differs");
    if(settings.selectable_models.size()>64||settings.process_profiles.size()>16||settings.language_servers.size()>16)
        throw std::invalid_argument("Private agent authority catalogue exceeds limits");
    for(const auto& selectable:settings.selectable_models)text(selectable,256);
    for(const auto& profile:settings.process_profiles){text(profile.id,64);text(profile.executable,32768);text(profile.executable_id,4096);
        if(profile.prefix_arguments.size()>32||profile.revision<1||profile.max_timeout.count()<1||profile.max_timeout.count()>600000)
            throw std::invalid_argument("Private agent authority process policy exceeds limits");
        for(const auto& argument:profile.prefix_arguments)text(argument,4096,false);
        validate_process_search_paths(profile.powershell_module_paths);
        validate_process_search_paths(profile.path_extensions);
    }
    for(const auto& profile:settings.language_servers){
        text(profile.id,64);text(profile.executable,32768);text(profile.executable_id,4096);text(profile.language_id,64);
        if(profile.revision<1||profile.extensions.empty()||profile.extensions.size()>32||profile.arguments.size()>32||profile.environment.size()>64||profile.request_timeout<std::chrono::seconds(1)||profile.request_timeout>std::chrono::minutes(2))throw std::invalid_argument("Private language-server authority exceeds limits");
        for(const auto& extension:profile.extensions)text(extension,16);
        for(const auto& argument:profile.arguments)text(argument,4096,false);
        for(const auto& [name,value]:profile.environment){text(name,256);text(value,32768,false);}
    }
    if((!for_context&&settings.provider.tools!=Capability::supported)||settings.max_turns<1||settings.max_turns>128||
        settings.run_timeout.count()<1||settings.run_timeout.count()>3600000||
        (model!=settings.provider.model&&std::find(settings.selectable_models.begin(),settings.selectable_models.end(),model)==settings.selectable_models.end()&&
            (!for_context||!settings.provider_identity)))
        throw std::invalid_argument("Invalid admitted planning execution policy");
    if(settings.workspace)text(*settings.workspace,32768);
    const auto expected=references(settings);std::map<Reference,std::int64_t> versions;
    for(const auto& value:credentials){
        const Reference reference{value.scope,value.id,value.purpose};
        if(!expected.contains(reference)||value.revision<1||value.revision>9007199254740991||
            !versions.emplace(reference,value.revision).second)
            throw std::invalid_argument("Invalid exact agent credential metadata binding");
    }
    if(versions.size()!=expected.size())throw std::invalid_argument("Incomplete agent credential metadata binding");
    Json encoded={{"schema",1},{"workspace_identity",workspace},{"workspace",settings.workspace?Json(*settings.workspace):Json(nullptr)},
        {"instructions",settings.instructions},{"instruction_policy",{{"revision",settings.instruction_policy.revision},{"instructions",settings.instruction_policy.instructions}}},
        {"approved_edits",settings.approved_edits},{"a2a_enabled",settings.a2a_enabled},{"max_turns",settings.max_turns},
        {"run_timeout_ms",settings.run_timeout.count()},{"selectable_models",settings.selectable_models},
        {"provider",{{"endpoint",settings.provider.endpoint},{"wire",wire(settings.provider.wire)},{"model",model},
            {"tools",capability(settings.provider.tools)},{"stream_usage",capability(settings.provider.stream_usage)},
            {"output_limit",capability(settings.provider.output_limit)},{"reasoning",capability(settings.provider.reasoning)},
            {"deadline_ms",settings.provider.deadline.count()},{"idle_timeout_ms",settings.provider.idle_timeout.count()}}},
        {"credential_versions",Json::array()},{"process_profiles",Json::array()},{"language_servers",Json::array()},{"mcp_servers",Json::array()}};
    validate_agent_tool_allowlist(settings.tool_allowlist);
    encoded["tool_allowlist"]=settings.tool_allowlist?Json(*settings.tool_allowlist):Json(nullptr);
    encoded["permission_layers"]=Json::array();
    const auto append_rules=[&](const std::vector<AgentPermissionRule>& rules){validate_agent_permission_rules(rules);Json layer=Json::array();for(const auto& rule:rules)layer.push_back({{"action",rule.action},{"resource",rule.resource},{"effect",rule.effect}});encoded["permission_layers"].push_back(std::move(layer));};
    for(const auto& layer:settings.inherited_permission_rule_layers)append_rules(layer);
    if(!settings.permission_rules.empty())append_rules(settings.permission_rules);
    encoded["max_output_tokens"]=settings.max_output_tokens?Json(*settings.max_output_tokens):Json(nullptr);
    encoded["provider"]["reasoning_effort"]=settings.provider.reasoning_effort?Json(effort(*settings.provider.reasoning_effort)):Json(nullptr);
    if(settings.provider.chat_dialect==ChatDialect::deepseek){
        if(settings.provider.wire!=ProviderWire::chat_completions)throw std::invalid_argument("DeepSeek dialect requires its chat wire");
        encoded["provider"]["chat_dialect"]="deepseek";
    }else if(settings.provider.chat_dialect==ChatDialect::mistral){
        if(settings.provider.wire!=ProviderWire::chat_completions)throw std::invalid_argument("Mistral dialect requires its chat wire");
        encoded["provider"]["chat_dialect"]="mistral";
    }else if(settings.provider.chat_dialect!=ChatDialect::openai)throw std::invalid_argument("Invalid native chat dialect");
    encoded["provider_identity"]=settings.provider_identity?Json{{"id",settings.provider_identity->profile_id},
        {"route",settings.provider_identity->route_id},{"provider",settings.provider_identity->provider},
        {"revision",settings.provider_identity->profile_revision}}:Json(nullptr);
    encoded["provider_credential"]=settings.credential?Json{{"scope",settings.credential->scope},{"id",settings.credential->id},
        {"purpose",settings.credential->purpose}}:Json(nullptr);
    encoded["delegation"]=settings.delegation?Json{{"preset",settings.delegation->preset_id},{"revision",settings.delegation->preset_revision},
        {"max_children",settings.delegation->max_children},{"max_parallel",settings.delegation->max_parallel},
        {"max_model_calls",settings.delegation->max_model_calls},{"max_leaf_turns",settings.delegation->max_leaf_turns}}:Json(nullptr);
    encoded["planning"]=settings.planning?Json{{"max_nodes",settings.planning->max_nodes},
        {"max_revisions",settings.planning->max_revisions},{"max_humans",settings.planning->max_humans},
        {"change_bytes",settings.planning->change_bytes},{"human_expiry_ms",settings.planning->human_expiry_ms},
        {"max_parent_turns",settings.planning->max_parent_turns}}:Json(nullptr);
    if(settings.context){
        const auto& runtime=*settings.context;const auto& p=runtime.compaction;
        encoded["context"]={{"id",p.id},{"revision",p.revision},{"strategy",p.strategy_id},{"strategy_revision",p.strategy_revision},
            {"automatic",p.automatic},{"max_groups",p.max_groups},{"max_messages",p.max_messages},
            {"max_request_bytes",p.max_request_bytes},{"max_checkpoint_bytes",p.max_checkpoint_bytes},
            {"max_maintenance_calls",p.max_maintenance_calls},{"max_count_requests",p.max_count_requests},
            {"maintenance_deadline_ms",p.maintenance_deadline_ms},{"retain_recent_groups",p.retain_recent_groups},
            {"buffer_tokens",runtime.buffer_tokens},{"model_capacities",Json::array()}};
        for(const auto& [id,c]:runtime.model_capacities)encoded["context"]["model_capacities"].push_back({{"id",id},
            {"provider_identity_json",c.provider_identity_json},{"wire",c.wire},{"model_id",c.model_id},
            {"route_identity",c.route_identity},
            {"revision",c.revision},{"source_binding",c.source_binding},{"verified",c.verified},
            {"input_tokens",c.input_tokens?Json(*c.input_tokens):Json(nullptr)},
            {"output_tokens",c.output_tokens?Json(*c.output_tokens):Json(nullptr)},
            {"context_tokens",c.context_tokens?Json(*c.context_tokens):Json(nullptr)},
            {"default_output_tokens",c.default_output_tokens?Json(*c.default_output_tokens):Json(nullptr)}});
    }
    for(const auto& [reference,revision]:versions){const auto& [scope,id,purpose]=reference;
        encoded["credential_versions"].push_back({{"scope",scope},{"id",id},{"purpose",purpose},{"revision",revision}});}
    for(const auto& profile:settings.process_profiles){
        text(profile.executable_id,4096);
        encoded["process_profiles"].push_back({{"id",profile.id},
        {"revision",profile.revision},{"executable",profile.executable},{"executable_id",profile.executable_id},
        {"prefix_arguments",profile.prefix_arguments},{"max_timeout_ms",profile.max_timeout.count()},{"auto_approve",profile.auto_approve}});
        if(!profile.powershell_module_paths.empty())encoded["process_profiles"].back()["powershell_module_paths"]=profile.powershell_module_paths;
        if(!profile.path_extensions.empty())encoded["process_profiles"].back()["path_extensions"]=profile.path_extensions;
    }
    for(const auto& profile:settings.language_servers){
        Json environment=Json::array();for(const auto& [name,value]:profile.environment)environment.push_back({{"name",name},{"value_sha256",digest(value)}});
        encoded["language_servers"].push_back({{"id",profile.id},{"revision",profile.revision},{"executable",profile.executable},{"executable_id",profile.executable_id},
            {"language_id",profile.language_id},{"extensions",profile.extensions},{"arguments",profile.arguments},{"environment",std::move(environment)},
            {"request_timeout_ms",profile.request_timeout.count()}});
    }
    for(const auto& server:settings.mcp_servers){Json references=Json::array();
        for(const auto& credential:server.credentials)references.push_back({{"name",credential.name},{"scope",credential.scope},{"id",credential.id}});
        Json entry{{"id",server.id},{"revision",server.revision},{"enabled",server.enabled},{"transport",server.transport}};
        if(server.transport=="http") {
            entry["endpoint"]=server.endpoint;
            entry["bearer_reference"]=server.bearer?Json{{"scope",server.bearer->scope},{"id",server.bearer->id}}:Json(nullptr);
            if(server.oauth){
                entry["oauth_reference"]={{"scope",server.oauth->scope},{"id",server.oauth->id},{"issuer",server.oauth->issuer},{"client_id",server.oauth->client_id}};
                if(server.oauth->callback.path!="/oauth/callback"||server.oauth->callback.port)entry["oauth_reference"]["callback"]={{"path",server.oauth->callback.path},{"port",server.oauth->callback.port}};
            }
        }else {entry["executable"]=server.executable;entry["working_directory"]=server.working_directory;entry["arguments"]=server.arguments;entry["credential_references"]=std::move(references);}
        encoded["mcp_servers"].push_back(std::move(entry));
    }
    try{return digest(encoded.dump());}catch(const Json::type_error&){throw std::invalid_argument("Invalid UTF-8 agent authority binding");}
}
std::string agent_authority_identity(const AgentSettings& settings,const std::string& model,const std::string& workspace,
    const std::vector<AgentAuthorityCredentialVersion>& credentials){return execution_authority_identity(settings,model,workspace,credentials,false);}
std::string context_authority_identity(const AgentSettings& settings,const std::string& model,const std::string& workspace,
    const std::vector<AgentAuthorityCredentialVersion>& credentials){return execution_authority_identity(settings,model,workspace,credentials,true);}
}

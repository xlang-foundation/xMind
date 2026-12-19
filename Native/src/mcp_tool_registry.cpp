#include "agentflow/mcp_tool_registry.hpp"
#include "agentflow/schema_worker.hpp"
#include "nlohmann/json.hpp"
#ifdef _WIN32
#include <windows.h>
#include <bcrypt.h>
#else
#include "posix_workspace_files.hpp"
#include "agentflow/context_records.hpp"
#include "desktop_agent_contract.hpp"
#include "browser_check.hpp"
#include "browser_session.hpp"
#endif
#include <array>
#include <map>
#include <set>
#include <sstream>
#include <iomanip>
#include <chrono>
#include <random>
#include <thread>

namespace agentflow {
// listChanged describes notification support. Even a silent server can
// replace a schema during review. Verify the complete paginated response
// on the same connection before sending any approved arguments.
bool McpToolClient::tool_current(const McpToolDescription& approved,Deadline deadline,std::stop_token cancel) {
    if(tools_changed())return false;
    std::optional<std::string> cursor;
    std::set<std::string> cursors,names;
    std::size_t bytes=0;
    for(unsigned i=0;i<32;++i){
        const auto page=list_tools(cursor,deadline,cancel);
        if(tools_changed())return false;
        for(const auto& tool:page.tools){
            bytes+=tool.name.size()+tool.description.size()+tool.input_schema_json.size()+
                tool.annotations_json.size()+(tool.output_schema_json?tool.output_schema_json->size():0);
            if(bytes>4*1024*1024||names.size()>=256||!names.insert(tool.name).second)return false;
            if(tool.name==approved.name&&(tool.description!=approved.description||
                tool.input_schema_json!=approved.input_schema_json||tool.annotations_json!=approved.annotations_json||
                tool.output_schema_json!=approved.output_schema_json))return false;
        }
        if(!page.next_cursor)return names.contains(approved.name);
        if(!cursors.insert(*page.next_cursor).second)return false;
        cursor=page.next_cursor;
    }
    return false;
}
namespace {
using Json=nlohmann::json;
enum class EntryKind {tool,resource,prompt};
std::string_view kind_name(EntryKind kind){switch(kind){case EntryKind::tool:return "tool";case EntryKind::resource:return "resource";case EntryKind::prompt:return "prompt";}throw McpProtocolError("Invalid MCP catalogue entry kind");}
std::string digest(const std::string& source) {
#ifdef _WIN32
    BCRYPT_ALG_HANDLE algorithm=nullptr;std::array<UCHAR,32> bytes{};
    if(BCryptOpenAlgorithmProvider(&algorithm,BCRYPT_SHA256_ALGORITHM,nullptr,0)<0)throw McpProtocolError("Cannot fingerprint MCP description");
    const auto status=BCryptHash(algorithm,nullptr,0,reinterpret_cast<PUCHAR>(const_cast<char*>(source.data())),static_cast<ULONG>(source.size()),bytes.data(),static_cast<ULONG>(bytes.size()));
    BCryptCloseAlgorithmProvider(algorithm,0);if(status<0)throw McpProtocolError("Cannot fingerprint MCP description");
    std::ostringstream value;value<<std::hex<<std::setfill('0');for(const auto byte:bytes)value<<std::setw(2)<<static_cast<unsigned>(byte);return value.str();
#else
    return context_digest(source);
#endif
}
bool reflects_credential(std::string_view source,const std::vector<SecretBytes>* credentials){
    if(!credentials)return false;for(const auto& credential:*credentials){const auto secret=credential.view();if(secret.empty()||secret.size()>source.size())continue;const auto* begin=reinterpret_cast<const std::uint8_t*>(source.data());if(std::search(begin,begin+source.size(),secret.begin(),secret.end())!=begin+source.size())return true;}return false;
}
std::string prompt_schema(const Json& prompt){
    Json properties=Json::object(),required=Json::array();
    if(prompt.contains("arguments"))for(const auto& argument:prompt["arguments"]){Json property={{"type","string"}};if(argument.contains("description"))property["description"]=argument["description"];properties[argument.at("name").get<std::string>()]=std::move(property);if(argument.value("required",false))required.push_back(argument.at("name"));}
    return Json{{"type","object"},{"properties",std::move(properties)},{"required",std::move(required)},{"additionalProperties",false}}.dump();
}
std::string file_uri(std::string path){
    std::replace(path.begin(),path.end(),'\\','/');std::string uri;
    if(path.size()>=3&&path[1]==':'&&path[2]=='/')uri="file:///"+path;
    else if(path.starts_with("//"))uri="file:"+path;
    else uri="file://"+(path.starts_with('/')?path:"/"+path);
    constexpr char hex[]="0123456789ABCDEF";std::string encoded;encoded.reserve(uri.size());
    for(const auto byte:uri){const auto c=static_cast<unsigned char>(byte);if((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='-'||c=='_'||c=='.'||c=='~'||c=='/'||c==':' )encoded.push_back(static_cast<char>(c));else{encoded.push_back('%');encoded.push_back(hex[c>>4]);encoded.push_back(hex[c&15]);}}
    return encoded;
}
std::string mcp_input_id(){std::random_device source;std::ostringstream out;out<<std::hex<<std::setfill('0');for(int i=0;i<4;++i)out<<std::setw(8)<<static_cast<std::uint32_t>(source());return out.str();}
std::int64_t unix_ms(){return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();}
#ifndef _WIN32
// Permit structural validation only. Each child schema consumes a distinct
// property or array element. Never compile peer regexes, references, or
// branching/composition keywords inside the backend process.
void check_structural_schema(const Json& node,unsigned depth=0){
    if(depth>12||!node.is_object()||(!depth&&node.value("type",Json(nullptr))!="object"))
        throw SchemaInvalid("Expected a bounded MCP object schema");
    for(const auto& [key,value]:node.items()){
        if(key=="properties"&&value.is_object()){
            for(const auto& child:value)check_structural_schema(child,depth+1);
        }else if(key=="items"){
            check_structural_schema(value,depth+1);
        }else if(key=="additionalProperties"&&value.is_boolean()){
            continue;
        }else if((key=="type"||key=="description"||key=="title"||(!depth&&key=="$schema"))&&value.is_string()){
            continue;
        }else if((key=="minLength"||key=="maxLength"||key=="minItems"||key=="maxItems"||
                  key=="minProperties"||key=="maxProperties")&&value.is_number_unsigned()&&value<=65536){
            continue;
        }else if((key=="minimum"||key=="maximum")&&value.is_number()){
            continue;
        }else if((key=="required"||key=="enum")&&value.is_array()&&value.size()<=64){
            for(const auto& item:value)
                if(key=="required"?!item.is_string():!item.is_primitive())
                    throw SchemaInvalid("Invalid MCP schema list");
        }else throw SchemaInvalid("Unsupported MCP schema keyword or value");
    }
}
#endif
void evaluate_schema(const std::string& schema,std::optional<std::string> instance,McpToolClient::Deadline deadline,std::stop_token cancel={}){
#ifdef _WIN32
    SchemaWorker().evaluate(schema,std::move(instance),deadline,cancel);
#else
    if(cancel.stop_requested() || std::chrono::steady_clock::now()>=deadline)
        throw SchemaEvaluationCancelled("MCP validation cancelled");
    if(schema.size()>4096)throw SchemaInvalid("Unsupported peer schema");
    const auto trusted=Json::parse(mcp_compact_object(schema));
    const bool desktop_read=trusted==desktop::agent_schema(false)||trusted==desktop::agent_schema(true);
    if(!desktop_read&&trusted!=browser_check_schema()&&trusted!=browser_schema())
        check_structural_schema(trusted);
    if(instance&&instance->size()>65536)throw SchemaArgumentsInvalid("MCP arguments exceed validation limits");
    JsonSchema compiled(schema);
    if(instance)compiled.validate_object(*instance);
#endif
}
void validate_elicitation_request(const Json& request,McpToolClient::Deadline deadline,std::stop_token cancel){
    if(!request.is_object()||request.value("method",std::string{})!="elicitation/create"||!request.contains("params")||!request["params"].is_object())throw McpProtocolError("Unsupported embedded MCP input request");
    const auto& params=request["params"];
    if(params.value("mode",std::string("form"))!="form"||!params.contains("message")||!params["message"].is_string()||params["message"].get<std::string>().empty()||params["message"].get<std::string>().size()>8192||!params.contains("requestedSchema")||!params["requestedSchema"].is_object())throw McpProtocolError("Invalid MCP form elicitation");
    evaluate_schema(params["requestedSchema"].dump(),std::nullopt,deadline,cancel);
}
std::string validate_elicitation_response(const Json& request,std::string_view source,McpToolClient::Deadline deadline,std::stop_token cancel){
    const auto response=Json::parse(source);if(!response.is_object()||!response.contains("action")||!response["action"].is_string())throw McpProtocolError("Invalid MCP elicitation response");
    const auto action=response["action"].get<std::string>();if(action!="accept"&&action!="decline"&&action!="cancel")throw McpProtocolError("Invalid MCP elicitation action");
    if(action=="accept"){
        if(response.size()!=2||!response.contains("content")||!response["content"].is_object())throw McpProtocolError("Accepted MCP elicitation requires object content");
        const auto& params=request.at("params");evaluate_schema(params.at("requestedSchema").dump(),response["content"].dump(),deadline,cancel);
    }else if(response.size()!=1)throw McpProtocolError("Declined MCP elicitation cannot contain content");
    return response.dump();
}
}
struct McpToolRegistry::Impl {
    struct Entry {
        EntryKind kind=EntryKind::tool;
        McpToolDescription description;
        std::string peer_name,resource_uri,metadata_json,schema_json,alias,fingerprint;
    };
    McpToolClient& client;PersistenceService& store;McpWorkspace& workspace;
    const std::vector<SecretBytes>* private_credentials;
    bool stale=false;
    std::shared_ptr<std::atomic<bool>> catalogue_invalidated;
    std::vector<WorkspaceToolFolder> admitted_roots;
    std::string config_id,protocol_version;std::int64_t revision;
    std::map<std::string,Entry> entries;
    Impl(McpToolClient& peer,PersistenceService& persistence,McpWorkspace& root,std::string id,std::int64_t version,const std::vector<SecretBytes>* credentials,std::shared_ptr<std::atomic<bool>> invalidated,std::vector<WorkspaceToolFolder> roots):client(peer),store(persistence),workspace(root),private_credentials(credentials),catalogue_invalidated(std::move(invalidated)),admitted_roots(std::move(roots)),config_id(std::move(id)),revision(version) {}
    Json approval_binding(const Entry& entry) const {
        if(entry.kind==EntryKind::tool)return {{"server_config_id",config_id},{"config_revision",revision},
            {"peer_tool",entry.peer_name},{"alias",entry.alias},{"catalogue_fingerprint",entry.fingerprint},
            {"protocol_version",protocol_version},{"input_schema_json",entry.schema_json},
            {"output_schema_json",entry.description.output_schema_json?Json(*entry.description.output_schema_json):Json(nullptr)},
            {"annotations_json",entry.description.annotations_json}};
        Json binding={{"server_config_id",config_id},{"config_revision",revision},{"kind",kind_name(entry.kind)},
            {"peer_name",entry.peer_name},{"alias",entry.alias},{"catalogue_fingerprint",entry.fingerprint},
            {"protocol_version",protocol_version},{"input_schema_json",entry.schema_json},
            {"output_schema_json",entry.description.output_schema_json?Json(*entry.description.output_schema_json):Json(nullptr)},
            {"annotations_json",entry.description.annotations_json},{"metadata_json",entry.metadata_json}};
        if(entry.kind==EntryKind::resource)binding["resource_uri"]=entry.resource_uri;
        return binding;
    }
};
McpToolRegistry::McpToolRegistry(McpToolClient& client,PersistenceService& store,McpWorkspace& workspace,
    std::string id,std::int64_t revision,McpToolClient::Deadline deadline,std::stop_token cancel,const std::vector<SecretBytes>* private_credentials,std::shared_ptr<std::atomic<bool>> catalogue_invalidated,std::vector<WorkspaceToolFolder> admitted_roots):impl_(std::make_unique<Impl>(client,store,workspace,std::move(id),revision,private_credentials,std::move(catalogue_invalidated),std::move(admitted_roots))) {
    auto& state=*impl_;
    if(state.config_id.empty() || state.config_id.size()>128 || state.config_id.find('\0')!=std::string::npos || revision<=0)throw std::invalid_argument("Invalid trusted MCP configuration identity");
    if(!client.ready())throw McpProtocolError("MCP discovery requires a ready owned client");
    if(state.admitted_roots.empty())state.admitted_roots.push_back({workspace.identity(),workspace.root_path()});
    // Re-open and identity-check every advertised folder. Membership IDs are
    // opaque; the MCP peer sees only canonical file URIs and display names.
#ifdef _WIN32
    WorkspaceToolSet verified_roots(workspace.identity(),1,state.admitted_roots);
    if(verified_roots.folders().front().folder_id!=workspace.identity()||verified_roots.folders().front().root!=workspace.root_path())
#else
    if(state.admitted_roots.size()!=1 || state.admitted_roots.front().folder_id!=workspace.identity() ||
       state.admitted_roots.front().root!=workspace.root_path() ||
       PosixWorkspaceFiles(workspace.root_path()).identity()!=workspace.identity())
#endif
        throw ToolAccessDenied("MCP roots do not match the admitted primary workspace folder");
    state.protocol_version=client.server().protocol_version;
    const auto capabilities=Json::parse(client.server().capabilities_json);
    std::set<std::string> identities;std::size_t bytes=0;
    const auto add=[&](Impl::Entry entry){
        if(state.entries.size()>=256||!identities.insert(std::string(kind_name(entry.kind))+"\n"+entry.peer_name).second)throw McpProtocolError("Excessive or duplicate MCP registry entry");
        if(reflects_credential(entry.peer_name,state.private_credentials)||reflects_credential(entry.metadata_json,state.private_credentials)||reflects_credential(entry.schema_json,state.private_credentials)||reflects_credential(entry.description.description,state.private_credentials))throw McpProtocolError("MCP server metadata reflected a configured credential");
        bytes+=entry.peer_name.size()+entry.metadata_json.size()+entry.schema_json.size()+entry.description.description.size();
        if(bytes>4*1024*1024)throw McpProtocolError("MCP registry descriptions exceed limits");
        evaluate_schema(entry.schema_json,{},deadline,cancel);if(entry.description.output_schema_json)evaluate_schema(*entry.description.output_schema_json,{},deadline,cancel);
        entry.fingerprint=digest(Json{{"config_id",state.config_id},{"config_revision",revision},{"protocol_version",state.protocol_version},{"kind",kind_name(entry.kind)},{"peer_name",entry.peer_name},{"metadata_json",entry.metadata_json},{"schema_json",entry.schema_json}}.dump());
        entry.alias="mcp_"+entry.fingerprint.substr(0,48);const auto alias=entry.alias;
        if(!state.entries.emplace(alias,std::move(entry)).second)throw McpProtocolError("MCP alias collision");
    };
    const auto collect=[&](EntryKind kind){
        const auto capability=kind==EntryKind::tool?"tools":kind==EntryKind::resource?"resources":"prompts";
        if(!capabilities.contains(capability))return;
        std::optional<std::string> cursor;std::set<std::string> cursors;
        for(std::size_t page_number=0;page_number<32;++page_number){
            if(kind==EntryKind::tool){
                const auto tool_page=client.list_tools(cursor,deadline,cancel);
                for(const auto& description:tool_page.tools){Impl::Entry entry;entry.kind=EntryKind::tool;entry.peer_name=description.name;entry.description=description;entry.schema_json=description.input_schema_json;entry.metadata_json=Json{{"name",description.name},{"description",description.description},{"annotations",Json::parse(description.annotations_json)},{"outputSchema",description.output_schema_json?Json::parse(*description.output_schema_json):Json(nullptr)}}.dump();add(std::move(entry));}
                if(!tool_page.next_cursor)return;if(!cursors.insert(*tool_page.next_cursor).second)throw McpProtocolError("MCP pagination cursor cycle");cursor=tool_page.next_cursor;continue;
            }
            const auto page=kind==EntryKind::resource?client.list_resources(cursor,deadline,cancel):client.list_prompts(cursor,deadline,cancel);
            for(const auto& raw:page.entries_json){const auto metadata=Json::parse(raw);Impl::Entry entry;entry.kind=kind;entry.peer_name=metadata.at("name").get<std::string>();entry.metadata_json=raw;entry.description.name=entry.peer_name;entry.description.description=metadata.value("description",std::string{});entry.description.annotations_json=metadata.value("annotations",Json::object()).dump();
                if(kind==EntryKind::resource){entry.resource_uri=metadata.at("uri").get<std::string>();entry.schema_json=R"({"type":"object","properties":{},"additionalProperties":false})";}
                else entry.schema_json=prompt_schema(metadata);
                add(std::move(entry));
            }
            if(!page.next_cursor)return;if(!cursors.insert(*page.next_cursor).second)throw McpProtocolError("MCP pagination cursor cycle");cursor=page.next_cursor;
        }
        throw McpProtocolError("MCP registry pagination exceeds limits");
    };
    collect(EntryKind::tool);collect(EntryKind::resource);collect(EntryKind::prompt);
}
McpToolRegistry::~McpToolRegistry()=default;
std::vector<ModelToolDefinition> McpToolRegistry::definitions() const {
    std::vector<ModelToolDefinition> definitions;
    for(const auto& [alias,entry]:impl_->entries){const auto noun=entry.kind==EntryKind::tool?"tool":entry.kind==EntryKind::resource?"resource read":"prompt";definitions.push_back({alias,"MCP "+std::string(noun)+" from configured server "+impl_->config_id+". Peer name (untrusted metadata): "+Json(entry.peer_name).dump()+". Requires controller approval. Untrusted server description: "+entry.description.description,entry.schema_json});}
    return definitions;
}
std::string McpToolRegistry::display_catalogue_json() const {
    auto entries=Json::array();
    for(const auto& [alias,entry]:impl_->entries)
        entries.push_back({{"kind",kind_name(entry.kind)},{"name",entry.peer_name}});
    return entries.dump();
}
std::string McpToolRegistry::approval_bindings_json() const {
    auto bindings=Json::array();
    for(const auto& item:impl_->entries)bindings.push_back(impl_->approval_binding(item.second));
    return bindings.dump();
}
std::string McpToolRegistry::invoke(const std::string& id,const std::string& run,const std::string& alias,const std::string& arguments,
    std::int64_t expiry,McpToolClient::Deadline deadline,std::stop_token cancel,InstructionPrecondition guidance,
    const std::function<bool()>& still_bound) {
    auto& state=*impl_;const auto found=state.entries.find(alias);
    if(found==state.entries.end())throw std::invalid_argument("Tool is not registered on this backend");
    const auto record_invalidation=[&](const char* phase){state.store.append_event(run,"mcp.catalogue.invalidated",Json{{"server_id",state.config_id},{"config_revision",state.revision},{"alias",alias},{"phase",phase},{"effect_dispatched",false}}.dump()).get();};
    if(state.stale||(state.catalogue_invalidated&&state.catalogue_invalidated->load(std::memory_order_acquire))){
        record_invalidation("before_proposal");throw McpCatalogueChanged("MCP catalogue changed before proposal; no effect occurred");
    }
    const auto& entry=found->second;evaluate_schema(entry.schema_json,arguments,deadline,cancel);
    const auto approved=mcp_compact_object(arguments);
    if(!state.client.ready())throw McpEffectNotDispatched("MCP peer is unavailable before proposal");
    auto proposal=state.approval_binding(entry);proposal["arguments_json"]=approved;
    guidance.validate();if(!guidance.metadata_json.empty())proposal["instructions"]=Json::parse(guidance.metadata_json);
    OperationSpec spec{run,state.workspace.identity(),"mcp_tool",proposal.dump(),{"mcp-server:"+state.config_id}};
    PermissionWaiter(state.store).acquire(id,spec,expiry,cancel,{},still_bound);
    // Once claimed, even result-encoding/allocation failures must leave a
    // fail-stop recovery signal, never a generic run failure or lost claim.
    try {
    auto finish=[&](OperationState outcome,const std::string& result) {
        try{state.store.finish_operation(id,outcome,result).get();}
        catch(...){throw McpOutcomeUnrecorded("MCP outcome could not be recorded; stop execution and recover the claim");}
    };
    if(state.stale||(state.catalogue_invalidated&&state.catalogue_invalidated->load(std::memory_order_acquire))){
        record_invalidation("after_approval");finish(OperationState::failed,R"({"reason":"mcp_catalogue_changed_before_dispatch"})");
        throw McpCatalogueChanged("MCP catalogue changed after approval; no effect occurred");
    }
    if(cancel.stop_requested() || std::chrono::steady_clock::now()>=deadline) {
        finish(OperationState::failed,R"({"reason":"stopped_before_mcp_dispatch"})");throw McpEffectNotDispatched("MCP operation stopped before dispatch");
    }
    try{if(guidance.verify)guidance.verify(cancel);}
    catch(const ToolGuidanceChanged&){finish(OperationState::failed,R"({"reason":"repository_instructions_changed_before_mcp_dispatch"})");throw;}
    catch(...){finish(OperationState::failed,R"({"reason":"guidance_unavailable_before_mcp_dispatch"})");throw McpEffectNotDispatched("MCP guidance could not be verified before dispatch");}
    if(entry.kind==EntryKind::tool){
        try{state.stale=!state.client.tool_current(entry.description,deadline,cancel);}
        catch(...){
            state.stale=true;
            finish(OperationState::failed,R"({"reason":"mcp_catalogue_unverified_before_dispatch"})");
            throw McpEffectNotDispatched("MCP tool could not be verified before dispatch");
        }
    }
    if(state.stale||(state.catalogue_invalidated&&state.catalogue_invalidated->load(std::memory_order_acquire))){
        record_invalidation("before_dispatch");finish(OperationState::failed,R"({"reason":"mcp_catalogue_changed_before_dispatch"})");
        throw McpCatalogueChanged("MCP catalogue changed before dispatch; no effect occurred");
    }
    if(cancel.stop_requested()||std::chrono::steady_clock::now()>=deadline){
        finish(OperationState::failed,R"({"reason":"stopped_before_mcp_dispatch"})");
        throw McpEffectNotDispatched("MCP operation stopped during verification");
    }
    McpToolReply reply;McpReadOnlyReply readonly;
    const McpInputFulfillment fulfill_input=[&](std::string_view request_key,std::string_view raw)->std::optional<std::string>{
        const auto request=Json::parse(raw);if(!request.is_object()||!request.contains("method")||!request["method"].is_string())throw McpProtocolError("Invalid embedded MCP input request");
        if(request["method"]=="elicitation/create"){
            validate_elicitation_request(request,deadline,cancel);
            const auto remaining=std::chrono::duration_cast<std::chrono::milliseconds>(deadline-std::chrono::steady_clock::now()).count();
            if(remaining<=0||cancel.stop_requested())return std::nullopt;
            McpInputRequestSpec pending;pending.id=mcp_input_id();pending.run_id=run;pending.operation_id=id;pending.server_config_id=state.config_id;pending.config_revision=state.revision;pending.peer_tool=entry.peer_name;pending.request_key=std::string(request_key);pending.request_json=request.dump();pending.expires_unix_ms=unix_ms()+std::min<std::int64_t>(remaining,3600000);
            const auto pending_id=pending.id;state.store.publish_mcp_input_request(std::move(pending)).get();
            for(;;){
                if(cancel.stop_requested()){state.store.retire_mcp_input_request(pending_id,"cancelled").get();return Json{{"action","cancel"}}.dump();}
                if(std::chrono::steady_clock::now()>=deadline){state.store.retire_mcp_input_request(pending_id,"expired").get();return Json{{"action","cancel"}}.dump();}
                const auto current=state.store.mcp_input_request(pending_id).get();
                if(current.state=="answered")return validate_elicitation_response(request,current.response_json,deadline,cancel);
                if(current.state!="waiting")return Json{{"action","cancel"}}.dump();
                std::this_thread::sleep_for(std::chrono::milliseconds(50));
            }
        }
        if(request["method"]!="roots/list")return std::nullopt;
        auto roots=Json::array();for(const auto& folder:state.admitted_roots){
            const auto slash=folder.root.find_last_of("/\\");const auto name=slash==std::string::npos?folder.root:folder.root.substr(slash+1);
            roots.push_back({{"uri",file_uri(folder.root)},{"name",name}});
        }
        return Json{{"roots",std::move(roots)}}.dump();
    };
    if(guidance.before_effect){try{guidance.before_effect(id,cancel);}catch(...){finish(OperationState::failed,R"({"reason":"backend_authority_unavailable_before_mcp_dispatch"})");throw McpEffectNotDispatched("Backend authority rejected MCP dispatch before send");}}
    try {if(entry.kind==EntryKind::tool)reply=state.client.call_tool(entry.peer_name,approved,deadline,cancel,fulfill_input);else if(entry.kind==EntryKind::resource)readonly=state.client.read_resource(entry.resource_uri,deadline,cancel);else readonly=state.client.get_prompt(entry.peer_name,approved,deadline,cancel);}
    catch(const McpDispatchFailure& failure) {
        if(entry.kind!=EntryKind::tool){finish(OperationState::failed,Json{{"reason","mcp_read_failed"},{"request_id",failure.request_id}}.dump());throw McpReadFailed("MCP read did not complete; no result was exposed");}
        finish(failure.possibly_sent?OperationState::uncertain:OperationState::failed,Json{{"reason",failure.possibly_sent?"mcp_dispatch_outcome_unknown":"mcp_not_dispatched"},{"request_id",failure.request_id}}.dump());
        if(failure.possibly_sent)throw McpEffectUncertain("MCP effect is uncertain; quarantine remains in force");
        throw McpEffectNotDispatched("MCP request was not dispatched");
    }
    catch(...) {if(entry.kind!=EntryKind::tool){finish(OperationState::failed,R"({"reason":"mcp_read_failed"})");throw McpReadFailed("MCP read did not complete; no result was exposed");}finish(OperationState::uncertain,R"({"reason":"unexpected_mcp_dispatch_failure"})");throw McpEffectUncertain("Unexpected MCP dispatch failure; quarantine remains in force");}
    if(entry.kind==EntryKind::tool&&reflects_credential(reply.response_json,state.private_credentials)){finish(OperationState::uncertain,Json{{"reason","mcp_secret_reflection"},{"request_id",reply.request_id}}.dump());throw McpEffectUncertain("MCP peer reflected a configured credential; quarantine remains in force");}
    if(entry.kind==EntryKind::tool&&reply.input_required){
        finish(OperationState::uncertain,Json{{"reason","mcp_additional_input_required"},{"request_id",reply.request_id},{"response_json",reply.response_json}}.dump());
        throw McpEffectUncertain("MCP requested additional input; xMind has recorded the unresolved operation and will not replay it without a continuation owner");
    }
    if(entry.kind!=EntryKind::tool&&reflects_credential(readonly.response_json,state.private_credentials)){finish(OperationState::failed,Json{{"reason","mcp_secret_reflection"},{"request_id",readonly.request_id}}.dump());throw McpReadFailed("MCP peer reflected a configured credential; no result was exposed");}
    if(entry.kind!=EntryKind::tool){
        try{const auto result=Json{{"operation_id",id},{"request_id",readonly.request_id},{"server_config_id",state.config_id},{"config_revision",state.revision},{"kind",kind_name(entry.kind)},{"acknowledged_by_peer",true},{"independently_verified",false},{"response_json",readonly.response_json}}.dump();finish(OperationState::succeeded,result);return result;}
        catch(const McpOutcomeUnrecorded&){throw;}catch(...){throw McpOutcomeUnrecorded("Acknowledged MCP read outcome could not be recorded; recovery is required");}
    }
    try {
        // Preserve the request identity and quarantine unsuccessful effects.
        if(reply.is_error)throw McpEffectUncertain("MCP peer reported a tool error with unknown effects");
        if(entry.description.output_schema_json) {
            const auto content=mcp_object_member(reply.result_json,"structuredContent");
            if(!content)throw SchemaArgumentsInvalid("MCP output schema requires structured content");
            // After a received acknowledgement, finish validating/journaling
            // its actual outcome despite run cancellation, within a fresh
            // independent bounded worker budget. Do not discard or replay it.
            evaluate_schema(*entry.description.output_schema_json,*content,std::chrono::steady_clock::now()+std::chrono::seconds(2));
        }
    }catch(const SchemaArgumentsInvalid&) {finish(OperationState::uncertain,Json{{"reason","mcp_output_schema_rejected"},{"request_id",reply.request_id}}.dump());throw McpEffectUncertain("MCP output was rejected; quarantine remains in force");}
    catch(const McpEffectUncertain&) {
        // Reconciliation needs the correlated JSON-RPC error flag. Keep only
        // those fields from the validated response, excluding peer payloads.
        Json record={{"reason","mcp_peer_reported_tool_error"},{"request_id",reply.request_id},{"response_redacted",true}};
        const auto wire=Json::parse(reply.response_json,nullptr,false);
        if(wire.is_object()&&wire.contains("jsonrpc")&&wire.contains("id")&&wire.contains("result")&&
           !wire.contains("error")&&wire["result"].is_object()&&wire["result"].contains("isError")&&
           wire["result"]["isError"]==true&&wire["result"].contains("content")&&wire["result"]["content"].is_array()&&
           wire["jsonrpc"]=="2.0"&&wire["id"]==reply.request_id){
            record["response_json"]=Json{{"jsonrpc",wire["jsonrpc"]},{"id",wire["id"]},
                {"result",{{"isError",wire["result"]["isError"]},{"content",Json::array()}}}}.dump();
        }
        finish(OperationState::uncertain,record.dump());
        throw;
    }
    catch(...) {finish(OperationState::uncertain,Json{{"reason","mcp_output_validation_unavailable"},{"request_id",reply.request_id}}.dump());throw McpEffectUncertain("MCP output validation did not complete; quarantine remains in force");}
    try {
        const auto result=Json{{"operation_id",id},{"request_id",reply.request_id},{"server_config_id",state.config_id},{"config_revision",state.revision},{"acknowledged_by_peer",true},{"independently_verified",false},{"response_json",reply.response_json}}.dump();
        finish(OperationState::succeeded,result);return result;
    }catch(const McpOutcomeUnrecorded&){throw;}
    catch(...){throw McpOutcomeUnrecorded("Acknowledged MCP outcome could not be encoded; recovery is required");}
    }catch(const McpOutcomeUnrecorded&){throw;}
    catch(const ToolGuidanceChanged&){throw;}
    catch(const McpEffectUncertain&){throw;}
    catch(const McpEffectNotDispatched&){throw;}
    catch(const McpReadFailed&){throw;}
    catch(const McpCatalogueChanged&){throw;}
    catch(...){throw McpOutcomeUnrecorded("Claimed MCP outcome could not be encoded or recorded; recovery is required");}
}
}

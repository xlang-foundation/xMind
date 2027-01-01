#include "agentflow/saved_test_counts.hpp"
#include "agentflow/application_receipt.hpp"
#include "browser_session.hpp"
#include "view_delete_routes.hpp"
#include "connection_binding_values.hpp"
#include "connection_run_input.hpp"
#include "application_grants.hpp"
#include "agentflow/http_server.hpp"
#include "agentflow/watch_protocol.hpp"
#include "agentflow/context_records.hpp"
#include "agentflow/session_inbox.hpp"
#include <initializer_list>
#include <functional>
#include <utility>
#include <algorithm>
#include "agentflow/edit_executor.hpp"
#include "agentflow/provider_setup.hpp"
#include "agentflow/provider_profile_setup.hpp"
#include "agentflow/provider_yaml_config.hpp"
#if defined(_WIN32)
#include "agentflow/connection_profiles.hpp"
#include "agentflow/remote_connection_authentication.hpp"
#include "remote_event_values.hpp"
#include "remote_snapshot_values.hpp"
#include "agentflow/connection_binding.hpp"

#include "agentflow/mcp_configuration.hpp"
#include "agentflow/context_records.hpp"
#endif
#include "agentflow/graph_service.hpp"
#include "agentflow/dynamic_plan.hpp"
#include "agentflow/a2a_task_control.hpp"
#include "agentflow/backend_owner_control.hpp"
#include "agentflow/mcp_oauth_setup.hpp"
#include "agentflow/mcp_resource_catalog.hpp"
#include "agentflow/http_stream_transport.hpp"
#include "agentflow/command_context.hpp"
#include "agentflow/agent_permission_grants.hpp"
#include "agentflow/schema_worker.hpp"
#ifndef _WIN32
#include "posix_mcp_schema.hpp"
#endif
#if defined(_WIN32)
#include "agentflow/a2a_client.hpp"
#include "agentflow/a2a_agent_registry.hpp"
#endif
#include "httplib.h"
#include "native_request_router.hpp"
#include "nlohmann/json.hpp"
#include <charconv>
#include <iomanip>
#include <random>
#include <sstream>
#include <set>
#include <atomic>
#include <thread>
#include <chrono>
#include <regex>
#include <optional>
#include <mutex>
#include <condition_variable>
#include <map>
#include <span>
#include <string_view>
#include <filesystem>
#if defined(_WIN32)
#include "agentflow/view_sessions.hpp"
#include "agentflow/vcs_service.hpp"
#include "agentflow/pty_sessions.hpp"
#else
#include <unistd.h>
#endif

namespace agentflow {
namespace {
using Json=nlohmann::json;
using Request=httplib::Request;
using Response=httplib::Response;
void reply(Response& response,const Json& body,int status=200) {
    response.status=status;response.set_content(body.dump(),"application/json");
    response.set_header("Cache-Control","no-store");response.set_header("X-Content-Type-Options","nosniff");
}
std::string inbox_claim_filter(const Request& request) {
    if(request.target.find('?')==std::string::npos&&request.params.empty())return {};
    const auto id=request.get_param_value("claimed_id");
    if(request.params.size()!=1||id.empty()||id.size()>128||!request.body.empty()||
       id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")!=std::string::npos||
       !request.target.ends_with("?claimed_id="+id))throw std::invalid_argument("Invalid inbox claim filter");
    return id;
}
bool equal_token(const std::string& a,const std::string& b) {
    std::size_t difference=a.size()^b.size();
    for(std::size_t i=0;i<b.size();++i) difference|=static_cast<unsigned char>(b[i])^(i<a.size()?static_cast<unsigned char>(a[i]):0);
    return difference==0;
}
Json body(const Request& request,std::initializer_list<const char*> allowed) {
    if(request.get_header_value("Content-Type")!="application/json") throw std::invalid_argument("Use application/json");
    std::vector<std::set<std::string>> fields;
    auto value=Json::parse(request.body,[&](int depth,Json::parse_event_t event,Json& parsed) {
        if(depth>64) throw std::invalid_argument("Request JSON nesting exceeds limits");
        if(event==Json::parse_event_t::object_start) fields.emplace_back();
        else if(event==Json::parse_event_t::object_end) fields.pop_back();
        else if(event==Json::parse_event_t::key && !fields.back().insert(parsed.get<std::string>()).second) throw std::invalid_argument("Duplicate request field");
        return true;
    });
    if(!value.is_object()) throw std::invalid_argument("Expected a JSON object");
    for(auto it=value.begin();it!=value.end();++it) {
        bool known=false;for(const auto* key:allowed) if(it.key()==key) known=true;
        if(!known) throw std::invalid_argument("Unknown request field");
    }
    return value;
}
using connection_input::string_field;
Json session_skill_metadata(const std::string& session,const WorkspaceSessionSkills& value){return connection_values::session_skills(session,value);}
Json agent_metadata(const AgentDefinitionMetadata& value){return connection_values::agent_metadata(value);}
Json session_agent_metadata(const std::string& session,const SessionAgentState& value){return connection_values::session_agent(session,value);}
Json access_metadata(const SessionAccessMode& value){return {{"session_id",value.session_id},{"workspace_id",value.workspace_id},{"revision",value.revision},{"mode",value.mode}};}
Json session_model_metadata(const std::string& session,const SessionModelState& value){return connection_values::session_model(session,value);}
using connection_input::profile_admission;
using connection_input::workspace_admission;
using connection_input::prompt_file_attachments;
using connection_input::identifier;
std::string strict_context_model_query(const Request& request) {
    // Params cannot establish uniqueness: pinned cpp-httplib removes identical
    // raw key/value pairs before populating that decoded collection.
    const auto marker=request.target.find('?');
    if(marker==std::string::npos){if(!request.params.empty())throw std::invalid_argument("Invalid context model query");return {};}
    const auto query=std::string_view(request.target).substr(marker+1);
    if(query.empty()||query.size()>1024||query.find('&')!=std::string_view::npos)
        throw std::invalid_argument("Invalid context model query");
    const auto equal=query.find('=');
    if(equal==std::string_view::npos||equal==0||equal+1==query.size()||query.find('=',equal+1)!=std::string_view::npos)
        throw std::invalid_argument("Invalid context model query");
    const auto decode=[](std::string_view encoded,std::size_t limit){
        std::string value;value.reserve(std::min(encoded.size(),limit));
        const auto hex=[](unsigned char byte)->int{if(byte>='0'&&byte<='9')return byte-'0';if(byte>='a'&&byte<='f')return byte-'a'+10;if(byte>='A'&&byte<='F')return byte-'A'+10;return -1;};
        for(std::size_t i=0;i<encoded.size();++i){unsigned char byte=static_cast<unsigned char>(encoded[i]);
            if(byte=='%'){if(encoded.size()-i<3)throw std::invalid_argument("Invalid context model query");const auto high=hex(static_cast<unsigned char>(encoded[i+1])),low=hex(static_cast<unsigned char>(encoded[i+2]));if(high<0||low<0)throw std::invalid_argument("Invalid context model query");byte=static_cast<unsigned char>((high<<4)|low);i+=2;}
            else if(byte=='+')byte=' ';
            if(byte<=32||byte>=127||value.size()>=limit)throw std::invalid_argument("Invalid context model query");value.push_back(static_cast<char>(byte));
        }
        return value;
    };
    const auto key=decode(query.substr(0,equal),8),model=decode(query.substr(equal+1),256);
    if(key!="model_id"||model.empty()||model.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:/-")!=std::string::npos||
       request.params.size()!=1||!request.has_param("model_id")||request.get_param_value("model_id")!=model)
        throw std::invalid_argument("Invalid context model query");
    return model;
}
std::string workspace_browse_path(const Request& request){
    const auto marker=request.target.find('?');if(marker==std::string::npos){if(!request.params.empty())throw std::invalid_argument("Invalid workspace browsing query");return ".";}
    const auto query=std::string_view(request.target).substr(marker+1);
    if(query.size()<6||query.size()>393216||!query.starts_with("path=")||query.find('&')!=std::string_view::npos||query.find('=',5)!=std::string_view::npos||
       request.params.size()!=1||!request.has_param("path"))throw std::invalid_argument("Invalid workspace browsing query");
    auto path=request.get_param_value("path");if(path.empty()||path.size()>131072||path.find('\0')!=std::string::npos)throw std::invalid_argument("Invalid workspace browsing path");return path;
}
std::int64_t graph_revision(const Json& value,const char* field) {
    if(!value.contains(field) || !value[field].is_number_integer() || value[field]<1 || value[field]>9007199254740991)throw std::invalid_argument("Invalid graph revision");
    return value[field].get<std::int64_t>();
}
void plan_input_json(const std::string& source){
    if(source.size()>16384)throw std::invalid_argument("Plan human input exceeds limits");
    std::vector<std::set<std::string>> fields;
    const auto value=Json::parse(source,[&](int depth,Json::parse_event_t event,Json& parsed){
        if(depth>64)throw std::invalid_argument("Plan human input nesting exceeds limits");
        if(event==Json::parse_event_t::object_start)fields.emplace_back();
        else if(event==Json::parse_event_t::object_end)fields.pop_back();
        else if(event==Json::parse_event_t::key&&!fields.back().insert(parsed.get<std::string>()).second)throw std::invalid_argument("Duplicate plan human input field");
        return true;
    });
    if(!value.is_object())throw std::invalid_argument("Plan human input must be a JSON object");
}
std::string new_id() {
    std::random_device random;std::ostringstream value;
    value<<std::hex<<std::setfill('0');for(int i=0;i<4;++i) value<<std::setw(8)<<random();
    return value.str();
}
Json encode(const McpInputRequest& value){return {{"id",value.id},{"run_id",value.run_id},{"operation_id",value.operation_id},{"server_config_id",value.server_config_id},{"config_revision",value.config_revision},{"peer_tool",value.peer_tool},{"request_json",value.request_json},{"state",value.state},{"expires_unix_ms",value.expires_unix_ms},{"published_event_seq",value.published_event_seq}};}
void validate_mcp_input_response(const McpInputRequest& pending,const std::string& source){
    const auto response=Json::parse(source);if(!response.is_object()||!response.contains("action")||!response["action"].is_string())throw std::invalid_argument("MCP response requires an action");
    const auto action=response["action"].get<std::string>();if(action!="accept"&&action!="decline"&&action!="cancel")throw std::invalid_argument("MCP response action must be accept, decline or cancel");
    const auto request=Json::parse(pending.request_json);if(request.value("method",std::string{})!="elicitation/create"||!request.contains("params")||!request["params"].is_object()||!request["params"].contains("requestedSchema")||!request["params"]["requestedSchema"].is_object())throw Conflict("MCP elicitation request is no longer valid");
    if(action=="accept"){
        if(response.size()!=2||!response.contains("content")||!response["content"].is_object())throw std::invalid_argument("Accepted MCP response requires object content");
#if defined(_WIN32)
        SchemaWorker().evaluate(request["params"]["requestedSchema"].dump(),response["content"].dump(),std::chrono::steady_clock::now()+std::chrono::seconds(2));
#else
        validate_posix_mcp_form(request["params"]["requestedSchema"],response["content"]);
#endif
    }else if(response.size()!=1)throw std::invalid_argument("Declined MCP response cannot contain content");
}
Json encode(const Session& value) {Json result={{"id",value.id},{"title",value.title}};if(!value.parent_id.empty()){result["parent_id"]=value.parent_id;result["fork"]={{"session_id",value.parent_id},{"boundary_type",value.fork_boundary_type},{"message_id",value.fork_boundary_sequence?Json("msg_"+std::to_string(*value.fork_boundary_sequence)):Json(nullptr)}};}return result;}
Json encode(const SessionInboxItem& value){return connection_values::inbox_item(value);}
Json encode(const Run& value) {Json result={{"id",value.id},{"session_id",value.session_id},{"state",to_string(value.state)},
    {"parent_id",value.parent_id},{"node_id",value.node_id},{"graph_root",value.graph_root}};if(!value.provider_context_json.empty())result["provider_context"]=Json::parse(value.provider_context_json);return result;}
Json encode(const OwnedChildRecord& value){Json result={{"run",encode(value.run)},{"kind",value.kind},{"batch_id",value.batch_id},{"task_id",value.task_id},{"preset_id",value.preset_id},{"preset_revision",value.preset_revision}};if(value.kind=="dynamic_agent"||value.kind=="dynamic_tool"){result["plan_id"]=value.plan_id;result["node_label"]=value.node_label;result["claim_id"]=value.claim_id;result["definition_revision"]=value.definition_revision;result["claim_revision"]=value.claim_revision;}return result;}
Json public_usage(const Json& value){return connection_values::public_usage(value);}
Json public_response(const std::string& actual){
    const auto source=Json::parse(actual);Json result=Json::object();
    if(source.contains("model")&&source["model"].is_string()&&source["model"].get_ref<const std::string&>().size()<=256)result["model"]=source["model"];
    if(source.contains("usage")){auto usage=public_usage(source["usage"]);if(!usage.empty())result["usage"]=std::move(usage);}
    for(const auto* field:{"elapsed_ms","first_token_ms"})if(source.contains(field)&&source[field].is_number_integer()&&source[field]>=0&&source[field]<=9007199254740991)result[field]=source[field];
    return result;
}
Json context_record(const ContextControlSnapshot& value){return connection_values::context_record(value);}
Json public_plan(const DynamicPlanRecord& value){
    const auto decision=inspect_dynamic_plan(value);Json result={{"id",value.id},{"root_run_id",value.root_run_id},{"revision",value.revision},{"state_sequence",value.state_sequence},{"state",value.state},{"ready",decision.ready},{"blocked",decision.blocked},{"claimed",decision.claimed},{"waiting_human",decision.waiting_human},{"finished",decision.finished},{"report_ready",decision.report_ready},{"halted",decision.halted},{"retired_labels",value.retired_labels},{"planned_children_reserved",value.planned_children_reserved},{"planned_humans_reserved",value.planned_humans_reserved},{"humans_published",value.humans_published},{"nodes",Json::array()}};
    auto state=[](DynamicNodeState value){switch(value){case DynamicNodeState::pending:return "pending";case DynamicNodeState::blocked:return "blocked";case DynamicNodeState::claimed:return "claimed";case DynamicNodeState::waiting_human:return "waiting_human";case DynamicNodeState::settled:return "settled";case DynamicNodeState::skipped:return "skipped";case DynamicNodeState::cancelled:return "cancelled";case DynamicNodeState::uncertain:return "uncertain";}throw DatabaseError("Invalid actual plan node state");};
    for(const auto& n:value.nodes){const auto type=n.definition.kind==DynamicNodeKind::agent?"agent":n.definition.kind==DynamicNodeKind::tool?"tool":"human";Json node={{"id",n.definition.label},{"type",type},{"backend_node_id",n.backend_node_id},{"definition_revision",n.definition_revision},{"state",state(n.state)},{"protected",n.protected_definition||n.claim_revision>0||n.state==DynamicNodeState::skipped||n.state==DynamicNodeState::cancelled},{"depends_on",Json::array()},{"effect_state",n.effect_state}};
        if(n.definition.kind==DynamicNodeKind::agent){node["objective"]=n.definition.objective;node["preset"]=n.definition.preset_id;node["preset_revision"]=n.definition.preset_revision;}else if(n.definition.kind==DynamicNodeKind::tool){node["tool"]=n.definition.tool;node["arguments_json"]=n.definition.arguments_json;}else node["question"]=n.definition.question;
        for(const auto& edge:n.definition.dependencies)node["depends_on"].push_back({{"task",edge.task},{"require",edge.require==DynamicDependencyRequirement::success?"success":"observed"}});
        if(n.claim_revision){node["claim_revision"]=n.claim_revision;node["claim_id"]=n.claim_id;}if(!n.child_run_id.empty())node["child_run_id"]=n.child_run_id;if(!n.child_state.empty())node["child_state"]=n.child_state;if(!n.human_request_id.empty())node["human_request_id"]=n.human_request_id;if(!n.outcome_json.empty())node["outcome_json"]=n.outcome_json;if(n.settled_event_seq)node["settled_event_seq"]=*n.settled_event_seq;result["nodes"].push_back(std::move(node));
    }return result;
}
Json public_plan_question(const DynamicHumanRequest& h){return {{"id",h.id},{"plan_id",h.plan_id},{"root_run_id",h.root_run_id},{"label",h.label},{"backend_node_id",h.backend_node_id},{"question",h.question},{"state",h.state},{"definition_revision",h.definition_revision},{"published_event_seq",h.published_event_seq},{"expires_unix_ms",h.expires_unix_ms},{"input_json",h.input_json},{"input_event_seq",h.input_event_seq?Json(*h.input_event_seq):Json(nullptr)}};}
Json public_plan_call(const DynamicPlanCallRecord& call){
    const bool pending=!call.conversation_commit_seq&&(call.state=="accepted"||call.state=="report_ready");const auto actual=Json::parse(call.parent_assistant_json);
    Json value={{"id",call.id},{"plan_id",call.plan_id},{"root_run_id",call.root_run_id},{"provider_tool_call_id",call.provider_tool_call_id},{"origin_attempt_id",call.origin_attempt_id},{"name",actual.at("tool_calls").at(0).at("name")},{"state",call.state},{"accepted_revision",call.accepted_revision},{"accepted_event_seq",call.accepted_event_seq},{"result_event_seq",call.result_event_seq?Json(*call.result_event_seq):Json(nullptr)},{"conversation_commit_seq",call.conversation_commit_seq?Json(*call.conversation_commit_seq):Json(nullptr)},{"continuation_attempt_id",call.continuation_attempt_id},{"pending",pending}};
    if(pending)value["response"]=public_response(call.parent_assistant_json);return value;
}
Json public_plan_policy(const DynamicPlanCapabilities& c){
    auto presets=Json::array();for(const auto& p:c.presets)presets.push_back({{"id",p.id},{"revision",p.revision},{"readonly",p.readonly},{"turn_limit",p.turn_limit}});
    return {{"revision",c.revision},{"catalogue_finalized",c.catalogue_finalized},{"limits",{{"max_nodes",c.max_nodes},{"max_revisions",c.max_revisions},{"max_humans",c.max_humans},{"change_bytes",c.change_bytes},{"human_expiry_ms",c.human_expiry_ms},{"max_parent_turns",c.max_parent_turns}}},{"presets",std::move(presets)}};
}
Json public_plan_budget(const RootBudgetRecord& b){return {{"policy_id",b.spec.policy_id},{"policy_revision",b.spec.policy_revision},{"revision",b.revision},{"max_children",b.spec.max_children},{"max_parallel",b.spec.max_parallel},{"max_model_calls",b.spec.max_model_calls},{"wall_limit_ms",b.spec.wall_limit_ms},{"children_admitted",b.children_admitted},{"planned_children_reserved",b.planned_children_reserved},{"model_calls_reserved",b.model_calls_reserved},{"parent_calls_held",b.parent_calls_held},{"parent_model_calls_reserved",b.parent_model_calls_reserved}};}
Json graph_record(const GraphRootRecord& root) {return connection_values::graph_record(root);}

Json encode(const Event& value) {return {{"seq",value.sequence},{"run_id",value.run_id},{"kind",value.kind},{"data",Json::parse(value.json)}};}
Json encode(const Message& value) {return {{"id","msg_"+std::to_string(value.sequence)},{"seq",value.sequence},{"role",value.role},{"data",Json::parse(value.json)}};}
Json encode(const Operation& value) {return connection_values::operation(value);}
void include_saved_counts(Json& rows,PersistenceService& store){
    std::size_t budget=524288;
    for(auto& row:rows){
        if(!budget)break;
        if(row["tool"]!="run_process"||row["state"]!="succeeded"||row.contains("reported_tests"))continue;
        const auto& raw=row.at("result_json").get_ref<const std::string&>();
        if(raw.size()>2*1024*1024)continue;
        const auto result=Json::parse(raw,nullptr,false);
        if(!result.is_object()||!result.contains("truncated")||result["truncated"]!=true)continue;
        auto counts=reported_tests::from_saved(result,row.at("run_id"),row.at("id"),budget,
            [&](const std::string& id,std::size_t bytes){return store.read_process_output(id,"stdout",0,bytes).get();});
        if(!counts.is_null()){
            row["reported_tests"]=std::move(counts);
            row["test_output"]={{"run_id",row.at("run_id")},{"operation_id",row.at("id")},
                                {"stdout_bytes",result.at("stdout").at("byte_count")}};
        }
    }
}
Json encode(const AgentPermissionGrantSnapshot& value) {return connection_values::permission_grants(value);}
Json encode(const EditRecoveryInspection& value) {
    const auto& observed=value.observed;
    const char* match=value.match==EditSnapshotMatch::before?"before":(value.match==EditSnapshotMatch::after?"after":"different");
    Json paths=Json::array();for(const auto& path:value.paths){Json fingerprint=nullptr;if(path.file)fingerprint={{"workspace_id",path.file->workspace_id},{"file_id",path.file->file_id},{"content_sha256",path.file->content_sha256},{"size",path.file->size}};paths.push_back({{"path",path.path},{"exists",path.file.has_value()},{"fingerprint",std::move(fingerprint)}});}
    return {{"operation",encode(value.operation)},{"observed",{{"path",observed.path},{"workspace_id",observed.workspace_id},
        {"file_id",observed.file_id},{"content_sha256",observed.content_sha256},{"size",observed.size}}},
        {"match",match},{"same_file",value.same_file},{"observed_unix_ms",value.observed_unix_ms},
        {"quarantine_released",false},{"action",value.action},{"paths",std::move(paths)}};
}
template<class Values> Json encode_all(const Values& values) {
    auto result=Json::array();for(const auto& value:values) result.push_back(encode(value));return result;
}
std::int64_t cursor(const Request& request) {
    if(!request.has_param("after")) return 0;
    if(request.get_param_value_count("after")!=1) throw std::invalid_argument("Duplicate event cursor");
    const auto value=request.get_param_value("after");std::int64_t number=0;
    const auto parsed=std::from_chars(value.data(),value.data()+value.size(),number);
    if(parsed.ec!=std::errc{} || parsed.ptr!=value.data()+value.size() || number<0) throw std::invalid_argument("Invalid event cursor");
    return number;
}
template<class Handler> auto guard_errors(Handler handler) {
    return [handler=std::move(handler)](const Request& request,Response& response) {
        try {handler(request,response);}
        catch(const NotFound&) {reply(response,{{"detail","Resource not found"}},404);}
        catch(const Conflict& error) {reply(response,{{"detail",error.what()}},409);}
        catch(const PersistenceBusy&) {reply(response,{{"detail","Backend busy; retry later"}},503);}
        catch(const PersistenceClosed&) {reply(response,{{"detail","Backend shutting down"}},503);}
        catch(const BackendQuiesced&) {reply(response,{{"detail","Native backend is quiesced; admission is closed"}},503);}
        catch(const RuntimeGenerationDenied&) {reply(response,{{"detail","Native runtime package cannot be qualified"}},409);}
        catch(const RunBusy&) {reply(response,{{"detail","Agent queue is full"}},503);}
        catch(const ProviderKeyUnavailable& error) {
            reply(response,{{"detail",error.what()},{"code","provider_key_unavailable"}},409);
        }
        catch(const RunUnavailable&) {reply(response,{{"detail","Agent executor is unavailable"}},503);}
#if defined(_WIN32)
        catch(const VcsInitializationFailure& error) {reply(response,{{"detail",error.what()}},error.http_status());}
        catch(const VcsStatusFailure& error) {reply(response,{{"detail",error.what()}},error.http_status());}
#endif
#if defined(_WIN32)
        catch(const A2aRemoteError& error) {reply(response,{{"detail","Remote A2A task request failed"},{"a2a_error_code",error.code}},502);}
#endif
        catch(const ProviderYamlError& error) {
            const char* code="invalid_schema";
            switch(error.code()) {
                case ProviderYamlErrorCode::file_unavailable: code="file_unavailable"; break;
                case ProviderYamlErrorCode::exceeds_limits: code="exceeds_limits"; break;
                case ProviderYamlErrorCode::invalid_utf8: code="invalid_utf8"; break;
                case ProviderYamlErrorCode::invalid_yaml: code="invalid_yaml"; break;
                case ProviderYamlErrorCode::unsupported_yaml: code="unsupported_yaml"; break;
                case ProviderYamlErrorCode::duplicate_field: code="duplicate_field"; break;
                case ProviderYamlErrorCode::invalid_schema: code="invalid_schema"; break;
                case ProviderYamlErrorCode::route_unavailable: code="route_unavailable"; break;
            }
            // These fixed labels never include source YAML, paths, or keys.
            reply(response,{{"detail","Provider YAML configuration rejected"},{"provider_yaml_error_code",code}},400);
        }
        catch(const ProviderHttpError& error) {
            std::string detail="Model discovery provider returned HTTP "+std::to_string(error.status);
            Json result={{"provider_status",error.status}};
            // Pass only the transport's parsed absolute time, never raw headers.
            if((error.status==429||error.status==503)&&error.code!="insufficient_quota"&&
               error.retry_at_ms&&*error.retry_at_ms>0&&*error.retry_at_ms<=253402300799999LL)
                result["retry_at_ms"]=*error.retry_at_ms;
            for(const auto& [name,value]:std::initializer_list<std::pair<const char*,std::string>>{
                {"provider_error_type",error.type},{"provider_error_code",error.code},{"provider_error_param",error.param}}){
                if(!value.empty()){result[name]=value;detail+=" · "+std::string(name)+": "+value;}
            }
            result["detail"]=detail;reply(response,result,502);
        }
        catch(const TransportTimeout&) {reply(response,{{"detail","Model discovery timed out; try again"}},504);}
        catch(const TransportError&) {reply(response,{{"detail","Model discovery failed; check provider access and try again"}},502);}
        catch(const ToolAccessDenied&) {reply(response,{{"detail","Workspace inspection denied"}},403);}
        catch(const ToolGuidanceChanged&) {reply(response,{{"detail","Selected workspace guidance changed or is unavailable; refresh skills"}},409);}
        catch(const ToolFileError&) {reply(response,{{"detail","Workspace file unavailable for inspection"}},409);}
        catch(const Json::exception&) {reply(response,{{"detail","Invalid JSON request"}},400);}
        catch(const std::out_of_range&) {reply(response,{{"detail","Resource not found"}},404);}
        catch(const std::invalid_argument& error) {reply(response,{{"detail",error.what()}},400);}
        catch(...) {reply(response,{{"detail","Backend operation failed"}},500);}
    };
}
}
struct HttpServer::Impl {
#if defined(_WIN32)
    std::unique_ptr<ViewSessions> view_sessions;
#endif
    PersistenceService& persistence;
#if defined(_WIN32)
    ConnectionProfiles connection_profiles;
    RemoteConnectionAuthentication remote_authentication;
    std::unique_ptr<LocalConnectionBindings> owned_connection_bindings;
    LocalConnectionBindings* connection_binding_service=nullptr;
    struct ConnectionHandle {std::string actor;std::shared_ptr<CapturedLocalConnection> value;std::chrono::steady_clock::time_point touched;};
    std::mutex connection_handles_mutex;
    std::map<std::string,ConnectionHandle> connection_handles;
    std::string connection_actor(const Request& request)const{return context_digest(request.get_header_value("Authorization")+"|"+request.get_header_value("X-XMind-View-Origin"));}
    std::shared_ptr<CapturedLocalConnection> connection_handle(const Request& request){std::lock_guard lock(connection_handles_mutex);const auto found=connection_handles.find(request.matches[1]);if(found==connection_handles.end()||std::chrono::steady_clock::now()-found->second.touched>std::chrono::minutes(15)||(!equal_token(request.get_header_value("Authorization"),authorization)&&found->second.actor!=connection_actor(request)))throw NotFound("Connection binding not found");found->second.touched=std::chrono::steady_clock::now();return found->second.value;}
    A2aRemoteAgentRegistry remote_agents;
#endif
    RunExecutor* executor;
    GraphExecution* graph_executor;
    BackendOwnerControl* owner_control;
    McpOAuthSetup* mcp_oauth;
    PtySessions* terminals;
    EditRecoveryReader* recovery;
    std::vector<McpServerMetadata> mcp_servers;
    McpResourceCatalog* mcp_resources=nullptr;
    std::vector<ProcessProfileMetadata> process_profiles;
    AgentInstructionMetadata instructions;
    std::string authorization;
    ApplicationGrants application_grants;
    std::mutex grant_dispatch;
    bool embedded=false;
    std::atomic<bool> stopping=false;
    ProviderSetup* provider_setup=nullptr;
    ProviderProfileSetup* provider_profiles=nullptr;
    std::shared_ptr<SessionInboxService> inbox_service;bool owns_inbox=false;
    std::mutex application_admission_mutex;
    std::mutex vcs_initialization_mutex;
    std::mutex browser_settings_mutex;
    std::atomic<std::size_t> active_streams=0;
    struct StreamLease {
        std::atomic<std::size_t>& active;bool acquired=false;
        explicit StreamLease(std::atomic<std::size_t>& count):active(count){}
        bool acquire(){auto count=active.load();while(count<2){if(active.compare_exchange_weak(count,count+1)){acquired=true;return true;}}return false;}
        ~StreamLease(){if(acquired)active.fetch_sub(1);}
    };
    NativeRequestRouter server;
#if !defined(_WIN32)
    std::map<std::string,std::function<void(const Request&,Response&)>> console_workspaces;
#endif
    int port=-1;
    bool application_token(const std::string& supplied)const{
        return supplied.starts_with("Bearer xma_")&&!equal_token(supplied,authorization);
    }
    bool application_allowed(const Request& request,const ApplicationGrant& grant){
        if(request.has_header("X-XMind-View-Origin")||request.get_header_value_count("Authorization")!=1||
           request.target.substr(0,request.target.find('?'))!=request.path)return false;
        try{
            return grant.matches(ApplicationGrants::binding(executor))&&
                grant.permits(request.method,request.path,[&](const auto& id){
                    return persistence.run(id).get().session_id==grant.session;
                });
        }catch(...){return false;}
    }
    bool owner_admission_open()const{
#if defined(_WIN32)
        if(owner_control)return !owner_control->status().quiesced;
#endif
        return true;
    }

#if defined(_WIN32)
    ConnectionRunRequest connection_run_request(const Request& request){
        if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Run admission does not accept query parameters");
        const auto value=body(request,{"id","session_id","prompt","files","model_id","provider_profile_id","expected_provider_revision","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision","inbox_id"});
        return connection_input::run_request(value,value.contains("id")?std::string{}:new_id());
    }
#endif
    template<class Handler> auto guarded(Handler handler){return guard_errors([this,handler=std::move(handler)](const Request& request,Response& response){
#if defined(_WIN32)
        std::optional<std::shared_lock<std::shared_mutex>> admission;
        // Context status can start counting/index maintenance even on GET.
        if(owner_control&&(request.method!="GET"||std::regex_match(request.path,std::regex(R"(^/v1/sessions/[A-Za-z0-9_-]+/context$)"))))admission.emplace(owner_control->admit());
#endif
        handler(request,response);
    });}
    void event_stream(const Request& request,Response& response,bool graph,bool tree,std::string bound_id={},std::function<Run()> observe_run={},std::function<std::vector<Event>(std::int64_t)> observe_events={},std::function<bool()> bound_live={},Json bound_identity=Json()){
        for(const auto& [name,value]:request.params)if(name!="after")throw std::invalid_argument("Unknown event stream query");
        auto after=cursor(request);
        if(request.get_header_value_count("Last-Event-ID")>1)throw std::invalid_argument("Duplicate stream cursor");
        if(request.has_header("Last-Event-ID")){
            const auto value=request.get_header_value("Last-Event-ID");std::int64_t resumed=0;
            const auto parsed=std::from_chars(value.data(),value.data()+value.size(),resumed);
            if(value.empty()||parsed.ec!=std::errc{}||parsed.ptr!=value.data()+value.size()||resumed<0)throw std::invalid_argument("Invalid stream cursor");
            if(request.has_param("after")&&after!=resumed)throw std::invalid_argument("Conflicting stream cursors");
            after=resumed;
        }
        if(after>9007199254740991LL)throw std::invalid_argument("Stream cursor exceeds public integer limits");
        const auto id=bound_id.empty()?identifier(request.matches[1]):std::move(bound_id);const auto initial=observe_run?observe_run():persistence.run(id).get();
        if(graph){if(!initial.graph_root)throw std::invalid_argument("Expected a graph root");persistence.graph_run(id).get();}
        if((graph||tree)&&!initial.parent_id.empty())throw std::invalid_argument("Tree observation requires a root run");
        if(observe_events){(void)observe_events(after);}
        else if(after){const auto boundary=(graph||tree)?persistence.tree_events(id,after-1,1).get():persistence.event_batch(id,after-1,1).get();if(boundary.empty()||boundary.front().sequence!=after)throw std::invalid_argument("Cursor does not belong to this event stream");}
        auto lease=std::make_shared<StreamLease>(active_streams);
        if(stopping||!lease->acquire()){reply(response,{{"detail","Event stream capacity is busy; reconnect later"}},503);return;}
        const auto supplied=request.get_header_value("Authorization"),view_origin=request.get_header_value("X-XMind-View-Origin");
        const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(25);
        response.set_header("Cache-Control","no-store");response.set_header("X-Content-Type-Options","nosniff");response.set_header("X-Accel-Buffering","no");
        response.set_chunked_content_provider("text/event-stream",[this,id,graph,tree,after,lease,supplied,view_origin,deadline,observe_run,observe_events,bound_live,bound_identity,first=true,written=std::size_t{0}](std::size_t,httplib::DataSink& sink)mutable{
            const auto finish=[&](const char* reason){const auto frame="event: end\ndata: "+Json{{"reason",reason},{"after",after}}.dump()+"\n\n";if(!sink.write(frame.data(),frame.size()))return false;sink.done();return true;};
            const auto heartbeat=std::chrono::steady_clock::now()+std::chrono::seconds(1);
            const auto app_live=[&]{
                if(!application_token(supplied))return true;
                const auto grant=application_grants.lookup(supplied);
                return grant&&grant->matches(ApplicationGrants::binding(executor));
            };
            while(!stopping&&sink.is_writable()){
                try{
#if defined(_WIN32)
                    if(supplied.starts_with("View ")&&!view_sessions->accepts(std::string_view(supplied).substr(5),view_origin))return finish("reauthenticate");
#endif
                    // Read state before the batch: terminal state and final events
                    // are committed together. Drain that batch before ending.
                    if(bound_live&&!bound_live())return finish("interrupted");
                    const auto run=observe_run?observe_run():persistence.run(id).get();
                    if(!app_live())return finish("reauthenticate");
                    if(first){auto observation=Json{{"run",encode(run)},{"after",after},{"scope",graph?"graph":tree?"tree":"run"}};if(!bound_identity.is_null())observation["binding"]=bound_identity;const auto frame="event: observation\ndata: "+observation.dump()+"\n\n";if(!sink.write(frame.data(),frame.size()))return false;first=false;}
                    const auto events=observe_events?observe_events(after):(graph||tree)?persistence.tree_events(id,after,16).get():persistence.event_batch(id,after,16).get();
                    for(const auto& event:events){
                        if(event.sequence<=after||event.sequence>9007199254740991LL)throw std::runtime_error("Invalid persisted event cursor");
                        const auto frame="id: "+std::to_string(event.sequence)+"\nevent: committed\ndata: "+encode(event).dump()+"\n\n";
                        if(frame.size()>16*1024*1024)throw std::runtime_error("Persisted event exceeds stream limit");
                        if(written+frame.size()>32*1024*1024)return finish("reconnect");
                        if(!app_live())return finish("reauthenticate");
                        if(!sink.write(frame.data(),frame.size()))return false;
                        written+=frame.size();after=event.sequence;
                    }
                    if(events.size()<16&&(run.state==RunState::completed||run.state==RunState::failed||run.state==RunState::cancelled))return finish("terminal");
                    if(std::chrono::steady_clock::now()>=deadline)return finish("reconnect");
                    if(!events.empty())return true;
                }catch(...){return finish("interrupted");}
                if(std::chrono::steady_clock::now()>=heartbeat){const std::string frame=": keepalive\n\n";return sink.write(frame.data(),frame.size());}
                std::this_thread::sleep_for(std::chrono::milliseconds(100));
            }
            return false;
        });
    }
    Impl(PersistenceService& store,std::string token,RunExecutor* execution,EditRecoveryReader* inspection,std::vector<McpServerMetadata> configured,std::vector<ProcessProfileMetadata> profiles,AgentInstructionMetadata policy,ProviderSetup* setup,GraphExecution* graphs,ProviderProfileSetup* profile_setup,BackendOwnerControl* owner,McpOAuthSetup* oauth,PtySessions* pty,McpResourceCatalog* resources,LocalConnectionBindings* bindings):persistence(store),
#if defined(_WIN32)
        connection_profiles(store),
        remote_authentication(store,connection_profiles),
        remote_agents(store),
#endif
        executor(execution),graph_executor(graphs),owner_control(owner),mcp_oauth(oauth),terminals(pty),recovery(inspection),mcp_servers(std::move(configured)),mcp_resources(resources),process_profiles(std::move(profiles)),instructions(policy),authorization("Bearer "+token),provider_setup(setup),provider_profiles(profile_setup) {
        validate_local_auth_token(token);
#if defined(_WIN32)
        if(owner_control&&!owner_control->covers(store,execution,graphs))throw std::invalid_argument("Native owner controller does not cover this transport");
#endif
#if defined(_WIN32)
        view_sessions=std::make_unique<ViewSessions>(store,token);
        if(bindings){connection_binding_service=bindings;inbox_service=bindings->inbox_service();}else{inbox_service=std::make_shared<SessionInboxService>(store,execution,owner,setup,profile_setup);owns_inbox=true;owned_connection_bindings=std::make_unique<LocalConnectionBindings>(store,execution,owner,graphs,inbox_service);connection_binding_service=owned_connection_bindings.get();}
#endif
#if !defined(_WIN32)
        inbox_service=std::make_shared<SessionInboxService>(store,execution,owner,setup,profile_setup);owns_inbox=true;
#endif
        server.new_task_queue=[] {return new httplib::ThreadPool(4,4,32);};
        server.set_payload_max_length(1024*1024);
        server.set_read_timeout(5,0);server.set_write_timeout(5,0);server.set_keep_alive_max_count(10);
        // Each keep-alive socket occupies a bounded worker. Release idle
        // clients promptly so a burst from other views/CLI clients can run.
        server.set_keep_alive_timeout(1);
        server.set_pre_routing_handler([this](const Request& request,Response& response) {
            const auto host=request.get_header_value("Host");
            if(request.get_header_value_count("Host")!=1 || (host!="127.0.0.1:"+std::to_string(port) && host!="localhost:"+std::to_string(port))) {
                reply(response,{{"detail","Invalid host"}},400);return httplib::Server::HandlerResponse::Handled;
            }
            if(request.has_header("Origin")) {
                reply(response,{{"detail","Browser origins require a configured view adapter"}},403);return httplib::Server::HandlerResponse::Handled;
            }
            bool authenticated=request.get_header_value_count("Authorization")==1 && equal_token(request.get_header_value("Authorization"),authorization);
#if defined(_WIN32)
            const auto supplied=request.get_header_value("Authorization");
            static const std::regex view_route(R"(^/v1/(health|browser|workspace(/(membership|skills|commands|files|file))?|workspaces|connections(/(select|capabilities|authentication|authenticate|authorized-scopes|scope-session|scope-run|scope-run-events|scope-run-snapshot-open|scope-run-snapshot-read|scope-run-snapshot-observe|scope-run-snapshot-reset|scope-run-event-consumer-open|scope-run-event-consumer-read|scope-run-event-consumer-accept|scope-run-submit|scope-run-cancel|scope-session-create|scope-request|scope-request-reconcile))?|connection-bindings(/[0-9a-f]{32}(/(identity|workspace(/(membership|files|file|find))?|commands|models|providers(/(select|save|models|import))?|graphs|graph-runs(/[A-Za-z0-9_-]+(/(children|resume|human/[A-Za-z0-9_.-]+|invocations/[A-Za-z0-9_-]+/human/[A-Za-z0-9_.-]+))?)?|sessions(/[A-Za-z0-9_-]+(/permissions(/[A-Za-z0-9_-]+/reply)?|/permission-grants(/[A-Za-z0-9_-]+)?|/commands|/model|/messages|/runs/[A-Za-z0-9_-]+/(history|children/[A-Za-z0-9_-]+/history|operations(/[A-Za-z0-9_-]+(/decision)?)?))?)?|runs(/[A-Za-z0-9_-]+(/cancel)?)?|events))?)?|models|language-servers|language-server/query|process/profiles|agents|graphs|mcp/resources|vcs/(init|status|info|branches|base|diff)|a2a/agents(/register|/[A-Za-z0-9_.-]{1,64}/(enabled|remove))?|agent/(delegation|planning)|provider/(configuration|models|profiles(/(select|models))?)|sessions/[A-Za-z0-9_-]+|sessions(/active|/import|/[A-Za-z0-9_-]+/(history|export|inbox|messages(/[A-Za-z0-9_-]+)?|runs|title|interrupt|skills|commands|agent(/events)?|permissions(/[A-Za-z0-9_-]+/reply)?|permission-grants(/[A-Za-z0-9_-]+)?|access|terminals(/[A-Za-z0-9a-f]{32})?|context(/(compact|requests/[A-Za-z0-9_-]+))?))?|terminals/[A-Za-z0-9a-f]{32}(/(output|input|resize|close))?|runs(/[A-Za-z0-9_-]+(/(events|tree-events|children(/[A-Za-z0-9_-]+/history)?|cancel|operations|plan(/(human/[A-Za-z0-9_-]+|resume))?))?)?|graph-runs(/[A-Za-z0-9_-]+(/(children(/[A-Za-z0-9_-]+/history)?|events|human/[A-Za-z0-9_.-]+|resume))?)?|operations/[A-Za-z0-9_-]+(/(output|inspection|decision|reconcile|restore|a2a/(inspect|resubscribe|cancel|follow-up)))?|view-sessions/(current|revoke))$)");
            static const std::regex session_model_route(R"(^/v1/sessions/[A-Za-z0-9_-]+/model$)");
            static const std::regex owned_read_route(R"(^/v1/(workspace/(membership|skills|commands|files|file)|agent/(delegation|planning)|runs/[A-Za-z0-9_-]+/(tree-events|children(/[A-Za-z0-9_-]+/history)?|plan)|sessions/[A-Za-z0-9_-]+/(messages(/[A-Za-z0-9_-]+)?|context(/requests/[A-Za-z0-9_-]+)?))$)");
            static const std::regex workspace_find_route(R"(^/v1/workspace/find$)");
            static const std::regex plan_write_route(R"(^/v1/(runs/[A-Za-z0-9_-]+/plan/(human/[A-Za-z0-9_-]+|resume)|sessions/[A-Za-z0-9_-]+/context/compact|graph-runs/[A-Za-z0-9_-]+/resume)$)");
            static const std::regex run_mcp_input_route(R"(^/v1/runs/[A-Za-z0-9_-]+/mcp-inputs(/[A-Za-z0-9_-]+)?$)");
            static const std::regex stream_route(R"(^/v1/(connection-bindings/[0-9a-f]{32}/sessions/[A-Za-z0-9_-]+/runs/[A-Za-z0-9_-]+/(events|graph-events|tree-events)|runs/[A-Za-z0-9_-]+/(events|tree-events)|graph-runs/[A-Za-z0-9_-]+/events)/stream$)");
            const bool stream=std::regex_match(request.path,stream_route);
            static const std::regex mcp_auth_read(R"(^/v1/mcp/(servers|authorization/(servers|attempts/[A-Za-z0-9_-]+))$)");
            static const std::regex mcp_auth_write(R"(^/v1/mcp/authorization/(attempts(/[A-Za-z0-9_-]+/cancel)?|renewals)$)");
            static const std::regex session_fork_route(R"(^/v1/sessions/[A-Za-z0-9_-]+/fork$)");
            static const std::regex nested_graph_input_route(R"(^/v1/graph-runs/[A-Za-z0-9_-]+/invocations/[A-Za-z0-9_-]+/human/[A-Za-z0-9_.-]+$)");
            const bool nested_graph_input=request.method=="POST"&&std::regex_match(request.path,nested_graph_input_route);
            const bool mcp_authorized=(request.method=="GET"&&std::regex_match(request.path,mcp_auth_read))||(request.method=="POST"&&std::regex_match(request.path,mcp_auth_write));
            const bool view_delete=request.method=="DELETE"&&allowed_view_delete_route(request.path);
            static const std::regex goal_summary_route(R"(^/v1/sessions/[A-Za-z0-9_-]+/goal/summary$)");
            static const std::regex goal_review_route(R"(^/v1/sessions/[A-Za-z0-9_-]+/goal/accept$)");
            const bool view_goal=(request.method=="GET"&&std::regex_match(request.path,goal_summary_route))||
                                 (request.method=="POST"&&std::regex_match(request.path,goal_review_route));
            const bool view_session_fork=request.method=="POST"&&std::regex_match(request.path,session_fork_route);
            const bool view_inbox=((request.method=="GET"||request.method=="POST")&&std::regex_match(request.path,std::regex(R"(^/v1/connection-bindings/[0-9a-f]{32}/sessions/[A-Za-z0-9_-]+/inbox$)")))||(request.method=="GET"&&std::regex_match(request.path,std::regex(R"(^/v1/(connection-bindings/[0-9a-f]{32}/)?sessions/[A-Za-z0-9_-]+/inbox/[A-Za-z0-9_-]+$)")));
            const bool view_context_skills=(request.method=="GET"&&std::regex_match(request.path,std::regex(R"(^/v1/connection-bindings/[0-9a-f]{32}/(skills|sessions/[A-Za-z0-9_-]+/(skills|context(/requests/[A-Za-z0-9_-]+)?))$)")))||(request.method=="POST"&&std::regex_match(request.path,std::regex(R"(^/v1/connection-bindings/[0-9a-f]{32}/sessions/[A-Za-z0-9_-]+/(skills|context/compact)$)")));
            const bool view_agents=(request.method=="GET"&&std::regex_match(request.path,std::regex(R"(^/v1/connection-bindings/[0-9a-f]{32}/agents(/[A-Za-z0-9_.-]{1,64})?$)")))||((request.method=="GET"||request.method=="POST")&&std::regex_match(request.path,std::regex(R"(^/v1/connection-bindings/[0-9a-f]{32}/sessions/[A-Za-z0-9_-]+/agent$)")));
            if(!authenticated && request.get_header_value_count("Authorization")==1 && supplied.starts_with("View ") && request.get_header_value_count("X-XMind-View-Origin")==1 && ((request.method=="GET"&&std::regex_match(request.path,workspace_find_route))||((request.method=="GET"||request.method=="POST")&&std::regex_match(request.path,run_mcp_input_route))||mcp_authorized||nested_graph_input||view_agents||view_context_skills||view_inbox||(stream&&request.method=="GET")||view_delete||view_goal||view_session_fork||(!stream&&(std::regex_match(request.path,view_route)||std::regex_match(request.path,session_model_route)||request.path=="/v1/vcs/status") && ((request.method=="GET"&&!std::regex_match(request.path,plan_write_route))||(request.method=="POST"&&!std::regex_match(request.path,owned_read_route)))))){
                try{authenticated=view_sessions->accepts(std::string_view(supplied).substr(5),request.get_header_value("X-XMind-View-Origin"));}
                catch(const std::invalid_argument&){}
                catch(...){reply(response,{{"detail","View authentication unavailable"}},503);return httplib::Server::HandlerResponse::Handled;}
            }
#endif
            if(!authenticated&&request.get_header_value_count("Authorization")==1){
                const auto grant=application_grants.lookup(request.get_header_value("Authorization"));
                if(grant){
                    if(!application_allowed(request,*grant)){
                        reply(response,{{"detail","Application access denied"}},403);
                        return httplib::Server::HandlerResponse::Handled;
                    }
                    authenticated=true;
                }
            }
            if(!authenticated) {
                response.set_header("WWW-Authenticate","Bearer realm=\"xMind\"");
                reply(response,{{"detail","Authentication required"}},401);return httplib::Server::HandlerResponse::Handled;
            }
            return httplib::Server::HandlerResponse::Unhandled;
        });
        server.set_dispatch_guard([this](const Request& request,Response& response,const auto& handler){
            const auto supplied=request.get_header_value("Authorization");
            if(!application_token(supplied)){handler(request,response);return;}
            std::lock_guard lock(grant_dispatch);
            const auto grant=application_grants.lookup(supplied);
            if(!grant||!application_allowed(request,*grant)){
                reply(response,{{"detail","Application access denied"}},grant?403:401);return;
            }
            handler(request,response);
        });
        server.set_error_handler([](const Request&,Response& response) {
            if(response.body.empty()) reply(response,{{"detail","HTTP request rejected"}},response.status);
        });
        server.set_exception_handler([](const Request&,Response& response,std::exception_ptr) {reply(response,{{"detail","Backend operation failed"}},500);});
        const auto grant_owner=[this](const Request& request,Response& response){
            if(!equal_token(request.get_header_value("Authorization"),authorization)||request.has_header("X-XMind-View-Origin")){
                reply(response,{{"detail","Local owner required"}},403);return false;
            }
            if(embedded)throw RunUnavailable("Application access requires a dedicated workspace listener");
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("Application grants do not accept query parameters");
            return true;
        };
        server.Post("/v1/application-grants",guarded([this,grant_owner](const Request& request,Response& response){
            if(!grant_owner(request,response))return;
            const auto input=body(request,{"session_id","scope","ttl_seconds"});
            const auto session=identifier(string_field(input,"session_id",128));
            if(!input.contains("ttl_seconds")||!input.at("ttl_seconds").is_number_integer()||
               input.at("ttl_seconds")<1||input.at("ttl_seconds")>3600)
                throw std::invalid_argument("Invalid application grant lifetime");
            std::lock_guard lock(grant_dispatch);
            (void)persistence.session(session).get();
            const auto [grant,bearer]=application_grants.issue(ApplicationGrants::binding(executor),
                session,string_field(input,"scope",16),input.at("ttl_seconds").get<std::int64_t>());
            reply(response,{{"id",grant.id},{"token",bearer},{"session_id",session},{"scope",grant.scope},
                {"workspace_id",grant.workspace.workspace_id},{"workspace_revision",grant.workspace.revision},
                {"expires_unix_ms",grant.expires_unix_ms}},201);
        }));
        server.Delete(R"(/v1/application-grants/([a-f0-9]{32}))",guarded([this,grant_owner](const Request& request,Response& response){
            if(!grant_owner(request,response))return;
            if(!request.body.empty())throw std::invalid_argument("Grant revocation does not accept a body");
            std::lock_guard lock(grant_dispatch);
            const auto id=identifier(request.matches[1]);
            if(!application_grants.revoke(id))throw NotFound("Application grant not found");
            reply(response,{{"id",id},{"revoked",true}});
        }));
#if defined(_WIN32)
        if(owner_control){
            const auto encode_owner=[this](const BackendOwnerState& state){FILETIME birth{},exit{},kernel{},user{};if(!GetProcessTimes(GetCurrentProcess(),&birth,&exit,&kernel,&user))throw std::runtime_error("Cannot observe native owner process");const auto created=(static_cast<std::uint64_t>(birth.dwHighDateTime)<<32)|birth.dwLowDateTime;Json value{{"legacy_ticket_id",state.legacy_ticket_id},{"generation",state.generation},{"revision",state.revision},{"quiesced",state.quiesced},{"receipt_id",state.receipt_id},{"retirement_requested",state.retirement_requested},{"replacement_prepared",state.replacement_prepared},{"retirement_supported",owner_control->replacement_supported()},{"process_id",GetCurrentProcessId()},{"process_birth",std::to_string(created)},{"bootstrap_receipt",nullptr}};if(state.replacement_source)value["bootstrap_receipt"]={{"generation",state.replacement_source->generation},{"revision",state.replacement_source->revision},{"receipt_id",state.replacement_source->receipt_id}};return value;};
            server.Get("/v1/backend/owner",guard_errors([this,encode_owner](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Owner status does not accept query parameters");reply(response,encode_owner(owner_control->status()));}));
            server.Post("/v1/backend/owner/mcp/validate",guarded([this](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP preflight does not accept query parameters");
                const auto input=body(request,{"document","expected_workspace_id","expected_workspace_authority_id"});
                if(!workspace_admission(input))throw std::invalid_argument("MCP preflight requires workspace authority");
                const auto document=string_field(input,"document",256*1024);
                McpConfigurationStore(persistence).validate_update(document);
                reply(response,{{"valid",true},{"document_sha256",context_digest(document)}});
            }));
            server.Post("/v1/backend/owner/quiesce",guard_errors([this,encode_owner](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Owner control does not accept query parameters");
                const auto input=body(request,{"expected_generation","expected_revision","expected_workspace_id","expected_workspace_authority_id","target_runtime_root","target_manifest_sha256"});
                const auto authority=workspace_admission(input);if(!authority)throw std::invalid_argument("Owner control requires workspace authority");
                // A managed upgrade must be admissible to the running owner
                // before closing admission. Retirement still verifies it again.
                std::optional<VerifiedRuntimeGeneration> target;
                if(input.contains("target_runtime_root")||input.contains("target_manifest_sha256")){
                    if(!owner_control->replacement_supported())throw RunUnavailable("Native replacement authentication is unavailable");
                    target.emplace(string_field(input,"target_runtime_root",32768),string_field(input,"target_manifest_sha256",64),executor->execution_workspace().root);
                }
                reply(response,encode_owner(owner_control->quiesce({string_field(input,"expected_generation",32),graph_revision(input,"expected_revision")},*authority)));
            }));
            server.Post("/v1/backend/owner/resume",guard_errors([this,encode_owner](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Owner control does not accept query parameters");const auto input=body(request,{"expected_generation","expected_revision","receipt_id","expected_workspace_id","expected_workspace_authority_id"});const auto authority=workspace_admission(input);if(!authority)throw std::invalid_argument("Owner control requires workspace authority");reply(response,encode_owner(owner_control->resume({string_field(input,"expected_generation",32),string_field(input,"receipt_id",32),graph_revision(input,"expected_revision")},*authority)));
            }));
            if(owner_control->replacement_supported()){
                server.Post("/v1/backend/owner/retire",guard_errors([this,encode_owner](const Request& request,Response& response){
                    if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Owner control does not accept query parameters");const auto input=body(request,{"expected_generation","expected_revision","receipt_id","expected_workspace_id","expected_workspace_authority_id","target_runtime_root","target_manifest_sha256","approved_edits"});const auto authority=workspace_admission(input);if(!authority||!input.contains("approved_edits")||!input.at("approved_edits").is_boolean())throw std::invalid_argument("Retirement requires workspace authority and an edit policy");VerifiedRuntimeGeneration target(string_field(input,"target_runtime_root",32768),string_field(input,"target_manifest_sha256",64),executor->execution_workspace().root);auto state=owner_control->retire_to({string_field(input,"expected_generation",32),string_field(input,"receipt_id",32),graph_revision(input,"expected_revision")},*authority,target,input.at("approved_edits").get<bool>());reply(response,encode_owner(state));stopping=true;server.stop();
                }));
                server.Post("/v1/backend/owner/activate",guard_errors([this,encode_owner](const Request& request,Response& response){
                    if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Owner control does not accept query parameters");const auto input=body(request,{"expected_generation","expected_revision","receipt_id","expected_workspace_id","expected_workspace_authority_id"});const auto authority=workspace_admission(input);if(!authority)throw std::invalid_argument("Activation requires workspace authority");reply(response,encode_owner(owner_control->activate_replacement({string_field(input,"expected_generation",32),string_field(input,"receipt_id",32),graph_revision(input,"expected_revision")},*authority)));
                }));
            }
        }
        server.Post("/v1/view-sessions",guarded([this](const Request& request,Response& response){
            const auto input=body(request,{"origin","process_id","process_birth"});std::uint32_t pid=0;std::string birth;
            if(input.contains("process_id")||input.contains("process_birth")){if(!input.contains("process_id")||!input.at("process_id").is_number_unsigned()||input.at("process_id")==0||input.at("process_id").get<std::uint64_t>()>0xffffffff)throw std::invalid_argument("Invalid view process identity");pid=input.at("process_id").get<std::uint32_t>();birth=string_field(input,"process_birth",20);}
            const auto session=view_sessions->issue(string_field(input,"origin",256),pid,birth);
            reply(response,{{"credential",session.credential},{"expires_unix_ms",session.expires_unix_ms},{"max_age_seconds",session.max_age_seconds}});
        }));
        server.Post("/v1/view-sessions/current",guarded([this](const Request& request,Response& response){
            body(request,{});const auto supplied=request.get_header_value("Authorization");
            if(!supplied.starts_with("View ")){reply(response,{{"detail","View credential required"}},401);return;}
            reply(response,{{"connected",true}});
        }));
        server.Post("/v1/view-sessions/revoke",guarded([this](const Request& request,Response& response){
            body(request,{});const auto supplied=request.get_header_value("Authorization");
            if(!supplied.starts_with("View ")){reply(response,{{"detail","View credential required"}},401);return;}
            view_sessions->revoke(std::string_view(supplied).substr(5),request.get_header_value("X-XMind-View-Origin"));reply(response,{{"connected",false}});
        }));
#endif
        server.Post("/a2a",[this](const Request& request,Response& response){
#if defined(_WIN32)
            std::optional<std::shared_lock<std::shared_mutex>> admission;
            try{if(owner_control)admission.emplace(owner_control->admit());}catch(const BackendQuiesced&){reply(response,{{"detail","Native backend admission is closed"}},503);return;}catch(...){reply(response,{{"detail","Native admission is unavailable"}},503);return;}
#endif
            if(request.get_header_value("Content-Type")!="application/json"&&request.get_header_value("Content-Type")!="application/a2a+json"){reply(response,{{"detail","Use application/json"}},415);return;}
            if(!request.params.empty()){reply(response,{{"detail","A2A does not accept query parameters"}},400);return;}
            const auto requested=request.get_header_value("A2A-Version");
            const auto version=request.get_header_value_count("A2A-Version")>1?A2aVersion::unsupported:(requested.empty()||requested=="0.3")?A2aVersion::legacy:requested=="1.0"?A2aVersion::v1:A2aVersion::unsupported;
            A2aStreamStart start;auto lease=std::make_shared<StreamLease>(active_streams);
            const auto result=A2aTaskControl(persistence,executor,version).dispatch(request.body,&start,[&]{return !stopping&&lease->acquire();});
            response.set_header("Cache-Control","no-store");response.set_header("X-Content-Type-Options","nosniff");
            if(version!=A2aVersion::unsupported)response.set_header("A2A-Version",version==A2aVersion::v1?"1.0":"0.3");
            if(start.blocking){
                try{
                    while(!stopping&&!request.is_connection_closed()){
                        const auto run=persistence.run(start.task_id).get();
                        if(run.state==RunState::completed||run.state==RunState::failed||run.state==RunState::cancelled||run.state==RunState::paused){
                            response.set_content(A2aTaskControl(persistence,executor,version).snapshot(start),"application/json");return;
                        }
                        std::this_thread::sleep_for(std::chrono::milliseconds(50));
                    }
                    response.set_content(Json{{"jsonrpc","2.0"},{"id",Json::parse(start.id_json)},{"error",{{"code",-32004},{"message","Blocking interaction interrupted"}}}}.dump(),"application/json");response.status=503;return;
                }catch(...){response.set_content(Json{{"jsonrpc","2.0"},{"id",Json::parse(start.id_json)},{"error",{{"code",-32603},{"message","Blocking interaction interrupted"}}}}.dump(),"application/json");return;}
            }
            if(start.enabled){
                auto stream=std::make_shared<A2aTaskStream>(persistence,start);
                const auto id=start.id_json;
                response.set_chunked_content_provider("text/event-stream",[this,stream,lease,id](std::size_t,httplib::DataSink& sink){
                    auto heartbeat=std::chrono::steady_clock::now()+std::chrono::seconds(1);
                    while(!stopping&&sink.is_writable()){
                        try{
                            const auto batch=stream->poll();
                            for(const auto& item:batch.responses){const auto frame="data: "+item+"\n\n";if(!sink.write(frame.data(),frame.size()))return false;}
                            if(batch.final){sink.done();return true;}
                            if(!batch.responses.empty())return true;
                        }catch(...){
                            const auto frame="data: "+Json{{"jsonrpc","2.0"},{"id",Json::parse(id)},{"error",{{"code",-32603},{"message","Stream interrupted"}}}}.dump()+"\n\n";
                            if(!sink.write(frame.data(),frame.size()))return false;sink.done();return true;
                        }
                        if(std::chrono::steady_clock::now()>=heartbeat){const std::string frame=": keepalive\n\n";return sink.write(frame.data(),frame.size());}
                        std::this_thread::sleep_for(std::chrono::milliseconds(50));
                    }
                    return false;
                });return;
            }
            if(result)response.set_content(*result,"application/json");else response.status=204;
        });
        server.Get("/.well-known/agent-card.json",guarded([this](const Request& request,Response& response){
            if(!request.params.empty())throw std::invalid_argument("Agent Card does not accept query parameters");
            const auto requested=request.get_header_value("A2A-Version");
            if(request.get_header_value_count("A2A-Version")>1||(!requested.empty()&&requested!="0.3"&&requested!="1.0")){reply(response,{{"jsonrpc","2.0"},{"id",nullptr},{"error",{{"code",-32009},{"message","Protocol version is not supported"}}}},400);return;}
            auto skills=Json::array();
            if(executor&&executor->available())skills.push_back({{"id","native.agent"},{"name","Native agent"},{"description","Run text or structured JSON requests using the configured model and native agent executor."},{"tags",Json::array({"general-agent"})}});
            if(requested=="1.0"){
                response.set_header("A2A-Version","1.0");
                reply(response,{{"name","xMind"},{"description","Local native agent tasks with persistent conversations and authenticated task controls."},{"version","0.1.0"},
                    {"supportedInterfaces",Json::array({{{"url","http://127.0.0.1:"+std::to_string(port)+"/a2a"},{"protocolBinding","JSONRPC"},{"protocolVersion","1.0"}},{{"url","http://127.0.0.1:"+std::to_string(port)+"/a2a"},{"protocolBinding","JSONRPC"},{"protocolVersion","0.3"}}})},
                    {"capabilities",{{"streaming",true},{"pushNotifications",false},{"extendedAgentCard",false}}},
                    {"securitySchemes",{{"ownerToken",{{"httpAuthSecurityScheme",{{"scheme","Bearer"}}}}}}},{"securityRequirements",Json::array({{{"schemes",{{"ownerToken",{{"list",Json::array()}}}}}}})},
                    {"defaultInputModes",Json::array({"text/plain","application/json"})},{"defaultOutputModes",Json::array({"text/plain"})},{"skills",std::move(skills)}});return;
            }
            response.set_header("A2A-Version","0.3");
            reply(response,{{"protocolVersion","0.3.0"},{"name","xMind"},{"description","Local native agent tasks with persistent conversations and authenticated task controls."},
                {"url","http://127.0.0.1:"+std::to_string(port)+"/a2a"},{"preferredTransport","JSONRPC"},{"version","0.1.0"},
                {"capabilities",{{"streaming",true},{"pushNotifications",false},{"stateTransitionHistory",false}}},
                {"securitySchemes",{{"ownerToken",{{"type","http"},{"scheme","bearer"}}}}},{"security",Json::array({{{"ownerToken",Json::array()}}})},
                {"defaultInputModes",Json::array({"text/plain","application/json"})},{"defaultOutputModes",Json::array({"text/plain"})},{"skills",std::move(skills)},{"supportsAuthenticatedExtendedCard",false}});
        }));
        server.Post("/v1/browser",guarded([this](const Request& request,Response& response){
            auto args=body(request,{"action","session","binding","port","target","browser","engine","headless","remember","keep","vision","name","data"});
            std::lock_guard lock(browser_settings_mutex);
            (void)persistence.session(identifier(string_field(args,"session",128))).get();
            try { reply(response,browser_settings(args)); }
            catch(const Json::exception&) { reply(response,Json{{"error","Invalid browser request or debugging response."}}); }
            catch(const std::filesystem::filesystem_error&) { reply(response,Json{{"error","Cannot open the xMind browser profile."}}); }
            catch(const std::runtime_error& e) { reply(response,Json{{"error",e.what()}}); }
        }));
        server.Get("/v1/health",guarded([this,graphs](const Request&,Response& response) {
            const auto models=executor?executor->models():std::vector<std::string>{};
            auto health=Json{{"status",executor && !executor->healthy()?"degraded":"ok"},{"api_version","v1"},{"core","C++"},{"storage","xlang3-sqlite"},{"session_access_modes",executor!=nullptr},{"session_rename",true},{"session_fork",true},{"active_session_map",true},{"session_inbox_dispatch",executor!=nullptr},{ "skill_controls",executor&&executor->supports_session_skills()},{"agent_selection",executor&&executor->supports_agent_selection()},{"session_model_selection",executor&&executor->supports_session_models()},{"file_edit_proposals",executor&&executor->supports_file_edit_proposals()},{"backend_owner_control",owner_control!=nullptr},{"agent_execution",owner_admission_open() && executor && executor->available()},{"model",models.empty()?"":models.front()},{"provider_profile_admission",executor&&executor->supports_profile_admission()},{"graph_provider_profile_admission",graphs&&graphs->supports_graph_profile_admission()},{"graph_tree_human_input",graphs&&graphs->supports_graph_tree_human_input()},{"owned_child_observation",true},{"agent_delegation",executor&&executor->supports_delegation()},{"agent_planning",executor&&executor->supports_dynamic_planning()},{"context_controls",executor&&executor->supports_context()},{"mcp_elicitation",true}};
            health["graph_catalogue"]=graphs!=nullptr;
            health["session_goal_controls"]=executor&&graphs;
            health["inbox_receipts"]=true;
            health["inbox_claim_lookup"]=true;
            health["watch_jsonl"]=true;
            health["skill_catalogue"]=executor&&executor->supports_skill_catalogue();
            health["application_inbox"]=executor&&executor->execution_workspace().configured;
            health["watch_diagnostics"]=true;
            health["watch_tool_receipts"]=true;
            health["watch_search_coverage"]=true;
            health["session_usage"]=true;
            health["watch_action_retries"]=true;
            health["watch_skipped_commands"]=true;
            health["watch_skipped_edits"]=true;
            health["watch_call_limits"]=true;
            health["watch_provider_traffic"]=true;
            health["watch_work_plans"]=true;
            health["watch_command_recovery"]=true;
            health["watch_test_evidence"]=true;
            health["watch_attempt_times"]=true;
            health["watch_response_times"]=true;
            health["watch_rejected_times"]=true;
            health["watch_action_failures"]=true;
            health["watch_legacy_receipts"]=true;
            health["exec_jsonl"]=health.at("agent_execution");
            // Preserve watch-only discovery until execution is actually ready.
            // Distinguish an empty selection from a disabled or unhealthy owner.
            if(executor&&executor->healthy()&&owner_admission_open()&&models.empty()&&
               executor->supports_profile_admission()&&provider_profiles)
                health["provider_setup_required"]=provider_profiles->configuration().active.empty();
            health["mcp_server_catalog"]=true;
            health["mcp_access_control"]=executor&&std::any_of(mcp_servers.begin(),mcp_servers.end(),
                [](const auto& item){return item.prompt_selection&&item.enabled;});
            health["application_decisions"]=executor&&executor->execution_workspace().configured;
            if(executor && executor->supports_dev_servers())health["dev_servers"]=true;
            if(executor && executor->supports_server_browser_checks())health["server_browser_checks"]=true;
#if defined(_WIN32)
            health["workspace_commands"]=executor && executor->supports_workspace_browsing();
#else
            health["workspace_commands"]=false;
#endif
            if(provider_profiles&&!health.at("provider_profile_admission").get<bool>())health["provider_profile_setup"]=true;
#if defined(_WIN32)
            health["local_connection_admission"]=1;
            health["local_connection_operations"]=1;health["local_connection_permission_catalog"]=1;health["local_connection_permission_reply"]=1;health["local_connection_tree_stream"]=1;health["local_connection_run_stream"]=1;health["local_connection_models"]=1;health["local_connection_agents"]=1;health["local_connection_context"]=1;health["local_connection_inbox"]=1;health["local_connection_skills"]=1;health["local_connection_providers"]=1;health["local_connection_provider_setup"]=1;health["local_connection_model_selection"]=1;health["local_connection_commands"]=1;health["local_connection_workspace"]=1;health["local_connection_workspace_files"]=1;
            if(graphs){health["local_connection_graph_admission"]=1;health["local_connection_graph_read"]=1;health["local_connection_graph_children"]=1;health["local_connection_graph_control"]=1;}health["local_connection_history"]=1;health["local_connection_child_history"]=1;
#endif
            reply(response,health);
        }));
        server.Get("/v1/info",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("Server info does not accept query parameters");
            const auto temporary=std::filesystem::temp_directory_path().u8string();
            const std::string temporary_utf8(reinterpret_cast<const char*>(temporary.data()),temporary.size());
#if defined(_WIN32)
            const auto process_id=static_cast<std::uint64_t>(GetCurrentProcessId());
#else
            const auto process_id=static_cast<std::uint64_t>(::getpid());
#endif
            reply(response,{{"version","0.1.0"},{"pid",process_id},
                {"urls",Json::array({"http://127.0.0.1:"+std::to_string(port)})},
                {"paths",{{"tmp",temporary_utf8}}},
                {"capabilities",{{"persistentPty",terminals!=nullptr}}}});
        }));
#if defined(_WIN32)
        const auto connection_metadata=[](const ConnectionProfileCatalog& catalog){
            auto entries=Json::array();
            for(const auto& profile:catalog.profiles){
                const bool local=profile.kind==ConnectionKind::local;
                entries.push_back({{"id",profile.id},{"name",profile.name},{"kind",local?"local":"nexus"},
                    {"origin",profile.origin},{"revision",profile.revision},{"status",local?"connected":"not_connected"},
                    {"command_routing",local},{"authenticated",local}});
            }
            return Json{{"revision",catalog.revision},{"active_id",catalog.active_id},{"profiles",std::move(entries)}};
        };
        const auto expected_connection_revision=[](const Json& input){
            if(!input.contains("expected_revision")||!input["expected_revision"].is_number_integer()||
               input["expected_revision"]<0||input["expected_revision"]>9007199254740991)
                throw std::invalid_argument("Invalid connection profile revision");
            return input["expected_revision"].get<std::int64_t>();
        };
        const auto authentication_route=[this](auto handler){return guarded([handler=std::move(handler)](const Request& request,Response& response){
            const auto fail=[&](const char* code,int status){reply(response,{{"detail","Connection authentication failed"},{"code",code}},status);};
            try{handler(request,response);}
            catch(const NotFound&){fail("not_found",404);}catch(const Conflict&){fail("conflict",409);}
            catch(const PersistenceBusy&){fail("busy",503);}
            catch(const RemoteEventCursorGap&){fail("remote_cursor_reset_required",409);}
            catch(const RemoteNegotiationError& error){const auto reason=error.reason();fail(reason==RemoteNegotiationFailure::server_mismatch?"remote_server_mismatch":reason==RemoteNegotiationFailure::unsupported_version?"remote_protocol_unsupported":reason==RemoteNegotiationFailure::missing_capability?"remote_capability_missing":reason==RemoteNegotiationFailure::expired_grant?"remote_grant_expired":"remote_protocol_invalid",502);}
            catch(const ProviderHttpError& error){fail(error.status==401?"remote_unauthenticated":error.status==403?"remote_forbidden":"remote_unavailable",502);}
            catch(const TransportError&){fail("remote_unavailable",502);}
            catch(const std::invalid_argument&){fail("invalid_request",400);}catch(const Json::exception&){fail("invalid_request",400);}
            catch(...){fail("unavailable",503);}
        });};
        const auto authentication_revision=[](const Json& input,const char* field){if(!input.contains(field)||!input[field].is_number_integer()||input[field]<0||input[field]>9007199254740991LL)throw std::invalid_argument("Invalid authentication revision");return input[field].get<std::int64_t>();};
        const auto authentication_request=[](const Request& request){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>65536)throw std::invalid_argument("Invalid authentication request");};
        server.Get("/v1/connections/capabilities",authentication_route([authentication_request](const Request& request,Response& response){authentication_request(request);if(!request.body.empty())throw std::invalid_argument("Unexpected authentication body");reply(response,{{"remote_authentication",1},{"remote_authentication_status",1},{"remote_authorized_scopes",1},{"remote_scoped_session_read",1},{"remote_scoped_session_create",1},{"remote_request_receipts",1},{"remote_scoped_run_read",1},{"remote_scoped_run_submit",1},{"remote_scoped_run_cancel",1},{"remote_scoped_run_events",1},{"remote_event_consumers",1},{"remote_run_snapshots",1}});}));
        server.Post("/v1/connections/authentication",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);const auto input=body(request,{"id","expected_profile_revision"});const auto status=remote_authentication.inspect(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"));
            reply(response,{{"connection_id",status.connection_id},{"profile_revision",status.profile_revision},{"credential_revision",status.credential_revision},{"state",status.state},{"server_id",status.server_id?Json(*status.server_id):Json(nullptr)},{"protocol_version",status.protocol_version?Json(*status.protocol_version):Json(nullptr)},{"expires_at",status.expires_at?Json(*status.expires_at):Json(nullptr)},{"command_routing",false}});
        }));
        server.Post("/v1/connections/authorized-scopes",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);const auto input=body(request,{"id","expected_profile_revision"});const auto status=remote_authentication.inspect(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"));Json scopes=Json::array();for(const auto& scope:status.authorized_scopes)scopes.push_back({{"id",scope.id},{"actions",scope.actions}});
            reply(response,{{"connection_id",status.connection_id},{"profile_revision",status.profile_revision},{"credential_revision",status.credential_revision},{"state",status.state},{"server_id",status.server_id?Json(*status.server_id):Json(nullptr)},{"protocol_version",status.protocol_version?Json(*status.protocol_version):Json(nullptr)},{"expires_at",status.expires_at?Json(*status.expires_at):Json(nullptr)},{"scopes",scopes},{"command_routing",false}});
        }));
        server.Post("/v1/connections/scope-session",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);const auto input=body(request,{"id","expected_profile_revision","scope_id","session_id"});const auto generation=connection_binding_service->backend_generation();const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto session=remote_authentication.read_session(scope,string_field(input,"session_id",256),std::chrono::seconds(15));if(connection_binding_service->backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");
            reply(response,{{"binding",{{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",connection_binding_service->backend_generation()},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}}},{"session",{{"id",session.id},{"title",session.title},{"revision",session.revision}}}});
        }));
        server.Post("/v1/connections/scope-run",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);const auto input=body(request,{"id","expected_profile_revision","scope_id","session_id","run_id"});const auto generation=connection_binding_service->backend_generation();const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto run=remote_authentication.read_run(scope,string_field(input,"session_id",256),string_field(input,"run_id",256),std::chrono::seconds(15));if(connection_binding_service->backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");
            reply(response,{{"binding",{{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",connection_binding_service->backend_generation()},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}}},{"run",{{"id",run.id},{"session_id",run.session_id},{"root_id",run.root_id},{"state",run.state},{"revision",run.revision}}}});
        }));
        const auto event_consumer_route=[this,authentication_request,authentication_revision](const Request& request,Response& response,const std::string& operation){
            authentication_request(request);const auto input=operation=="open"?body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","consumer_id"}):operation=="read"?body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","consumer_id","expected_checkpoint_revision","expected_backend_generation"}):body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","consumer_id","expected_checkpoint_revision","cursor"});
            const auto generation=connection_binding_service->backend_generation();if(operation=="read"&&string_field(input,"expected_backend_generation",256)!=generation)throw Conflict("Captured remote backend generation changed");const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto session=string_field(input,"session_id",256),run=string_field(input,"run_id",256),consumer=string_field(input,"consumer_id",256);
            const auto checkpoint=operation=="open"?remote_authentication.open_run_event_consumer(scope,consumer,session,run):operation=="read"?remote_authentication.read_run_event_consumer(scope,consumer,session,run,authentication_revision(input,"expected_checkpoint_revision"),std::chrono::seconds(15)):remote_authentication.accept_run_event_consumer(scope,consumer,session,run,authentication_revision(input,"expected_checkpoint_revision"),remote_event_values::cursor(input.at("cursor"),generation));if(connection_binding_service->backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");auto value=remote_event_values::checkpoint(checkpoint,generation);value["binding"]={{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",generation},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}};reply(response,value);
        };
        server.Post("/v1/connections/scope-run-event-consumer-open",authentication_route([event_consumer_route](const Request& request,Response& response){event_consumer_route(request,response,"open");}));
        server.Post("/v1/connections/scope-run-event-consumer-read",authentication_route([event_consumer_route](const Request& request,Response& response){event_consumer_route(request,response,"read");}));
        server.Post("/v1/connections/scope-run-event-consumer-accept",authentication_route([event_consumer_route](const Request& request,Response& response){event_consumer_route(request,response,"accept");}));
        const auto snapshot_route=[this,authentication_request,authentication_revision](const Request& request,Response& response,const std::string& operation){
            authentication_request(request);
            const auto input=operation=="open"?body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","consumer_id","expected_checkpoint_revision"}):operation=="read"?body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","consumer_id","expected_checkpoint_revision","snapshot_id","expected_assembly_revision","expected_backend_generation"}):operation=="observe"?body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","consumer_id","snapshot_id","expected_backend_generation"}):body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","consumer_id","snapshot_id","expected_assembly_revision","digest","expected_backend_generation"});
            const auto generation=connection_binding_service->backend_generation();if(operation!="open"&&string_field(input,"expected_backend_generation",256)!=generation)throw Conflict("Remote snapshot backend generation changed");
            const auto positive=[&](const char* field){const auto value=authentication_revision(input,field);if(value<1)throw std::invalid_argument("Snapshot revision must be positive");return value;};
            const auto checkpoint_revision=(operation=="open"||operation=="read")?positive("expected_checkpoint_revision"):0;
            const auto assembly_revision=operation=="reset"?positive("expected_assembly_revision"):operation=="read"?authentication_revision(input,"expected_assembly_revision"):0;
            std::optional<std::string> snapshot;if(operation!="open"){if(!input.contains("snapshot_id"))throw std::invalid_argument("Snapshot identity required");if(!input.at("snapshot_id").is_null())snapshot=string_field(input,"snapshot_id",256);else if(operation!="read")throw std::invalid_argument("Snapshot identity required");}
            const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto session=string_field(input,"session_id",256),run=string_field(input,"run_id",256),consumer=string_field(input,"consumer_id",256);
            const auto binding=[&]{if(connection_binding_service->backend_generation()!=generation)throw Conflict("Remote snapshot backend generation changed");return Json{{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",generation},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}};};
            if(operation=="open"){(void)remote_authentication.open_run_event_consumer(scope,consumer,session,run);const auto base=remote_authentication.capture_run_snapshot(scope,consumer,session,run,checkpoint_revision);reply(response,{{"binding",binding()},{"consumer_id",consumer},{"checkpoint_revision",base.checkpoint_revision},{"accepted",remote_event_values::cursor(base.accepted,generation)}});return;}
            RemoteSnapshotBase base;
            if(snapshot)base=remote_authentication.reopen_run_snapshot(scope,consumer,session,run,*snapshot);
            else{(void)remote_authentication.open_run_event_consumer(scope,consumer,session,run);base=remote_authentication.capture_run_snapshot(scope,consumer,session,run,checkpoint_revision);}
            if(operation=="read"&&base.checkpoint_revision!=checkpoint_revision)throw Conflict("Snapshot checkpoint baseline changed");
            if(operation=="reset"){const auto state=remote_authentication.reset_run_snapshot(scope,base,*snapshot,assembly_revision,string_field(input,"digest",64));if(!state.snapshot_reset)throw TransportError("Missing snapshot reset receipt");reply(response,{{"binding",binding()},{"checkpoint",remote_event_values::checkpoint(state,generation)},{"snapshot_reset",remote_snapshot_values::reset(*state.snapshot_reset)}});return;}
            const auto state=operation=="observe"?remote_authentication.observe_run_snapshot(scope,base,*snapshot):remote_authentication.read_run_snapshot_assembly(scope,base,snapshot,assembly_revision,std::chrono::seconds(15));auto value=remote_snapshot_values::assembly(state,generation);value["binding"]=binding();reply(response,value);
        };
        server.Post("/v1/connections/scope-run-snapshot-open",authentication_route([snapshot_route](const Request& request,Response& response){snapshot_route(request,response,"open");}));
        server.Post("/v1/connections/scope-run-snapshot-read",authentication_route([snapshot_route](const Request& request,Response& response){snapshot_route(request,response,"read");}));
        server.Post("/v1/connections/scope-run-snapshot-observe",authentication_route([snapshot_route](const Request& request,Response& response){snapshot_route(request,response,"observe");}));
        server.Post("/v1/connections/scope-run-snapshot-reset",authentication_route([snapshot_route](const Request& request,Response& response){snapshot_route(request,response,"reset");}));
        server.Post("/v1/connections/scope-run-events",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);const auto input=body(request,{"id","expected_profile_revision","scope_id","session_id","run_id","cursor"});if(!input.contains("cursor"))throw std::invalid_argument("Remote event cursor required");
            const auto generation=connection_binding_service->backend_generation();const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto session=string_field(input,"session_id",256),run=string_field(input,"run_id",256);
            const auto cursor=input.at("cursor").is_null()?remote_authentication.run_event_cursor(scope,session,run):remote_event_values::cursor(input.at("cursor"),generation);const auto page=remote_authentication.read_run_events(scope,session,run,cursor,std::chrono::seconds(15));if(connection_binding_service->backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");auto value=remote_event_values::page(page,generation);value["binding"]={{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",generation},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}};reply(response,value);
        }));
        server.Post("/v1/connections/scope-run-submit",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);const auto input=body(request,{"id","expected_profile_revision","scope_id","request_id","session_id","expected_session_revision","prompt"});const auto generation=connection_binding_service->backend_generation();const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto record=remote_authentication.submit_run(scope,string_field(input,"request_id",256),{string_field(input,"session_id",256),string_field(input,"prompt",262144),authentication_revision(input,"expected_session_revision")},std::chrono::seconds(15));if(connection_binding_service->backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");const auto state=record.state==RemoteCommandState::prepared?"prepared":record.state==RemoteCommandState::unknown?"unknown":record.state==RemoteCommandState::admitted?"admitted":"rejected";
            reply(response,{{"binding",{{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",connection_binding_service->backend_generation()},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}}},{"request",{{"request_id",record.intent.request_id},{"operation",remote_command_operation(record.intent)},{"state",state},{"revision",record.revision},{"resource_id",record.resource_id},{"resource_revision",record.resource_revision}}}});
        }));
        server.Post("/v1/connections/scope-run-cancel",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);const auto input=body(request,{"id","expected_profile_revision","scope_id","request_id","session_id","run_id","expected_run_revision"});const auto generation=connection_binding_service->backend_generation();const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto record=remote_authentication.cancel_run(scope,string_field(input,"request_id",256),{string_field(input,"session_id",256),string_field(input,"run_id",256),authentication_revision(input,"expected_run_revision")},std::chrono::seconds(15));if(connection_binding_service->backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");const auto state=record.state==RemoteCommandState::prepared?"prepared":record.state==RemoteCommandState::unknown?"unknown":record.state==RemoteCommandState::admitted?"admitted":"rejected";
            reply(response,{{"binding",{{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",connection_binding_service->backend_generation()},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}}},{"request",{{"request_id",record.intent.request_id},{"operation",remote_command_operation(record.intent)},{"state",state},{"revision",record.revision},{"resource_id",record.resource_id},{"resource_revision",record.resource_revision}}}});
        }));
        const auto remote_command_route=[this,authentication_request,authentication_revision](const Request& request,Response& response,bool create,bool reconcile){
            authentication_request(request);const auto input=create?body(request,{"id","expected_profile_revision","scope_id","request_id","title"}):body(request,{"id","expected_profile_revision","scope_id","request_id"});const auto generation=connection_binding_service->backend_generation();const auto scope=remote_authentication.open_scope(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),string_field(input,"scope_id",256));const auto id=string_field(input,"request_id",256);
            const auto record=create?remote_authentication.create_session(scope,id,string_field(input,"title",4096),std::chrono::seconds(15)):reconcile?remote_authentication.reconcile_command(scope,id,std::chrono::seconds(15)):remote_authentication.observe_command(scope,id);if(connection_binding_service->backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");const auto state=record.state==RemoteCommandState::prepared?"prepared":record.state==RemoteCommandState::unknown?"unknown":record.state==RemoteCommandState::admitted?"admitted":"rejected";
            reply(response,{{"binding",{{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",connection_binding_service->backend_generation()},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}}},{"request",{{"request_id",record.intent.request_id},{"operation",remote_command_operation(record.intent)},{"state",state},{"revision",record.revision},{"resource_id",record.resource_id},{"resource_revision",record.resource_revision}}}});
        };
        server.Post("/v1/connections/scope-session-create",authentication_route([remote_command_route](const Request& request,Response& response){remote_command_route(request,response,true,false);}));
        server.Post("/v1/connections/scope-request",authentication_route([remote_command_route](const Request& request,Response& response){remote_command_route(request,response,false,false);}));
        server.Post("/v1/connections/scope-request-reconcile",authentication_route([remote_command_route](const Request& request,Response& response){remote_command_route(request,response,false,true);}));
        server.Post("/v1/connections/authenticate",authentication_route([this,authentication_request,authentication_revision](const Request& request,Response& response){
            authentication_request(request);auto input=body(request,{"id","expected_profile_revision","expected_credential_revision","credential","timeout_ms"});
            if(!input.contains("credential")||!input["credential"].is_string())throw std::invalid_argument("Invalid remote credential");
            auto& plaintext=input["credential"].get_ref<std::string&>();struct Wipe{std::string& text;~Wipe(){volatile char* data=text.data();for(std::size_t i=0;i<text.size();++i)data[i]=0;}} wipe{plaintext};
            if(plaintext.empty()||plaintext.size()>8192)throw std::invalid_argument("Invalid remote credential");const SecretBytes credential({reinterpret_cast<const std::uint8_t*>(plaintext.data()),plaintext.size()});
            const auto timeout=input.contains("timeout_ms")?authentication_revision(input,"timeout_ms"):15000;
            const auto result=remote_authentication.authenticate(string_field(input,"id",64),authentication_revision(input,"expected_profile_revision"),authentication_revision(input,"expected_credential_revision"),credential,std::chrono::milliseconds(timeout));
            reply(response,{{"connection_id",result.connection_id},{"server_id",result.server_id},{"profile_revision",result.profile_revision},{"credential_revision",result.credential_revision},{"protocol_version",result.protocol_version},{"expires_at",result.expires_at},{"command_routing",false}});
        }));
        server.Get("/v1/connections",guarded([this,connection_metadata](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("Connection profiles do not accept query parameters");
            reply(response,connection_metadata(connection_profiles.load_or_initialize()));
        }));
        server.Post("/v1/connections",guarded([this,connection_metadata,expected_connection_revision](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>262144)
                throw std::invalid_argument("Connection profile update exceeds limits");
            const auto input=body(request,{"profiles","expected_revision"});
            if(!input.contains("profiles")||!input["profiles"].is_array()||input["profiles"].size()>32)
                throw std::invalid_argument("Connection update requires a profile array");
            const auto catalog=connection_profiles.apply(Json{{"profiles",input["profiles"]}}.dump(),expected_connection_revision(input));
            reply(response,connection_metadata(catalog));
        }));
        server.Post("/v1/connections/select",guarded([this,connection_metadata,expected_connection_revision](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>8192)
                throw std::invalid_argument("Connection selection request exceeds limits");
            const auto input=body(request,{"id","expected_revision"});
            const auto id=string_field(input,"id",64);
            const auto revision=expected_connection_revision(input);
            reply(response,connection_metadata(connection_profiles.select(id,revision)));
        }));
        const auto connection_request=[](const Request& request){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>262144)throw std::invalid_argument("Invalid connection binding request");};
        server.Post("/v1/connection-bindings",guard_errors([this,connection_request](const Request& request,Response& response){
            connection_request(request);const auto input=body(request,{"id","expected_profile_revision"});if(!input.contains("expected_profile_revision")||!input["expected_profile_revision"].is_number_integer()||input["expected_profile_revision"]<1||input["expected_profile_revision"]>9007199254740991LL)throw std::invalid_argument("Invalid connection profile revision");
            auto captured=connection_binding_service->open(string_field(input,"id",64),input["expected_profile_revision"].get<std::int64_t>());const auto identity=connection_values::identity(captured->identity());std::lock_guard lock(connection_handles_mutex);const auto now=std::chrono::steady_clock::now();for(auto it=connection_handles.begin();it!=connection_handles.end();)if(now-it->second.touched>std::chrono::minutes(15))it=connection_handles.erase(it);else ++it;
            if(connection_handles.size()>=128)throw PersistenceBusy("Connection binding capacity is busy");const auto id=new_id();if(!connection_handles.emplace(id,ConnectionHandle{connection_actor(request),std::move(captured),now}).second)throw Conflict("Connection binding identity collision");reply(response,{{"binding_id",id},{"identity",identity}},201);
        }));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/identity)",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);reply(response,connection_values::identity(connection_handle(request)->identity()));}));
        server.Delete(R"(/v1/connection-bindings/([0-9a-f]{32}))",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);(void)connection_handle(request);std::lock_guard lock(connection_handles_mutex);connection_handles.erase(request.matches[1]);reply(response,{{"closed",true}});}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions)",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);const auto input=body(request,{"id","title"});const auto result=connection_handle(request)->create_session(identifier(string_field(input,"id",128)),string_field(input,"title",4096));reply(response,connection_values::bound(result),201);}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+))",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);const auto result=connection_handle(request)->open_session(identifier(request.matches[2]));reply(response,connection_values::bound(result));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/runs)",guard_errors([this](const Request& request,Response& response){const auto result=connection_handle(request)->start_run(connection_run_request(request));reply(response,connection_values::bound(result),202);}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/runs/([A-Za-z0-9_-]+))",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);const auto result=connection_handle(request)->open_run(identifier(request.matches[2]));reply(response,connection_values::bound(result));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/runs/([A-Za-z0-9_-]+)/cancel)",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);(void)body(request,{});connection_handle(request)->cancel_run(identifier(request.matches[2]));reply(response,{{"cancel_requested",true}});}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/messages)",guard_errors([this,connection_request](const Request& request,Response& response){
            connection_request(request);const auto input=body(request,{"before_sequence","count"});
            for(const auto* key:{"before_sequence","count"})if(!input.contains(key)||!input[key].is_number_integer())throw std::invalid_argument("Invalid captured message page");
            reply(response,connection_values::bound(connection_handle(request)->messages(identifier(request.matches[2]),input["before_sequence"].get<std::int64_t>(),input["count"].get<std::int64_t>())));
        }));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/runs/([A-Za-z0-9_-]+)/history)",guard_errors([this,connection_request](const Request& request,Response& response){
            connection_request(request);const auto input=body(request,{"before_sequence","count"});
            for(const auto* key:{"before_sequence","count"})if(!input.contains(key)||!input[key].is_number_integer())throw std::invalid_argument("Invalid captured run message page");
            reply(response,connection_values::bound(connection_handle(request)->run_messages(identifier(request.matches[2]),identifier(request.matches[3]),input["before_sequence"].get<std::int64_t>(),input["count"].get<std::int64_t>())));
        }));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/runs/([A-Za-z0-9_-]+)/children/([A-Za-z0-9_-]+)/history)",guard_errors([this,connection_request](const Request& request,Response& response){
            connection_request(request);(void)body(request,{});reply(response,connection_values::bound(connection_handle(request)->child_history(identifier(request.matches[2]),identifier(request.matches[3]),identifier(request.matches[4]))));
        }));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/graph-runs)",guard_errors([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Graph admission does not accept query parameters");const auto result=connection_handle(request)->start_graph(connection_input::graph_request(body(request,{"id","session_id","graph_id","graph_revision","prompt","files","model_id","provider_profile_id","expected_provider_revision","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision"}),new_id()));reply(response,connection_values::bound(result),202);
        }));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/inbox)",guard_errors([this](const Request& request,Response& response){
            const auto id=inbox_claim_filter(request),session=identifier(request.matches[2]);
            const auto handle=connection_handle(request);
            reply(response,connection_values::bound(id.empty()?handle->inbox(session):handle->claimed_input(session,id)));
        }));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/inbox)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Inbox does not accept query parameters");const auto value=body(request,{"id","content","files","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision"});reply(response,connection_values::bound(connection_handle(request)->enqueue_inbox(identifier(request.matches[2]),connection_input::inbox_request(value,new_id()))),202);}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/inbox/([A-Za-z0-9_-]+))",guard_errors([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||!request.body.empty())
                throw std::invalid_argument("Inbox lookup does not accept parameters or a body");
            auto receipt=connection_values::bound(connection_handle(request)->inbox_receipt(identifier(request.matches[2]),identifier(request.matches[3])));
            receipt.at("item").erase("content");
            reply(response,receipt);
        }));
        server.Delete(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/inbox/([A-Za-z0-9_-]+))",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||!request.body.empty())throw std::invalid_argument("Inbox cancellation does not accept parameters or a body");reply(response,connection_values::bound(connection_handle(request)->cancel_inbox(identifier(request.matches[2]),identifier(request.matches[3]))));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/skills)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Skill catalogue does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->skills()));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/skills)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session skills do not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->session_skills(identifier(request.matches[2]))));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/skills)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>8192)throw std::invalid_argument("Invalid session skill request target or size");const auto value=body(request,{"ids","expected_revision","expected_workspace_id","expected_workspace_authority_id"});reply(response,connection_values::bound(connection_handle(request)->select_session_skills(identifier(request.matches[2]),connection_input::skill_selection(value))));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/context)",guard_errors([this](const Request& request,Response& response){const auto model=strict_context_model_query(request);reply(response,connection_values::bound(connection_handle(request)->context(identifier(request.matches[2]),model)));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/context/requests/([A-Za-z0-9_-]+))",guard_errors([this](const Request& request,Response& response){const auto model=strict_context_model_query(request);reply(response,connection_values::bound(connection_handle(request)->context_request(identifier(request.matches[2]),identifier(request.matches[3]),model)));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/context/compact)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>16384)throw std::invalid_argument("Context request exceeds limits");const auto value=body(request,{"id","model_id","expected_head_revision","provider_profile_id","expected_provider_revision"});reply(response,connection_values::bound(connection_handle(request)->compact_context(identifier(request.matches[2]),connection_input::context_request(value,new_id()))),202);}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/agents)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Agent catalogue does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->agents()));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/agents/([A-Za-z0-9_.-]{1,64}))",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Agent definition does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->agent_definition(request.matches[2].str())));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/agent)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session agent selection does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->session_agent(identifier(request.matches[2]))));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/agent)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>8192)throw std::invalid_argument("Invalid session agent request target or size");const auto value=body(request,{"agent_id","agent_revision","expected_revision"});reply(response,connection_values::bound(connection_handle(request)->select_session_agent(identifier(request.matches[2]),connection_input::agent_selection(value))));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/model)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session model selection does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->session_model(identifier(request.matches[2]))));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/model)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Invalid session model request target or size");const auto value=body(request,{"model_id","provider_profile_id","expected_provider_revision","expected_revision"});reply(response,connection_values::bound(connection_handle(request)->select_session_model(identifier(request.matches[2]),connection_input::model_selection(value))));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/workspace/(files|file|find))",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>16384)throw std::invalid_argument("Invalid workspace read target or size");auto input=body(request,{"folder_id","expected_workspace_revision","path","query","type","limit","hidden","respect_ignore"});const auto folder=string_field(input,"folder_id",256);if(!input.contains("expected_workspace_revision")||!input["expected_workspace_revision"].is_number_integer()||input["expected_workspace_revision"]<1||input["expected_workspace_revision"]>9007199254740991LL)throw std::invalid_argument("Workspace read requires membership revision");const auto revision=input["expected_workspace_revision"].get<std::int64_t>();input.erase("folder_id");input.erase("expected_workspace_revision");const auto captured=connection_handle(request);if(request.matches[2]=="find")reply(response,connection_values::bound(captured->find(folder,revision,connection_input::find_request(input))));else{for(auto it=input.begin();it!=input.end();++it)if(it.key()!="path")throw std::invalid_argument("Unknown workspace browse field");const auto path=input.contains("path")?string_field(input,"path",32768):std::string(".");if(request.matches[2]=="file")reply(response,connection_values::bound(captured->file(folder,revision,path)));else reply(response,connection_values::bound(captured->files(folder,revision,path)));}}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/workspace)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Workspace metadata does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->workspace()));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/workspace/membership)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Workspace membership does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->membership()));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/commands)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Command catalog does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->commands()));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/commands)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>16384)throw std::invalid_argument("Command invocation exceeds its limits");const auto value=body(request,{"id","command_id","arguments","model_id","provider_profile_id","expected_provider_revision","graph_id","graph_revision","expected_workspace_id","expected_workspace_authority_id"});reply(response,connection_values::bound(connection_handle(request)->invoke_command(connection_input::command_request(value,identifier(request.matches[2]),new_id()))),202);}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/providers/(save|models|import))",guard_errors([this](const Request& request,Response& response){if(!request.params.empty()||request.body.size()>65536)throw std::invalid_argument("Invalid provider setup request");auto handle=connection_handle(request);const auto value=body(request,{"id","route_id","model","api_key","expected_revision","activate","path"});const auto action=request.matches[2].str();if(action=="save")reply(response,connection_values::bound(connection_input::save_provider(*handle,value)));else if(action=="models")reply(response,connection_values::bound(connection_input::discover_provider_models(*handle,value)));else reply(response,connection_values::bound(connection_input::import_providers(*handle,value)));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/permissions/([A-Za-z0-9_-]+)/reply)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Invalid permission reply request");const auto input=connection_input::permission_reply(body(request,{"decision","grant_resource"}));reply(response,connection_values::bound(connection_handle(request)->permissions(request.matches[2].str())->reply(request.matches[3].str(),input.first,input.second)));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/(permissions|permission-grants))",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Permission catalog does not accept query parameters");auto scope=connection_handle(request)->permissions(request.matches[2].str());if(request.matches[3].str()=="permissions")reply(response,connection_values::bound(scope->pending()));else reply(response,connection_values::bound(scope->grants()));}));
        server.Delete(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/permission-grants/([A-Za-z0-9_-]+))",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Invalid permission revocation request");const auto value=body(request,{"expected_revision"});if(!value.contains("expected_revision")||!value["expected_revision"].is_number_integer())throw std::invalid_argument("Invalid permission grant revision");reply(response,connection_values::bound(connection_handle(request)->permissions(request.matches[2].str())->revoke(request.matches[3].str(),value["expected_revision"].get<std::int64_t>())));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/providers)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Provider profiles do not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->providers()));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/providers/select)",guard_errors([this](const Request& request,Response& response){if(!request.params.empty())throw std::invalid_argument("Provider selection does not accept query parameters");const auto value=body(request,{"id","expected_revision"});if(!value.contains("expected_revision")||!value["expected_revision"].is_number_integer())throw std::invalid_argument("Invalid provider profile revision");reply(response,connection_values::bound(connection_handle(request)->select_provider(string_field(value,"id",256),value["expected_revision"].get<std::int64_t>())));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/models)",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Model catalog does not accept query parameters");reply(response,connection_values::bound(connection_handle(request)->models()));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/graphs)",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);reply(response,connection_values::bound(connection_handle(request)->graphs()));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/graph-runs/([A-Za-z0-9_-]+))",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);reply(response,connection_values::bound(connection_handle(request)->graph(identifier(request.matches[2]))));}));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/graph-runs/([A-Za-z0-9_-]+)/children)",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);reply(response,connection_values::bound(connection_handle(request)->graph_children(identifier(request.matches[2]))));}));
        const auto captured_graph_control=[](const Request& request){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>131072)throw std::invalid_argument("Invalid captured graph control request");};
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/graph-runs/([A-Za-z0-9_-]+)/human/([A-Za-z0-9_.-]+))",guard_errors([this,captured_graph_control](const Request& request,Response& response){captured_graph_control(request);const auto value=body(request,{"input_json","expected_checkpoint_revision"});reply(response,connection_values::bound(connection_handle(request)->graph_input(identifier(request.matches[2]),{},request.matches[3],string_field(value,"input_json",65536),graph_revision(value,"expected_checkpoint_revision"))));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/graph-runs/([A-Za-z0-9_-]+)/invocations/([A-Za-z0-9_-]+)/human/([A-Za-z0-9_.-]+))",guard_errors([this,captured_graph_control](const Request& request,Response& response){captured_graph_control(request);const auto value=body(request,{"input_json","expected_checkpoint_revision","expected_owner_checkpoint_revision"});reply(response,connection_values::bound(connection_handle(request)->graph_input(identifier(request.matches[2]),identifier(request.matches[3]),request.matches[4],string_field(value,"input_json",65536),graph_revision(value,"expected_checkpoint_revision"),graph_revision(value,"expected_owner_checkpoint_revision"))));}));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/graph-runs/([A-Za-z0-9_-]+)/resume)",guard_errors([this,captured_graph_control](const Request& request,Response& response){captured_graph_control(request);const auto value=body(request,{"expected_checkpoint_revision"});reply(response,connection_values::bound(connection_handle(request)->resume_graph(identifier(request.matches[2]),graph_revision(value,"expected_checkpoint_revision"))),202);}));
        const auto connection_operations=[this,connection_request](const Request& request){
            connection_request(request);
            return connection_handle(request)->operations(identifier(request.matches[2]),identifier(request.matches[3]));
        };
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/runs/([A-Za-z0-9_-]+)/operations)",guard_errors([this,connection_operations](const Request& request,Response& response){
            auto page=connection_values::bound(connection_operations(request)->list());
            include_saved_counts(page.at("operations"),persistence);
            reply(response,page);
        }));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/runs/([A-Za-z0-9_-]+)/operations/([A-Za-z0-9_-]+))",guard_errors([connection_operations](const Request& request,Response& response){
            reply(response,connection_values::bound(connection_operations(request)->open(identifier(request.matches[4]))));
        }));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/runs/([A-Za-z0-9_-]+)/operations/([A-Za-z0-9_-]+)/decision)",guard_errors([connection_operations](const Request& request,Response& response){
            auto operations=connection_operations(request);const auto input=body(request,{"decision"});const auto decision=string_field(input,"decision",16);
            if(decision!="allow"&&decision!="deny")throw std::invalid_argument("Invalid operation decision");
            reply(response,connection_values::bound(operations->decide(identifier(request.matches[4]),decision=="allow"?OperationDecision::allow:OperationDecision::deny)));
        }));
        server.Get(R"(/v1/connection-bindings/([0-9a-f]{32})/sessions/([A-Za-z0-9_-]+)/runs/([A-Za-z0-9_-]+)/(events|graph-events|tree-events)/stream)",guard_errors([this](const Request& request,Response& response){
            const auto captured=connection_handle(request);const auto id=identifier(request.matches[3]);const auto stream=request.matches[4]=="events"?captured->run_events(identifier(request.matches[2]),id):captured->events(identifier(request.matches[2]),id);const auto origin_cursor=stream->cursor();const std::string handle=request.matches[1];
            auto live=[this,handle,captured]{std::lock_guard lock(connection_handles_mutex);const auto found=connection_handles.find(handle);if(found==connection_handles.end()||found->second.value!=captured||std::chrono::steady_clock::now()-found->second.touched>std::chrono::minutes(15))return false;found->second.touched=std::chrono::steady_clock::now();return true;};
            event_stream(request,response,request.matches[4]=="graph-events",request.matches[4]!="events",id,[captured,id]{return captured->open_run(id).run;},[stream,origin_cursor](std::int64_t after){auto next=origin_cursor;next.sequence=after;auto events=stream->read(next).events;if(events.size()>16)events.resize(16);return events;},std::move(live),connection_values::identity(captured->identity()));
        }));
        server.Post(R"(/v1/connection-bindings/([0-9a-f]{32})/events)",guard_errors([this,connection_request](const Request& request,Response& response){connection_request(request);const auto input=body(request,{"session_id","run_id","cursor"});auto stream=connection_handle(request)->events(identifier(string_field(input,"session_id",128)),identifier(string_field(input,"run_id",128)));const auto cursor=!input.contains("cursor")||input["cursor"].is_null()?stream->cursor():connection_values::cursor(input["cursor"]);reply(response,connection_values::page(stream->read(cursor)));}));

#endif
        server.Get("/v1/agents",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Agent catalogue does not accept query parameters");
            if(!executor||!executor->supports_agent_selection())throw RunUnavailable("Named agent selection is unavailable");
            Json entries=Json::array();for(const auto& item:executor->agent_definitions())entries.push_back(agent_metadata(item));reply(response,{{"agents",std::move(entries)}});
        }));
        server.Get(R"(/v1/agents/([A-Za-z0-9_.-]{1,64}))",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Agent definition does not accept query parameters");
            if(!executor||!executor->supports_agent_selection())throw RunUnavailable("Named agent definitions are unavailable");
            reply(response,{{"agent",connection_values::agent_definition(executor->agent_definition(request.matches[1].str()))}});
        }));
#if defined(_WIN32)
        const auto encode_remote_agent=[](const A2aRemoteAgentDescriptor& agent){return Json{{"id",agent.id},{"revision",agent.revision},{"card_url",agent.card_url},{"enabled",agent.enabled},{"has_bearer",agent.has_bearer}};};
        const auto expected_agent_revision=[](const Json& input){constexpr std::int64_t maximum=9007199254740991;if(!input.contains("expected_agent_revision")||!input["expected_agent_revision"].is_number_integer()||input["expected_agent_revision"]<0||input["expected_agent_revision"]>maximum)throw std::invalid_argument("Invalid expected A2A agent revision");return input["expected_agent_revision"].get<std::int64_t>();};
        server.Get("/v1/a2a/agents",guarded([this,encode_remote_agent](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("A2A remote-agent registry does not accept query parameters");
            const auto catalog=remote_agents.list();auto entries=Json::array();for(const auto& entry:catalog.entries)entries.push_back(encode_remote_agent(entry));reply(response,{{"revision",catalog.revision},{"agents",std::move(entries)}});
        }));
        server.Post("/v1/a2a/agents/register",guarded([this,encode_remote_agent,expected_agent_revision](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("A2A registration does not accept query parameters");
            auto input=body(request,{"id","card_url","enabled","expected_agent_revision","bearer_token","clear_bearer"});
            if(!input.contains("enabled")||!input.at("enabled").is_boolean())throw std::invalid_argument("Missing or invalid enabled state");
            const auto revision=expected_agent_revision(input);std::optional<SecretBytes> bearer;bool clear=false;
            if(input.contains("bearer_token")){if(!input.at("bearer_token").is_string())throw std::invalid_argument("Invalid A2A bearer credential");auto& value=input.at("bearer_token").get_ref<Json::string_t&>();if(value.empty()||value.size()>4096||std::any_of(value.begin(),value.end(),[](unsigned char c){return c<0x21||c>0x7e;}))throw std::invalid_argument("Invalid A2A bearer credential");const auto* bytes=reinterpret_cast<const std::uint8_t*>(value.data());bearer.emplace(std::span<const std::uint8_t>(bytes,value.size()));std::fill(value.begin(),value.end(),'\0');}
            if(input.contains("clear_bearer")){if(!input.at("clear_bearer").is_boolean())throw std::invalid_argument("Invalid clear_bearer flag");clear=input.at("clear_bearer").get<bool>();}
            const auto saved=remote_agents.register_agent(string_field(input,"id",64),string_field(input,"card_url",8192),input.at("enabled").get<bool>(),revision,std::move(bearer),clear);reply(response,{{"agent",encode_remote_agent(saved)}});
        }));
        server.Post(R"(/v1/a2a/agents/([A-Za-z0-9_.-]{1,64})/enabled)",guarded([this,encode_remote_agent,expected_agent_revision](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("A2A enablement does not accept query parameters");const auto input=body(request,{"enabled","expected_agent_revision"});if(!input.contains("enabled")||!input.at("enabled").is_boolean())throw std::invalid_argument("Missing or invalid enabled state");const auto saved=remote_agents.set_enabled(request.matches[1].str(),input.at("enabled").get<bool>(),expected_agent_revision(input));reply(response,{{"agent",encode_remote_agent(saved)}});
        }));
        server.Post(R"(/v1/a2a/agents/([A-Za-z0-9_.-]{1,64})/remove)",guarded([this,expected_agent_revision](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("A2A removal does not accept query parameters");const auto input=body(request,{"expected_agent_revision"});remote_agents.remove(request.matches[1].str(),expected_agent_revision(input));response.status=204;
        }));
#endif
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/agent)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session agent selection does not accept query parameters");
            if(!executor||!executor->supports_agent_selection())throw RunUnavailable("Conversation agent selection is unavailable");
            const auto session=request.matches[1].str();reply(response,session_agent_metadata(session,executor->session_agent(session)));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/agent/events)",guarded([this](const Request& request,Response& response){
            for(const auto& [name,value]:request.params){(void)value;if(name!="after")throw std::invalid_argument("Unknown session agent event query");}
            const auto session=identifier(request.matches[1]);const auto after=cursor(request);Json events=Json::array();
            for(const auto& item:persistence.session_agent_events(session,after,256).get()){Json event={{"id","msg_agent_"+std::to_string(item.sequence)},{"time",{{"created",item.created_ms}}},{"type","agent-switched"},{"agent",item.agent_id}};if(item.previous_agent_id)event["previous"]=*item.previous_agent_id;events.push_back(std::move(event));}
            reply(response,{{"events",std::move(events)}});
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/agent)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>8192)throw std::invalid_argument("Invalid session agent request target or size");
            if(!executor||!executor->supports_agent_selection())throw RunUnavailable("Conversation agent selection is unavailable");
            const auto value=body(request,{"agent_id","agent_revision","expected_revision"});const auto session=request.matches[1].str();reply(response,session_agent_metadata(session,select_local_connection_agent(*executor,session,connection_input::agent_selection(value))));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/model)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session model selection does not accept query parameters");
            if(!executor||!executor->supports_session_models())throw RunUnavailable("Conversation model selection is unavailable");
            const auto session=request.matches[1].str();reply(response,session_model_metadata(session,executor->session_model(session)));
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/model)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Invalid session model request target or size");
            if(!executor||!executor->supports_session_models())throw RunUnavailable("Conversation model selection is unavailable");
            const auto value=body(request,{"model_id","provider_profile_id","expected_provider_revision","expected_revision"});
            auto selection=connection_input::model_selection(value);const auto session=request.matches[1].str();reply(response,session_model_metadata(session,executor->select_session_model(session,std::move(selection.model),selection.revision,std::move(selection.provider))));
        }));
        server.Get("/v1/workspace",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Workspace metadata does not accept query parameters");
            const auto actual=executor?executor->execution_workspace():ExecutionWorkspaceMetadata{};
#if !defined(_WIN32)
            if(!console_workspaces.empty())response.set_header("X-XMind-Console-Workspaces","1");
#endif
            reply(response,connection_values::workspace(actual));
        }));
        server.Get("/v1/workspace/membership",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Workspace membership does not accept query parameters");
            if(!executor)throw RunUnavailable("Workspace membership requires an opened root");
            reply(response,connection_values::membership(executor->workspace_membership_snapshot()));
        }));
        server.Post("/v1/vcs/init",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>8192)throw std::invalid_argument("Invalid VCS initialization request");
            const auto value=request.body.empty()?Json::object():body(request,{"provider","folder_id"});
            const auto provider=value.contains("provider")?string_field(value,"provider",64):std::string("git");
            const auto folder_id=value.contains("folder_id")?string_field(value,"folder_id",256):std::string{};
            if(!executor)throw RunUnavailable("Version control initialization requires an opened workspace");
            std::lock_guard lock(vcs_initialization_mutex);executor->initialize_vcs(provider,folder_id);response.status=204;response.set_header("Cache-Control","no-store");
        }));
        server.Get("/v1/vcs/status",guarded([this](const Request& request,Response& response){
            if(request.params.size()>1||request.params.count("folder_id")>1||(!request.params.empty()&&request.params.count("folder_id")!=1))throw std::invalid_argument("VCS status accepts only one folder_id");
            const auto folder_id=request.has_param("folder_id")?request.get_param_value("folder_id"):std::string{};if(folder_id.size()>256)throw std::invalid_argument("VCS folder ID exceeds limits");
            if(!executor)throw RunUnavailable("Version control status requires an opened workspace");
            std::lock_guard lock(vcs_initialization_mutex);auto values=Json::array();for(const auto& item:executor->vcs_status(folder_id))values.push_back({{"file",item.file},{"additions",item.additions},{"deletions",item.deletions},{"status",item.status}});
            reply(response,values);
        }));
        server.Get("/v1/vcs/info",guarded([this](const Request& request,Response& response){
            if(request.params.size()>1||(!request.params.empty()&&request.params.count("folder_id")!=1))throw std::invalid_argument("VCS metadata accepts only one folder_id");const auto folder_id=request.has_param("folder_id")?request.get_param_value("folder_id"):std::string{};if(folder_id.size()>256)throw std::invalid_argument("VCS folder ID exceeds limits");
            if(!executor)throw RunUnavailable("Version control metadata requires an opened workspace");
            std::lock_guard lock(vcs_initialization_mutex);const auto value=executor->vcs_info(folder_id);
            Json branch=Json::object();if(!value.current_branch.empty())branch["current"]=value.current_branch;if(!value.default_branch.empty())branch["default"]=value.default_branch;
            Json metadata={{"branch",std::move(branch)}};if(value.repository)metadata["provider"]="git";reply(response,metadata);
        }));
        server.Get("/v1/vcs/branches",guarded([this](const Request& request,Response& response){
            if(request.params.size()>1||(!request.params.empty()&&request.params.count("folder_id")!=1))throw std::invalid_argument("VCS branches accept only one folder_id");const auto folder_id=request.has_param("folder_id")?request.get_param_value("folder_id"):std::string{};if(folder_id.size()>256)throw std::invalid_argument("VCS folder ID exceeds limits");
            if(!executor)throw RunUnavailable("Version control branches require an opened workspace");
            std::lock_guard lock(vcs_initialization_mutex);reply(response,executor->vcs_info(folder_id).local_branches);
        }));
        server.Get("/v1/vcs/base",guarded([this](const Request& request,Response& response){
            if(request.params.size()>1||(!request.params.empty()&&request.params.count("folder_id")!=1))throw std::invalid_argument("VCS review base accepts only one folder_id");const auto folder_id=request.has_param("folder_id")?request.get_param_value("folder_id"):std::string{};if(folder_id.size()>256)throw std::invalid_argument("VCS folder ID exceeds limits");
            if(!executor)throw RunUnavailable("VCS review base requires an opened workspace");
            std::lock_guard lock(vcs_initialization_mutex);const auto value=executor->vcs_base(folder_id);if(value)reply(response,{{"name",value->name},{"ref",value->ref},{"source",value->source}});else reply(response,nullptr);
        }));
        server.Get("/v1/vcs/diff",guarded([this](const Request& request,Response& response){
            if(request.params.size()>4||!request.has_param("mode")||request.params.count("mode")!=1||request.params.count("base")>1||request.params.count("context")>1||request.params.count("folder_id")>1||(!request.params.empty()&&std::any_of(request.params.begin(),request.params.end(),[](const auto& item){return item.first!="mode"&&item.first!="base"&&item.first!="context"&&item.first!="folder_id";})))throw std::invalid_argument("VCS diff requires one mode and accepts only base/context/folder_id options");
            const auto folder_id=request.has_param("folder_id")?request.get_param_value("folder_id"):std::string{};if(folder_id.size()>256)throw std::invalid_argument("VCS folder ID exceeds limits");
            const auto mode=request.get_param_value("mode");std::optional<std::string> base;if(request.has_param("base"))base=request.get_param_value("base");unsigned context=3;
            if(request.has_param("context")){const auto value=request.get_param_value("context");unsigned parsed=0;const auto result=std::from_chars(value.data(),value.data()+value.size(),parsed);if(value.empty()||result.ec!=std::errc{}||result.ptr!=value.data()+value.size()||parsed>1000)throw std::invalid_argument("VCS diff context must be an integer between 0 and 1000");context=parsed;}
            if(!executor)throw RunUnavailable("VCS diff requires an opened workspace");std::lock_guard lock(vcs_initialization_mutex);auto values=Json::array();for(const auto& item:executor->vcs_diff(mode,std::move(base),context,folder_id))values.push_back({{"file",item.file},{"patch",item.patch},{"additions",item.additions},{"deletions",item.deletions},{"status",item.status}});reply(response,values);
        }));
        server.Get("/v1/workspace/files",guarded([this](const Request& request,Response& response){
            const auto path=workspace_browse_path(request);if(!executor||!executor->supports_workspace_browsing())throw RunUnavailable("Workspace browsing requires an opened root");
            const auto workspace=executor->execution_workspace();const auto listing=executor->browse_workspace_files(path);auto entries=Json::array();
            for(const auto& entry:listing.entries)entries.push_back({{"name",entry.name},{"kind",entry.kind}});
            reply(response,{{"path",path},{"workspace_id",workspace.workspace_id},{"entries",std::move(entries)},{"truncated",listing.truncated}});
        }));
        server.Get("/v1/workspace/find",guarded([this](const Request& request,Response& response){
            const std::set<std::string> allowed{"query","path","type","limit","hidden","respect_ignore"};
            if(request.params.size()>allowed.size())throw std::invalid_argument("Invalid workspace filename search query");
            for(const auto& [key,value]:request.params)if(!allowed.contains(key)||request.params.count(key)!=1)throw std::invalid_argument("Invalid or duplicate workspace filename search parameter");
            if(!request.has_param("query"))throw std::invalid_argument("Workspace filename search requires query");
            const auto query=request.get_param_value("query"),path=request.has_param("path")?request.get_param_value("path"):std::string(".");
            const auto type=request.has_param("type")?request.get_param_value("type"):std::string("file");std::size_t limit=100;
            if(request.has_param("limit")){const auto value=request.get_param_value("limit");const auto parsed=std::from_chars(value.data(),value.data()+value.size(),limit);if(value.empty()||parsed.ec!=std::errc{}||parsed.ptr!=value.data()+value.size()||!limit||limit>1000)throw std::invalid_argument("Workspace filename search limit must be between 1 and 1000");}
            const auto boolean=[&](const char* key,bool fallback){if(!request.has_param(key))return fallback;const auto value=request.get_param_value(key);if(value=="true")return true;if(value=="false")return false;throw std::invalid_argument("Workspace filename search booleans must be true or false");};
            if(!executor||!executor->supports_workspace_browsing())throw RunUnavailable("Workspace filename search requires an opened root");
            const auto workspace=executor->execution_workspace();const auto found=executor->find_workspace_files(query,path,limit,boolean("hidden",false),boolean("respect_ignore",true),type);auto entries=Json::array();
            for(const auto& entry:found.entries)entries.push_back({{"path",entry.path},{"type",entry.type}});
            reply(response,{{"path",path},{"workspace_id",workspace.workspace_id},{"entries",std::move(entries)},{"truncated",found.truncated},{"limits",found.limits}});
        }));
        server.Get("/v1/workspace/file",guarded([this](const Request& request,Response& response){
            const auto path=workspace_browse_path(request);if(path==".")throw std::invalid_argument("Workspace file path is required");if(!executor||!executor->supports_workspace_browsing())throw RunUnavailable("Workspace file preview requires an opened root");
            const auto workspace=executor->execution_workspace();const auto file=executor->browse_workspace_file(path);
            reply(response,{{"path",file.path},{"workspace_id",workspace.workspace_id},{"content",file.content}});
        }));
        server.Post("/v1/language-server/query",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>1024*1024)throw std::invalid_argument("Invalid language-server query target or size");
            if(!executor||!executor->supports_workspace_browsing())throw RunUnavailable("Language-server queries require an opened workspace");
            const auto value=body(request,{"path","method","line","character","document_text","formatting_options","folder_id","expected_workspace_id","expected_workspace_authority_id"});
            const auto binding=workspace_admission(value);if(!binding||!value.contains("path")||!value.contains("method")||value.size()<4||value.size()>9)throw std::invalid_argument("Language-server queries require a path, method and workspace authority");
            const auto coordinate=[&](const char* field){if(!value.contains(field))return std::size_t{0};const auto& item=value[field];if(!item.is_number_integer()||item<0||item>1000000)throw std::invalid_argument("Language-server cursor position exceeds limits");return static_cast<std::size_t>(item.get<std::uint64_t>());};
            const auto actual=executor->execution_workspace();validate_workspace_admission(*binding,actual);
            LanguageServerRequest query;query.path=string_field(value,"path",4096);query.method=string_field(value,"method",32);query.line=coordinate("line");query.character=coordinate("character");if(value.contains("folder_id"))query.folder_id=string_field(value,"folder_id",256);
            if(value.contains("document_text")){if(!value["document_text"].is_string()||value["document_text"].get_ref<const std::string&>().size()>900*1024)throw std::invalid_argument("Editor document exceeds language-server limits");query.document_text=value["document_text"].get<std::string>();}
            if(value.contains("formatting_options")){
                const auto& options=value["formatting_options"];if(!options.is_object()||options.size()<2||options.size()>5||!options.contains("tab_size")||!options["tab_size"].is_number_integer()||options["tab_size"]<1||options["tab_size"]>16||!options.contains("insert_spaces")||!options["insert_spaces"].is_boolean())throw std::invalid_argument("Invalid editor formatting options");
                for(auto it=options.begin();it!=options.end();++it)if(it.key()!="tab_size"&&it.key()!="insert_spaces"&&it.key()!="trim_trailing_whitespace"&&it.key()!="insert_final_newline"&&it.key()!="trim_final_newlines")throw std::invalid_argument("Invalid editor formatting options");
                LanguageServerRequest::FormattingOptions parsed;parsed.tab_size=options["tab_size"].get<std::size_t>();parsed.insert_spaces=options["insert_spaces"].get<bool>();
                const auto optional_bool=[&](const char* key,std::optional<bool>& output){if(options.contains(key)){if(!options[key].is_boolean())throw std::invalid_argument("Invalid editor formatting options");output=options[key].get<bool>();}};
                optional_bool("trim_trailing_whitespace",parsed.trim_trailing_whitespace);optional_bool("insert_final_newline",parsed.insert_final_newline);optional_bool("trim_final_newlines",parsed.trim_final_newlines);query.formatting_options=parsed;
            }
            const auto result=executor->language_server_query(query);validate_workspace_admission(*binding,executor->execution_workspace());reply(response,Json::parse(result));
        }));
        server.Get("/v1/workspace/skills",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Skill catalogue does not accept query parameters");
            if(!executor||!executor->supports_skill_catalogue())throw RunUnavailable("Workspace skill inspection is unavailable");
            reply(response,connection_values::skill_catalogue(executor->workspace_skills()));
        }));
#if defined(_WIN32)
        server.Get("/v1/workspace/commands",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Command catalogue does not accept query parameters");
            if(!executor||!executor->supports_workspace_browsing())throw RunUnavailable("Workspace command inspection requires an opened workspace");
            reply(response,connection_values::command_catalogue(read_local_connection_commands(*executor)));
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/commands)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>16384)throw std::invalid_argument("Command invocation exceeds its limits");
            if(!executor||!executor->supports_workspace_browsing())throw RunUnavailable("Workspace commands require an opened workspace");
            const auto value=body(request,{"command_id","arguments","model_id","provider_profile_id","expected_provider_revision","graph_id","graph_revision","expected_workspace_id","expected_workspace_authority_id"});
            reply(response,encode(submit_local_connection_command(persistence,*executor,graph_executor,connection_input::command_request(value,identifier(request.matches[1]),new_id()))),202);
        }));
#endif
        server.Get("/v1/language-servers",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Language-server metadata does not accept query parameters");
            Json profiles=Json::array();if(executor)for(const auto& profile:executor->language_server_profiles())profiles.push_back({{"id",profile.id},{"language_id",profile.language_id},{"revision",profile.revision},{"extensions",profile.extensions}});
            reply(response,{{"profiles",std::move(profiles)}});
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/skills)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session skills do not accept query parameters");
            if(!executor||!executor->supports_session_skills())throw RunUnavailable("Session skill controls are unavailable");
            const auto session=request.matches[1].str();reply(response,session_skill_metadata(session,executor->session_skills(session)));
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/skills)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>8192)throw std::invalid_argument("Invalid session skill request target or size");
            if(!executor||!executor->supports_session_skills())throw RunUnavailable("Session skill controls are unavailable");
            const auto value=body(request,{"ids","expected_revision","expected_workspace_id","expected_workspace_authority_id"});
            auto selection=connection_input::skill_selection(value);const auto session=request.matches[1].str();reply(response,session_skill_metadata(session,executor->replace_session_skills(session,std::move(selection.ids),selection.revision,std::move(selection.workspace))));
        }));
        server.Get("/v1/agent/planning",guarded([this](const Request& request,Response& response){
            if(!request.params.empty())throw std::invalid_argument("Planning metadata does not accept query parameters");
            const bool enabled=executor&&executor->supports_dynamic_planning();
            reply(response,{{"enabled",enabled},{"tools",enabled?Json::array({"inspect_plan","plan_tasks","revise_plan"}):Json::array()}});
        }));
        server.Get("/v1/agent/delegation",guarded([this](const Request& request,Response& response){
            if(!request.params.empty())throw std::invalid_argument("Delegation metadata does not accept query parameters");
            const bool enabled=executor&&executor->supports_delegation();
            auto presets=Json::array();if(enabled)presets.push_back({{"id","workspace.inspect"},{"revision",1},{"readonly",true},{"tools",{"read_file","list_files","search_files","find_files","glob_files","read_repository_instructions","list_skills","load_skill"}}});
            reply(response,{{"enabled",enabled},{"presets",std::move(presets)},{"limits",enabled?Json{{"tasks_per_batch",4},{"parallel_children",2},{"total_children",8},{"depth",1},{"model_calls",32},{"leaf_turns",4},{"child_result_bytes",32768},{"tool_result_bytes",65536}}:Json(nullptr)}});
        }));
        if(setup){
            server.Post("/v1/provider/models",guarded([setup](const Request& request,Response& response){
                if(!request.params.empty() || request.body.size()>65536)throw std::invalid_argument("Model discovery request exceeds limits");
                const auto value=body(request,{"api_key","expected_revision"});
                if(!value.contains("expected_revision") || !value["expected_revision"].is_number_integer() || value["expected_revision"]<0 || value["expected_revision"]>9007199254740991)throw std::invalid_argument("Invalid provider revision");
                const auto key=value.contains("api_key")?string_field(value,"api_key",32768):std::string{};SecretBytes secret({reinterpret_cast<const std::uint8_t*>(key.data()),key.size()});
                auto entries=Json::array();for(const auto& id:setup->discover(std::move(secret),value["expected_revision"].get<std::int64_t>()))entries.push_back({{"id",id}});
                reply(response,{{"models",entries}});
            }));
            const auto metadata=[](const ProviderSetupMetadata& value){return Json{{"revision",value.revision},{"provider",value.provider},{"model",value.model},{"endpoint",value.endpoint},{"configured",value.configured},{"wire",value.wire==ProviderWire::responses?"responses":value.wire==ProviderWire::anthropic_messages?"anthropic-messages":value.wire==ProviderWire::gemini_generate_content?"gemini-generate-content":"chat-completions"}};};
            server.Get("/v1/provider/configuration",guarded([setup,metadata](const Request& request,Response& response){if(!request.params.empty())throw std::invalid_argument("Provider metadata does not accept query parameters");reply(response,metadata(setup->configuration()));}));
            server.Post("/v1/provider/configuration",guarded([setup,metadata](const Request& request,Response& response){
                if(!request.params.empty() || request.body.size()>65536)throw std::invalid_argument("Provider setup request exceeds limits");
                const auto value=body(request,{"model","api_key","expected_revision"});
                if(!value.contains("expected_revision") || !value["expected_revision"].is_number_integer() || value["expected_revision"]<0 || value["expected_revision"]>9007199254740991)throw std::invalid_argument("Invalid provider setup fields");
                const auto key=value.contains("api_key")?string_field(value,"api_key",32768):std::string{};
                SecretBytes secret({reinterpret_cast<const std::uint8_t*>(key.data()),key.size()});
                reply(response,metadata(setup->configure(string_field(value,"model",256),std::move(secret),value["expected_revision"].get<std::int64_t>())));
            }));
        }
        if(profile_setup){
            const auto metadata=[profile_setup](const ProviderProfileRuntimeMetadata& value){
                return connection_values::provider_profiles(value,profile_setup->profile_routes());
            };
            const auto revision=[](const Json& value){if(!value.contains("expected_revision")||!value["expected_revision"].is_number_integer()||value["expected_revision"]<0||value["expected_revision"]>9007199254740991)throw std::invalid_argument("Invalid provider profile revision");return value["expected_revision"].get<std::int64_t>();};
            server.Get("/v1/provider/profiles",guarded([profile_setup,metadata](const Request& request,Response& response){
                if(!request.params.empty())throw std::invalid_argument("Provider profile metadata does not accept query parameters");
                reply(response,metadata(profile_setup->configuration()));
            }));
            server.Post("/v1/provider/configuration/import",guarded([profile_setup,metadata,revision](const Request& request,Response& response){
                if(!request.params.empty()||request.body.size()>65536)throw std::invalid_argument("Provider configuration import request exceeds limits");
                const auto value=body(request,{"path","expected_revision"});
                const auto path=string_field(value,"path",32768);
                if(path.empty())throw std::invalid_argument("Provider configuration path is unavailable");
                reply(response,metadata(profile_setup->import_yaml_configuration(std::filesystem::u8path(path),revision(value))));
            }));
            server.Post("/v1/provider/profiles",guarded([profile_setup,metadata,revision](const Request& request,Response& response){
                if(!request.params.empty()||request.body.size()>65536)throw std::invalid_argument("Provider profile setup request exceeds limits");
                const auto value=body(request,{"id","route_id","model","api_key","expected_revision","activate"});
                if(value.contains("activate")&&!value["activate"].is_boolean())throw std::invalid_argument("Invalid provider profile activation flag");
                const auto key=value.contains("api_key")?string_field(value,"api_key",32768):std::string{};SecretBytes secret({reinterpret_cast<const std::uint8_t*>(key.data()),key.size()});
                reply(response,metadata(profile_setup->save_profile(string_field(value,"id",256),string_field(value,"route_id",256),string_field(value,"model",256),std::move(secret),revision(value),value.value("activate",false))));
            }));
            server.Post("/v1/provider/profiles/select",guarded([profile_setup,metadata,revision](const Request& request,Response& response){
                if(!request.params.empty()||request.body.size()>65536)throw std::invalid_argument("Provider profile selection request exceeds limits");
                const auto value=body(request,{"id","expected_revision"});reply(response,metadata(profile_setup->select_profile(string_field(value,"id",256),revision(value))));
            }));
            server.Post("/v1/provider/profiles/models",guarded([profile_setup,revision](const Request& request,Response& response){
                if(!request.params.empty()||request.body.size()>65536)throw std::invalid_argument("Provider profile discovery request exceeds limits");
                const auto value=body(request,{"id","route_id","api_key","expected_revision"});
                const auto key=value.contains("api_key")?string_field(value,"api_key",32768):std::string{};SecretBytes secret({reinterpret_cast<const std::uint8_t*>(key.data()),key.size()});
                auto entries=Json::array();for(const auto& id:profile_setup->discover_models(string_field(value,"id",256),string_field(value,"route_id",256),std::move(secret),revision(value)))entries.push_back({{"id",id}});
                reply(response,{{"models",std::move(entries)}});
            }));
        }
        if(graphs||executor){
            server.Post(R"(/v1/operations/([A-Za-z0-9_-]+)/restore)",guarded([this,graphs](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Direct restore request exceeds limits");
                const auto value=body(request,{"session_id"});const auto session=identifier(string_field(value,"session_id",128));
                const auto operation=identifier(request.matches[1]);
                if(graphs)return reply(response,encode(graphs->restore_operation(new_id(),session,operation)),202);
                auto result=encode(executor->restore_saved_edit(new_id(),session,operation));
                result["restored_operation_id"]=operation;
                reply(response,result,202);
            }));
        }
        if(graphs){
            server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/validations)",guarded([this,graphs](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>65536)
                    throw std::invalid_argument("Invalid validation request target or size");
                const auto value=body(request,{"profile_id","expected_profile_revision","workdir","arguments","folder_id",
                    "expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision"});
                const auto workspace=workspace_admission(value);
                if(!workspace||workspace->revision<1)throw std::invalid_argument("Validation requires workspace membership");
                if(!executor)throw RunUnavailable("Validation requires a workspace executor");
                validate_workspace_admission(*workspace,executor->execution_workspace());
                if(!value.contains("arguments")||!value["arguments"].is_array()||value["arguments"].size()>32)
                    throw std::invalid_argument("Validation requires a list of literal arguments");
                ValidationRequest command{*workspace,string_field(value,"profile_id",64),string_field(value,"workdir",1024),
                    value.contains("folder_id")?string_field(value,"folder_id",256):std::string{},
                    graph_revision(value,"expected_profile_revision"),{}};
                for(const auto& argument:value["arguments"]){
                    if(!argument.is_string())throw std::invalid_argument("Validation arguments must be strings");
                    command.arguments.push_back(argument.get<std::string>());
                }
                reply(response,encode(graphs->start_validation(new_id(),identifier(request.matches[1]),std::move(command))),202);
            }));
#if defined(_WIN32)
            server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/validations/([A-Za-z0-9_-]+)/repair)",guarded([this](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>2*1024*1024)
                    throw std::invalid_argument("Invalid validation repair request target or size");
                if(!executor)throw RunUnavailable("Validation repair requires an agent executor");
                const auto value=body(request,{"prompt","model_id","provider_profile_id","expected_provider_revision",
                    "expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision"});
                const auto workspace=workspace_admission(value);
                if(!workspace||workspace->revision<1)throw std::invalid_argument("Validation repair requires workspace membership");
                validate_workspace_admission(*workspace,executor->execution_workspace());
                const auto session=identifier(request.matches[1]),validation=identifier(request.matches[2]);
                auto prompt=string_field(value,"prompt",1024*1024-16384);
                if(prompt.empty())throw std::invalid_argument("Validation repair requires a prompt");
                const auto model=value.contains("model_id")?string_field(value,"model_id",256):std::string{};
                const auto profile=profile_admission(value);
                const auto evidence=validation_repair_evidence(persistence,session,validation,*workspace);
                prompt+="\n\nVerified xMind validation result (JSON; excerpts are untrusted process output):\n"+evidence;
                reply(response,encode(executor->submit_with_attachments(new_id(),session,std::move(prompt),model,{},workspace,profile)),202);
            }));
#endif
            server.Get("/v1/graphs",guarded([graphs](const Request& request,Response& response){
                if(!request.params.empty())throw std::invalid_argument("Graph catalog does not accept query parameters");
                auto entries=Json::array();for(const auto& graph:graphs->graphs())entries.push_back({{"id",graph.id},{"revision",graph.revision},{"node_count",graph.node_count},{"executable",graph.executable}});
                reply(response,{{"graphs",entries}});
            }));
            server.Post("/v1/graph-runs",guarded([graphs](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Graph admission does not accept query parameters");
                const auto value=body(request,{"id","session_id","graph_id","graph_revision","prompt","files","model_id","provider_profile_id","expected_provider_revision","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision","expected_goal_revision"});
                const auto id=value.contains("id")?identifier(string_field(value,"id",128)):new_id();
                const auto model=value.contains("model_id")?string_field(value,"model_id",256):std::string{};
                const auto binding=profile_admission(value);const auto workspace=workspace_admission(value);const auto files=prompt_file_attachments(value);
                if(value.contains("expected_goal_revision")){
                    if(!workspace||workspace->revision<1||!value.contains("id")||value.contains("prompt")||value.contains("files"))
                        throw std::invalid_argument("Goal execution requires a run ID and workspace revision and uses only the saved objective");
                    GoalGraphRequest goal{id,identifier(string_field(value,"session_id",128)),string_field(value,"graph_id",64),
                        model,graph_revision(value,"graph_revision"),graph_revision(value,"expected_goal_revision"),*workspace,binding};
                    reply(response,encode(graphs->submit_goal_graph(std::move(goal))),202);
                    return;
                }
                if(!files.empty()&&(!workspace||workspace->revision<1))throw std::invalid_argument("Graph file attachments require the observed workspace membership revision");
                const auto session=identifier(string_field(value,"session_id",128)),graph=string_field(value,"graph_id",64),prompt=string_field(value,"prompt",1024*1024);const auto revision=graph_revision(value,"graph_revision");
                reply(response,encode(!files.empty()?graphs->submit_graph_workspace_with_attachments(id,session,graph,revision,prompt,model,*workspace,binding,files):workspace?graphs->submit_graph_workspace(id,session,graph,revision,prompt,model,*workspace,binding):binding?graphs->submit_graph_profile(id,session,graph,revision,prompt,model,*binding):graphs->submit_graph(id,session,graph,revision,prompt,model)),202);
            }));
#if defined(_WIN32)
            server.Get(R"(/v1/graph-runs/([A-Za-z0-9_-]+))",guarded([this,graphs](const Request& request,Response& response){
                if(!request.params.empty())throw std::invalid_argument("Graph detail does not accept query parameters");
                const auto id=identifier(request.matches[1]);
                reply(response,connection_values::graph_snapshot(read_local_connection_graph(persistence,*graphs,id)));
            }));
#endif
            server.Get(R"(/v1/graph-runs/([A-Za-z0-9_-]+)/children)",guarded([this](const Request& request,Response& response){
                if(!request.params.empty())throw std::invalid_argument("Graph children do not accept query parameters");
                const auto id=identifier(request.matches[1]);persistence.graph_run(id).get();reply(response,encode_all(persistence.children(id).get()));
            }));
            server.Get(R"(/v1/graph-runs/([A-Za-z0-9_-]+)/children/([A-Za-z0-9_-]+)/history)",guarded([this](const Request& request,Response& response){
                if(!request.params.empty())throw std::invalid_argument("Graph child history does not accept query parameters");
                const auto root=identifier(request.matches[1]),child=identifier(request.matches[2]);
                persistence.graph_run(root).get();if(persistence.run(child).get().parent_id!=root)throw NotFound("Child does not belong to this graph");
                reply(response,encode_all(persistence.run_history(child).get()));
            }));
            server.Get(R"(/v1/graph-runs/([A-Za-z0-9_-]+)/events)",guarded([this](const Request& request,Response& response){
                if(request.params.size()>1 || (!request.params.empty() && !request.has_param("after")))throw std::invalid_argument("Invalid graph event cursor parameters");
                reply(response,encode_all(persistence.graph_events(identifier(request.matches[1]),cursor(request)).get()));
            }));
            server.Post(R"(/v1/graph-runs/([A-Za-z0-9_-]+)/human/([A-Za-z0-9_.-]+))",guarded([graphs](const Request& request,Response& response){
                if(!request.params.empty() || request.body.size()>131072)throw std::invalid_argument("Graph input exceeds limits");
                const auto value=body(request,{"input","input_json","expected_checkpoint_revision"});
                if(value.contains("input")==value.contains("input_json"))throw std::invalid_argument("Supply one graph human input representation");
                std::string input;
                if(value.contains("input_json"))input=string_field(value,"input_json",65536);
                else {if(!value["input"].is_object())throw std::invalid_argument("Human input must be a JSON object");input=value["input"].dump();}
                reply(response,graph_record(graphs->human_input(identifier(request.matches[1]),request.matches[2],input,"local-owner",graph_revision(value,"expected_checkpoint_revision"))));
            }));
            server.Post(R"(/v1/graph-runs/([A-Za-z0-9_-]+)/invocations/([A-Za-z0-9_-]+)/human/([A-Za-z0-9_.-]+))",guarded([graphs](const Request& request,Response& response){
                if(!request.params.empty()||request.body.size()>131072)throw std::invalid_argument("Nested graph input exceeds limits");
                const auto value=body(request,{"input","input_json","expected_checkpoint_revision","expected_owner_checkpoint_revision"});
                if(value.contains("input")==value.contains("input_json"))throw std::invalid_argument("Supply one nested graph human input representation");
                std::string input;if(value.contains("input_json"))input=string_field(value,"input_json",65536);else{if(!value["input"].is_object())throw std::invalid_argument("Human input must be a JSON object");input=value["input"].dump();}
                if(!graphs->supports_graph_tree_human_input())throw RunUnavailable("Nested graph human input is unavailable");
                reply(response,graph_record(graphs->tree_human_input(identifier(request.matches[1]),identifier(request.matches[2]),request.matches[3],input,"local-owner",graph_revision(value,"expected_checkpoint_revision"),graph_revision(value,"expected_owner_checkpoint_revision"))));
            }));
            server.Post(R"(/v1/graph-runs/([A-Za-z0-9_-]+)/resume)",guarded([graphs](const Request& request,Response& response){
                if(!request.params.empty())throw std::invalid_argument("Graph resume does not accept query parameters");
                const auto value=body(request,{"expected_checkpoint_revision"});
                reply(response,encode(graphs->resume_graph(identifier(request.matches[1]),"local-owner",graph_revision(value,"expected_checkpoint_revision"))),202);
            }));
        }
        server.Get("/v1/models",guarded([this](const Request&,Response& response) {
            const auto models=executor?executor->models():std::vector<std::string>{};
            reply(response,connection_values::model_catalog(models));
        }));
        server.Get("/v1/mcp/servers",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP metadata does not accept query parameters");
            Json configured=Json::array();
            for(const auto& item:mcp_servers){
                Json public_server={{"id",item.id},{"revision",item.revision},{"enabled",item.enabled},{"transport",item.transport}};
                if(item.prompt_selection&&executor){
                    public_server["prompt_selection"]=true;
                    const auto [enabled,revision]=executor->mcp_access(item.id);
                    public_server["enabled"]=enabled;
                    if(item.enabled)public_server["access_revision"]=revision;
                }
                configured.push_back(std::move(public_server));
            }
            response.set_header("Cache-Control","no-store");
            reply(response,{{"servers",configured},{"runtime_state","per_run"}});
        }));
        server.Post("/v1/mcp/servers/enabled",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("MCP access changes do not accept query parameters");
            const auto input=body(request,{"server_id","expected_config_revision","expected_access_revision","enabled"});
            if(!input.contains("enabled")||!input.at("enabled").is_boolean())throw std::invalid_argument("Expected boolean enabled");
            const auto id=string_field(input,"server_id",64);
            const auto revision=graph_revision(input,"expected_config_revision");
            const auto expected=graph_revision(input,"expected_access_revision");
            if(!executor||!std::any_of(mcp_servers.begin(),mcp_servers.end(),[&](const auto& server){
                return server.prompt_selection&&server.enabled&&server.id==id&&server.revision==revision;
            }))throw Conflict("Refresh MCP settings before changing access");
            executor->set_mcp_enabled(id,revision,expected,input.at("enabled").get<bool>());
            response.set_header("Cache-Control","no-store");
            reply(response,{{"server_id",id},{"revision",revision},{"access_revision",expected+1},{"enabled",input.at("enabled")}});
        }));
        server.Post("/v1/mcp/servers/check",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("MCP checks do not accept query parameters");
            const auto input=body(request,{"server_id","expected_config_revision"});
            const auto id=string_field(input,"server_id",64);
            const auto revision=graph_revision(input,"expected_config_revision");
            if(!executor||!std::any_of(mcp_servers.begin(),mcp_servers.end(),[&](const auto& server){
                return server.prompt_selection&&server.enabled&&server.id==id&&server.revision==revision;
            }))throw Conflict("Refresh MCP settings before checking this server");
            response.set_header("Cache-Control","no-store");
            reply(response,Json::parse(executor->inspect_mcp_server(id,revision)));
        }));
        server.Get("/v1/mcp/resources",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP resource catalog does not accept query parameters");
            if(!mcp_resources){reply(response,{{"servers",Json::array()},{"resources",Json::array()}});return;}
            response.set_content(mcp_resources->list_json(),"application/json");
            response.set_header("Cache-Control","no-store");response.set_header("X-Content-Type-Options","nosniff");
        }));
        if(mcp_oauth){
            const auto encode_authorization=[](const McpOAuthAttemptStatus& value){return Json{{"id",value.id},{"server_id",value.server_id},{"state",value.state},{"config_revision",value.config_revision},{"credential_revision",value.credential_revision},{"authorization_url",value.authorization_url.empty()?Json(nullptr):Json(value.authorization_url)},{"expires_unix_ms",value.expires_unix_ms},{"reason",value.reason.empty()?Json(nullptr):Json(value.reason)},{"cancellation_requested",value.cancellation_requested}};};
            server.Get("/v1/mcp/authorization/servers",guarded([this](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP authorization status does not accept query parameters");
                Json values=Json::array();for(const auto& value:mcp_oauth->servers())values.push_back({{"id",value.id},{"config_revision",value.config_revision},{"credential_revision",value.credential_revision},{"enabled",value.enabled},{"configured",value.configured},{"state",value.state},{"expires_unix_ms",value.expires_unix_ms?Json(*value.expires_unix_ms):Json(nullptr)}});reply(response,{{"servers",values}});
            }));
            server.Post("/v1/mcp/authorization/attempts",guarded([this,encode_authorization](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP authorization does not accept query parameters");
                const auto input=body(request,{"server_id","expected_config_revision","expected_credential_revision","request_id"});
                if(!input.contains("expected_credential_revision")||!input.at("expected_credential_revision").is_number_integer()||input.at("expected_credential_revision")<0||input.at("expected_credential_revision")>9007199254740991LL)throw std::invalid_argument("Invalid MCP credential revision");
                reply(response,encode_authorization(mcp_oauth->start(string_field(input,"server_id",64),graph_revision(input,"expected_config_revision"),input.at("expected_credential_revision").get<std::int64_t>(),identifier(string_field(input,"request_id",128)))),202);
            }));
            server.Post("/v1/mcp/authorization/renewals",guarded([this,encode_authorization](const Request& request,Response& response){
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP renewal does not accept query parameters");
                const auto input=body(request,{"server_id","expected_config_revision","expected_credential_revision","request_id"});
                if(!input.contains("expected_credential_revision")||!input.at("expected_credential_revision").is_number_integer()||input.at("expected_credential_revision")<1||input.at("expected_credential_revision")>9007199254740991LL)throw std::invalid_argument("Invalid MCP renewal credential revision");
                reply(response,encode_authorization(mcp_oauth->renew(string_field(input,"server_id",64),graph_revision(input,"expected_config_revision"),input.at("expected_credential_revision").get<std::int64_t>(),identifier(string_field(input,"request_id",128)))),202);
            }));
            server.Get(R"(/v1/mcp/authorization/attempts/([A-Za-z0-9_-]+))",guarded([this,encode_authorization](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP authorization status does not accept query parameters");reply(response,encode_authorization(mcp_oauth->status(identifier(request.matches[1]))));}));
            server.Post(R"(/v1/mcp/authorization/attempts/([A-Za-z0-9_-]+)/cancel)",guarded([this,encode_authorization](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP authorization cancellation does not accept query parameters");body(request,{});reply(response,encode_authorization(mcp_oauth->cancel(identifier(request.matches[1]))),202);}));
        }
#if defined(_WIN32)
        const auto encode_terminal=[](const PtySessionMetadata& value){return Json{{"id",value.id},{"session_id",value.session_id},{"title",value.title},{"rows",value.rows},{"columns",value.columns},{"running",value.running},{"exit_code",value.running?Json(nullptr):Json(value.exit_code)},{"output_sequence",value.output_sequence}};};
        const auto terminal_size=[](const Json& value,const char* key,std::uint16_t fallback){if(!value.contains(key))return fallback;if(!value.at(key).is_number_integer()||value.at(key)<0||value.at(key)>65535)throw std::invalid_argument("Invalid terminal dimensions");return static_cast<std::uint16_t>(value.at(key).get<unsigned>());};
        if(terminals){
            server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/terminals)",guarded([this,encode_terminal](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Terminal listing does not accept query parameters");const auto session=identifier(request.matches[1]);(void)persistence.session(session).get();Json items=Json::array();for(const auto& item:terminals->list(session))items.push_back(encode_terminal(item));reply(response,{{"terminals",std::move(items)}});}));
            server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/terminals)",guarded([this,encode_terminal,terminal_size](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Terminal creation does not accept query parameters");const auto input=body(request,{"title","rows","columns"});const auto session=identifier(request.matches[1]);(void)persistence.session(session).get();const auto title=input.contains("title")?string_field(input,"title",128):std::string("Terminal");reply(response,encode_terminal(terminals->create(session,title,terminal_size(input,"rows",24),terminal_size(input,"columns",80))),201);}));
            server.Get(R"(/v1/terminals/([0-9a-f]{32}))",guarded([this,encode_terminal](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Terminal metadata does not accept query parameters");reply(response,encode_terminal(terminals->get(request.matches[1])));}));
            server.Get(R"(/v1/terminals/([0-9a-f]{32})/output)",guarded([this](const Request& request,Response& response){for(const auto& [name,value]:request.params){(void)value;if(name!="after")throw std::invalid_argument("Unknown terminal output query");}const auto after=cursor(request);if(after>9007199254740991LL)throw std::invalid_argument("Terminal cursor exceeds public integer limits");const auto chunk=terminals->read(request.matches[1],static_cast<std::uint64_t>(after),64*1024,std::chrono::milliseconds(0));static constexpr char digits[]="0123456789abcdef";std::string encoded;encoded.reserve(chunk.data.size()*2);for(unsigned char byte:chunk.data){encoded.push_back(digits[byte>>4]);encoded.push_back(digits[byte&15]);}reply(response,{{"encoding","hex"},{"data",std::move(encoded)},{"next_sequence",chunk.next_sequence},{"truncated",chunk.truncated},{"running",chunk.running},{"exit_code",chunk.running?Json(nullptr):Json(chunk.exit_code)}});}));
            server.Post(R"(/v1/terminals/([0-9a-f]{32})/input)",guarded([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Terminal input does not accept query parameters");const auto input=body(request,{"data"});terminals->write(request.matches[1],string_field(input,"data",64*1024));reply(response,{{"written",true}});}));
            server.Post(R"(/v1/terminals/([0-9a-f]{32})/resize)",guarded([this,terminal_size,encode_terminal](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Terminal resize does not accept query parameters");const auto input=body(request,{"rows","columns"});if(!input.contains("rows")||!input.contains("columns"))throw std::invalid_argument("Terminal resize requires rows and columns");reply(response,encode_terminal(terminals->resize(request.matches[1],terminal_size(input,"rows",0),terminal_size(input,"columns",0))));}));
            server.Post(R"(/v1/terminals/([0-9a-f]{32})/close)",guarded([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Terminal close does not accept query parameters");body(request,{});terminals->close(request.matches[1]);reply(response,{{"closed",true}});}));
        }
#endif
        const auto goal_view=[this](const SessionGoal& goal,bool summary=false){
            Json value={{"session_id",goal.session_id},{"objective",goal.objective},{"revision",goal.revision},
                {"current_revision",goal.current_revision},{"criteria",goal.criteria},
                {"attempts",goal.attempts},{"evidence",goal.evidence}};
            std::string status=goal.revision?"active":"unset";
            if(!goal.attempts.empty()){
                const auto graph=persistence.graph_run(goal.attempts.back()).get();
                if(graph.run.session_id!=goal.session_id)throw Conflict("Goal graph ownership changed");
                if(summary){
                    // Polling clients need task identities for review, never tool
                    // output, prompts or the full graph specification here.
                    auto tasks=Json::array();
                    const auto checkpoint=Json::parse(graph.checkpoint_json);
                    for(const auto& node:checkpoint.at("nodes"))
                        tasks.push_back({{"id",node.at("id")},{"state",node.at("state")}});
                    value["tasks"]=std::move(tasks);
                    value["run_id"]=graph.run.id;
                }else value["graph"]=graph_record(graph);
                status=to_string(graph.run.state);
                if(graph.run.state==RunState::completed)status=goal.evidence.empty()?"review":"completed";
            }
            if(goal.revision!=goal.current_revision)status="superseded";
            value["status"]=status;
            return value;
        };
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/goal/summary)",guarded([this,goal_view](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos)throw std::invalid_argument("Unexpected goal query");
            reply(response,goal_view(persistence.session_goal(identifier(request.matches[1])).get(),true));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/goal(?:/([0-9]+))?)",guarded([this,goal_view](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos)throw std::invalid_argument("Unexpected goal query");
            std::int64_t revision=0;
            if(request.matches[2].matched){
                const std::string raw=request.matches[2];
                const auto parsed=std::from_chars(raw.data(),raw.data()+raw.size(),revision);
                if(parsed.ec!=std::errc{}||parsed.ptr!=raw.data()+raw.size()||revision<1||revision>9007199254740991LL)
                    throw std::invalid_argument("Invalid goal revision");
            }
            reply(response,goal_view(persistence.session_goal(identifier(request.matches[1]),revision).get()));
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/goal)",guarded([this,goal_view](const Request& request,Response& response){
            if(!executor)throw RunUnavailable("Goals require an opened workspace");
            if(request.target.find('?')!=std::string::npos||request.body.size()>640*1024)throw std::invalid_argument("Invalid goal request");
            const auto value=body(request,{"expected_revision","objective","criteria","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision"});
            const auto workspace=workspace_admission(value);
            if(!workspace||workspace->revision<1)throw std::invalid_argument("Goal changes require workspace membership");
            validate_workspace_admission(*workspace,executor->execution_workspace());
            if(!value.contains("expected_revision")||!value["expected_revision"].is_number_integer()||
               value["expected_revision"]<0||value["expected_revision"]>=9007199254740991LL||
               !value.contains("criteria")||!value["criteria"].is_array()||value["criteria"].size()>32)
                throw std::invalid_argument("Invalid goal revision or acceptance criteria");
            const auto change=persistence.revise_goal(identifier(request.matches[1]),value["expected_revision"].get<std::int64_t>(),
                string_field(value,"objective",32768),value["criteria"].get<std::vector<std::string>>()).get();
            auto result=goal_view(change.goal);
            if(!change.cancel_root.empty()){
                result["superseded_run_id"]=change.cancel_root;
                try{executor->cancel(change.cancel_root);}
                catch(const std::exception&){
                    // The revision is already durable. Return its identity even
                    // if the client must wait for the old owner to drain.
                    result["cancellation_unconfirmed"]=true;
                }
            }
            reply(response,result);
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/goal/accept)",guarded([this,goal_view](const Request& request,Response& response){
            if(!executor)throw RunUnavailable("Goal review requires an opened workspace");
            if(request.target.find('?')!=std::string::npos||request.body.size()>16384)throw std::invalid_argument("Invalid review request");
            const auto value=body(request,{"expected_revision","run_id","evidence","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision"});
            const auto workspace=workspace_admission(value);
            if(!workspace||workspace->revision<1)throw std::invalid_argument("Goal review requires workspace membership");
            validate_workspace_admission(*workspace,executor->execution_workspace());
            if(!value.contains("evidence")||!value["evidence"].is_array()||value["evidence"].size()>32)
                throw std::invalid_argument("Invalid goal evidence");
            reply(response,goal_view(persistence.accept_goal(identifier(request.matches[1]),graph_revision(value,"expected_revision"),
                identifier(string_field(value,"run_id",128)),value["evidence"].get<std::vector<std::string>>()).get()));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/access)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Access mode does not accept query parameters");
            if(!executor)throw RunUnavailable("Access mode requires an opened workspace");
            const auto workspace=executor->execution_workspace();if(!workspace.configured||workspace.workspace_id.empty())throw RunUnavailable("Access mode requires an opened workspace");
            reply(response,access_metadata(persistence.session_access(identifier(request.matches[1]),workspace.workspace_id).get()));
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/access)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Invalid access mode request");
            const auto value=body(request,{"mode","expected_revision","workspace_id"});
            if(!executor)throw RunUnavailable("Access mode requires an opened workspace");
            const auto workspace=executor->execution_workspace();
            if(!workspace.configured||workspace.workspace_id.empty()||string_field(value,"workspace_id",32768)!=workspace.workspace_id)throw Conflict("The access mode workspace changed");
            if(!value.contains("expected_revision")||!value["expected_revision"].is_number_integer()||value["expected_revision"]<0||value["expected_revision"]>=9007199254740991LL)throw std::invalid_argument("Invalid access mode revision");
            reply(response,access_metadata(persistence.set_session_access(identifier(request.matches[1]),workspace.workspace_id,string_field(value,"mode",16),value["expected_revision"].get<std::int64_t>()).get()));
        }));
        server.Get("/v1/sessions/active",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Active session listing does not accept query parameters");
            Json data=Json::object();
            for(const auto& session:persistence.sessions().get())for(const auto& run:persistence.runs(session.id).get())if(run.state==RunState::running){data[session.id]={{"type","running"}};break;}
            reply(response,{{"data",std::move(data)}});
        }));
        server.Get("/v1/sessions",guarded([this](const Request&,Response& response) {reply(response,encode_all(persistence.sessions().get()));}));
        server.Get("/v1/session-selection/continue",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||!request.body.empty())
                throw std::invalid_argument("Session selection does not accept parameters or a body");
            const auto selected=persistence.continuation_session().get();
            reply(response,{{"session_id",selected?Json(*selected):Json(nullptr)}});
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response) {
            if(!request.params.empty())throw std::invalid_argument("Session lookup does not accept query parameters");
            reply(response,encode(persistence.session(identifier(request.matches[1])).get()));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/usage)",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||!request.body.empty())
                throw std::invalid_argument("Session usage does not accept parameters or a body");
            const auto session=identifier(request.matches[1]);
            // The newest history page includes the complete session ledger.
            // Do not send any message contents to the usage caller.
            const auto page=persistence.history_page(session,std::nullopt,1).get();
            reply(response,Json{{"session_id",session},{"turns",page.turn_metrics_json.empty()?
                Json::array():Json::parse(page.turn_metrics_json)}});
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/messages)",guarded([this](const Request& request,Response& response) {
            if(request.params.size()>2||(request.target.find('?')!=std::string::npos&&request.params.empty())||request.params.count("limit")>1||request.params.count("before")>1)throw std::invalid_argument("Invalid message history query");
            for(const auto& [name,value]:request.params){(void)value;if(name!="limit"&&name!="before")throw std::invalid_argument("Unknown message history query");}
            std::size_t limit=100;
            if(request.has_param("limit")){const auto value=request.get_param_value("limit");std::uint64_t parsed_value=0;const auto parsed=std::from_chars(value.data(),value.data()+value.size(),parsed_value);if(value.empty()||parsed.ec!=std::errc{}||parsed.ptr!=value.data()+value.size()||parsed_value<1||parsed_value>1000)throw std::invalid_argument("Message history limit must be between 1 and 1000");limit=static_cast<std::size_t>(parsed_value);}
            std::optional<std::int64_t> before;
            if(request.has_param("before")){const auto value=request.get_param_value("before");if(!value.starts_with("msg_")||value.size()<5||value.find_first_not_of("0123456789",4)!=std::string::npos)throw std::invalid_argument("Message cursor must match ^msg_[0-9]+$");std::int64_t sequence=0;const auto parsed=std::from_chars(value.data()+4,value.data()+value.size(),sequence);if(parsed.ec!=std::errc{}||parsed.ptr!=value.data()+value.size()||sequence<1||sequence>9007199254740991LL)throw std::invalid_argument("Invalid message cursor");before=sequence;}
            const auto page=persistence.history_page(identifier(request.matches[1]),before,limit).get();Json messages=Json::array();for(const auto& item:page.messages)messages.push_back(encode(item));
            Json result={{"messages",std::move(messages)},{"has_more",page.next_before_sequence.has_value()},{"next_before",page.next_before_sequence?Json("msg_"+std::to_string(*page.next_before_sequence)):Json(nullptr)}};
            if(!page.turn_metrics_json.empty()) result["turn_metrics"]=Json::parse(page.turn_metrics_json);
            reply(response,result);
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/inbox/([A-Za-z0-9_-]+))",guard_errors([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||!request.body.empty())throw std::invalid_argument("Inbox lookup does not accept parameters or a body");
            auto receipt=encode(inbox_service->receipt(identifier(request.matches[1]),identifier(request.matches[2])));
            receipt.erase("content");
            reply(response,receipt);
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/inbox)",guard_errors([this](const Request& request,Response& response){
            const auto id=inbox_claim_filter(request),session=identifier(request.matches[1]);
            Json items=Json::array();
            if(id.empty())for(const auto& item:inbox_service->list(session))items.push_back(encode(item));
            else items.push_back(encode(persistence.claimed_input(session,id).get()));
            reply(response,{{"items",std::move(items)}});
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/inbox)",guard_errors([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session inbox does not accept query parameters");
            const auto supplied=request.get_header_value("Authorization");
            SessionInboxRequest input;
            if(application_token(supplied)){
                const auto grant=application_grants.lookup(supplied);
                if(!grant){reply(response,{{"detail","Application access expired"}},401);return;}
                input=connection_input::inbox_request(body(request,{"id","content"}));
                input.workspace=grant->workspace;
            }else{
                const auto value=body(request,{"id","content","files","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision"});
                input=connection_input::inbox_request(value,new_id());
            }
            reply(response,encode(inbox_service->enqueue(identifier(request.matches[1]),std::move(input))),202);
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/permissions)",guarded([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session permission requests do not accept query parameters");const auto session=identifier(request.matches[1]);reply(response,connection_values::permission_requests(session,AgentPermissionGrantStore(persistence).pending(session)));}));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/permission-grants)",guarded([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session permission grants do not accept query parameters");const auto session=identifier(request.matches[1]);const auto snapshot=AgentPermissionGrantStore(persistence).list(session);auto result=encode(snapshot);result["session_id"]=session;reply(response,std::move(result));}));
        server.Delete(R"(/v1/sessions/([A-Za-z0-9_-]+)/permission-grants/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response){if(!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Permission grant revocation exceeds limits");const auto value=body(request,{"expected_revision"});if(!value.contains("expected_revision")||!value["expected_revision"].is_number_integer()||value["expected_revision"]<0||value["expected_revision"]>=9007199254740991LL)throw std::invalid_argument("Invalid expected permission grant revision");const auto session=identifier(request.matches[1]),grant_id=identifier(request.matches[2]);auto result=encode(AgentPermissionGrantStore(persistence).revoke(session,grant_id,value["expected_revision"].get<std::int64_t>()));result["session_id"]=session;reply(response,std::move(result));}));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/permissions/([A-Za-z0-9_-]+)/reply)",guarded([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Session permission reply exceeds limits");const auto value=body(request,{"decision","grant_resource"});const auto decision=string_field(value,"decision",8);if(value.contains("grant_resource")&&!value["grant_resource"].is_boolean())throw std::invalid_argument("Invalid grant_resource flag");const bool grant_resource=value.value("grant_resource",false);if((decision!="allow"&&decision!="deny")||(grant_resource&&decision!="allow"))throw std::invalid_argument("Invalid session permission reply");const auto session=identifier(request.matches[1]),operation_id=identifier(request.matches[2]);const auto operation=persistence.operation(operation_id).get();if(persistence.run(operation.spec.run_id).get().session_id!=session||operation.state!=OperationState::awaiting_approval)throw NotFound("Pending session permission request not found");reply(response,encode(AgentPermissionGrantStore(persistence).reply(session,operation_id,decision=="allow"?OperationDecision::allow:OperationDecision::deny,grant_resource)));}));
        server.Delete(R"(/v1/sessions/([A-Za-z0-9_-]+)/inbox/([A-Za-z0-9_-]+))",guard_errors([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||!request.body.empty())throw std::invalid_argument("Session inbox cancellation does not accept parameters or a body");inbox_service->cancel(identifier(request.matches[1]),identifier(request.matches[2]));response.status=204;}));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/messages/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response) {
            if(!request.params.empty())throw std::invalid_argument("Message lookup does not accept query parameters");
            const std::string message_id=request.matches[2];
            if(!message_id.starts_with("msg_")||message_id.size()<5||message_id.find_first_not_of("0123456789",4)!=std::string::npos)
                throw std::invalid_argument("Message ID must match ^msg_[0-9]+$");
            std::int64_t sequence=0;const auto parsed=std::from_chars(message_id.data()+4,message_id.data()+message_id.size(),sequence);
            if(parsed.ec!=std::errc{}||parsed.ptr!=message_id.data()+message_id.size()||sequence<1||sequence>9007199254740991LL)
                throw std::invalid_argument("Invalid message sequence");
            reply(response,encode(persistence.message(identifier(request.matches[1]),sequence).get()));
        }));
        server.Get("/v1/process/profiles",guarded([this](const Request& request,Response& response) {
            if(!request.params.empty())throw std::invalid_argument("Process metadata does not accept query parameters");
            Json profiles=Json::array();for(const auto& item:process_profiles)profiles.push_back({{"id",item.id},{"revision",item.revision},{"max_timeout_ms",item.max_timeout_ms}});
            reply(response,{{"profiles",profiles},{"runtime_state","per_operation"}});
        }));
        server.Get("/v1/agent/instructions",guarded([this](const Request& request,Response& response) {
            if(!request.params.empty())throw std::invalid_argument("Instruction metadata does not accept query parameters");
            reply(response,{{"revision",instructions.revision},{"byte_count",instructions.byte_count},{"scope","server"},{"runtime_state","startup_snapshot"}});
        }));
        server.Delete(R"(/v1/sessions/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||!request.body.empty())throw std::invalid_argument("Session deletion accepts no query parameters or request body");
            const auto session=identifier(request.matches[1]);std::vector<std::string> affected{session};
            for(const auto& item:persistence.sessions().get())if(item.parent_id==session)affected.push_back(item.id);
            const auto active=[](RunState state){return state==RunState::queued||state==RunState::running||state==RunState::paused;};
            for(const auto& target:affected)for(const auto& run:persistence.runs(target).get())if(active(run.state)&&run.parent_id.empty()){
                if(!executor)throw Conflict("Session tree has active work but no execution owner can interrupt it");
                try{executor->cancel(run.id);}catch(const Conflict&){const auto current=persistence.run(run.id).get();if(active(current.state))throw;}catch(const NotFound&){const auto current=persistence.run(run.id).get();if(active(current.state))throw;}
            }
            const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(30);
            for(;;){bool running=false;for(const auto& target:affected)for(const auto& run:persistence.runs(target).get())running=running||active(run.state);
                if(!running)break;if(std::chrono::steady_clock::now()>=deadline)throw Conflict("Session interruption did not settle within 30 seconds; the session was retained");
                std::this_thread::sleep_for(std::chrono::milliseconds(20));
            }
            {
                std::lock_guard lock(browser_settings_mutex);
                std::lock_guard grants_lock(grant_dispatch);
                persistence.delete_session(session).get();
                for(const auto& target:affected)application_grants.forget_session(target);
                for(const auto& target:affected)release_browser_session(target);
            }
#if defined(_WIN32)
            if(terminals)for(const auto& target:affected)terminals->close_session(target);
#endif
            response.status=204;
        }));
        server.Post("/v1/sessions",guarded([this](const Request& request,Response& response) {
            const auto value=body(request,{"id","title"});
            const auto id=value.contains("id")?identifier(string_field(value,"id",128)):new_id();
            reply(response,encode(persistence.create_session(id,value.contains("title")?string_field(value,"title"):"New session").get()),201);
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/title)",guarded([this](const Request& request,Response& response) {
            if(!request.params.empty())throw std::invalid_argument("Session rename does not accept query parameters");
            const auto value=body(request,{"title","expected_title"});
            if(!value.contains("expected_title")||!value["expected_title"].is_string())throw std::invalid_argument("Expected title is required");
            reply(response,encode(persistence.rename_session(identifier(request.matches[1]),string_field(value,"title"),value["expected_title"].get<std::string>()).get()));
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/fork)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Session fork does not accept query parameters");
            const auto value=body(request,{"before"});std::optional<std::int64_t> before;
            if(value.contains("before")&&!value["before"].is_null()){
                if(!value["before"].is_string())throw std::invalid_argument("Fork boundary must be a message ID or null");const auto source=value["before"].get<std::string>();
                if(!source.starts_with("msg_")||source.size()<5||source.find_first_not_of("0123456789",4)!=std::string::npos)throw std::invalid_argument("Fork boundary must match ^msg_[0-9]+$");
                std::int64_t sequence=0;const auto parsed=std::from_chars(source.data()+4,source.data()+source.size(),sequence);if(parsed.ec!=std::errc{}||parsed.ptr!=source.data()+source.size()||sequence<1||sequence>9007199254740991LL)throw std::invalid_argument("Invalid fork message sequence");before=sequence;
            }
            reply(response,encode(persistence.fork_session(new_id(),identifier(request.matches[1]),before).get()));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/history)",guarded([this](const Request& request,Response& response) {
            reply(response,encode_all(persistence.history(identifier(request.matches[1])).get()));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/export)",guarded([this](const Request& request,Response& response) {
            if(!request.params.empty())throw std::invalid_argument("Session export does not accept query parameters");
            const auto snapshot=persistence.export_session(identifier(request.matches[1])).get();
            Json agent=nullptr;if(snapshot.agent){agent={{"id",snapshot.agent->id},{"name",snapshot.agent->name.empty()?snapshot.agent->id:snapshot.agent->name},{"description",snapshot.agent->description},{"revision",snapshot.agent->revision},{"model_id",snapshot.agent->model_id},{"instructions",snapshot.agent->instructions},{"mode",snapshot.agent->mode},{"hidden",snapshot.agent->hidden},{"default",snapshot.agent->is_default}};if(snapshot.agent->tools)agent["tools"]=*snapshot.agent->tools;if(!snapshot.agent->permissions.empty()){agent["permissions"]=Json::array();for(const auto& rule:snapshot.agent->permissions)agent["permissions"].push_back(Json{{"action",rule.action},{"resource",rule.resource},{"effect",rule.effect}});}}
            Json archive={{"format","xmind.session"},{"version",2},{"session",{{"title",snapshot.session.title},{"agent",std::move(agent)}}},{"messages",Json::array()}};
            for(const auto& message:snapshot.messages)archive["messages"].push_back({{"role",message.role},{"data",Json::parse(message.json)}});
            if(archive.dump().size()>4*1024*1024)throw std::invalid_argument("Session archive exceeds the 4 MiB export limit");
            reply(response,archive);
        }));
        server.Post("/v1/sessions/import",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4*1024*1024)throw std::invalid_argument("Session archive exceeds the 4 MiB import limit");
            const auto value=body(request,{"archive"});if(!value.contains("archive")||!value["archive"].is_object())throw std::invalid_argument("Expected a session archive");const auto& archive=value["archive"];
            if(archive.size()!=4||archive.value("format",std::string{})!="xmind.session"||!archive.contains("version")||!archive["version"].is_number_integer()||(archive["version"]!=1&&archive["version"]!=2)||!archive.contains("session")||!archive["session"].is_object()||archive["session"].size()!=(archive["version"]==1?1u:2u)||!archive.contains("messages")||!archive["messages"].is_array()||archive["messages"].size()>1000)throw std::invalid_argument("Unsupported or malformed xMind session archive");
            const auto title=string_field(archive["session"],"title",512);std::optional<AgentDefinition> agent;
            if(archive["version"]==2&&!archive["session"]["agent"].is_null()){
                const auto& saved=archive["session"]["agent"];if(!saved.is_object())throw std::invalid_argument("Malformed archived agent selection");for(auto it=saved.begin();it!=saved.end();++it)if(it.key()!="id"&&it.key()!="revision"&&it.key()!="model_id"&&it.key()!="instructions"&&it.key()!="tools"&&it.key()!="permissions"&&it.key()!="name"&&it.key()!="description"&&it.key()!="mode"&&it.key()!="hidden"&&it.key()!="default")throw std::invalid_argument("Malformed archived agent field");if(saved.size()<4||saved.size()>11||!saved.contains("id")||!saved["id"].is_string()||!saved.contains("revision")||!saved["revision"].is_number_integer()||!saved.contains("model_id")||!saved["model_id"].is_string()||!saved.contains("instructions")||!saved["instructions"].is_string()||(saved.contains("name")!=saved.contains("description"))||(saved.contains("tools")&&!saved["tools"].is_array())||(saved.contains("permissions")&&!saved["permissions"].is_array())||(saved.contains("hidden")&&!saved["hidden"].is_boolean())||(saved.contains("default")&&!saved["default"].is_boolean()))throw std::invalid_argument("Malformed archived agent selection");
                AgentDefinition value{saved["id"].get<std::string>(),saved["revision"].get<std::int64_t>(),saved["model_id"].get<std::string>(),saved["instructions"].get<std::string>()};value.name=saved.contains("name")?saved["name"].get<std::string>():value.id;value.description=saved.contains("description")?saved["description"].get<std::string>():std::string{};value.mode=saved.contains("mode")?saved["mode"].get<std::string>():"all";value.hidden=saved.contains("hidden")&&saved["hidden"].get<bool>();value.is_default=saved.contains("default")&&saved["default"].get<bool>();if(value.mode!="all"&&value.mode!="primary"&&value.mode!="subagent")throw std::invalid_argument("Malformed archived agent mode");if(saved.contains("tools")){value.tools.emplace();for(const auto& tool:saved["tools"])if(!tool.is_string())throw std::invalid_argument("Malformed archived agent tool");else value.tools->push_back(tool.get<std::string>());}if(saved.contains("permissions")){for(const auto& rule:saved["permissions"]){if(!rule.is_object()||rule.size()!=3||!rule.contains("action")||!rule["action"].is_string()||!rule.contains("resource")||!rule["resource"].is_string()||!rule.contains("effect")||!rule["effect"].is_string())throw std::invalid_argument("Malformed archived permission rule");value.permissions.push_back({rule["action"].get<std::string>(),rule["resource"].get<std::string>(),rule["effect"].get<std::string>()});}validate_agent_permission_rules(value.permissions);}agent=std::move(value);
            }
            std::vector<Message> messages;messages.reserve(archive["messages"].size());
            for(const auto& item:archive["messages"]){
                if(!item.is_object()||item.size()!=2||!item.contains("role")||!item["role"].is_string()||!item.contains("data")||!item["data"].is_object())throw std::invalid_argument("Malformed session archive message");
                messages.push_back({0,item["role"].get<std::string>(),item["data"].dump()});
            }
            reply(response,encode(persistence.import_session(new_id(),title,std::move(messages),std::move(agent)).get()),201);
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/context)",guarded([this](const Request& request,Response& response){
            const auto model=strict_context_model_query(request);
            if(!executor)throw RunUnavailable("Configure a provider before inspecting context");
            reply(response,context_record(executor->context_status(identifier(request.matches[1]),model)));
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/context/requests/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response){
            const auto model=strict_context_model_query(request);
            if(!executor)throw RunUnavailable("Configure a provider before inspecting context");
            const auto recorded=executor->context_request(identifier(request.matches[1]),identifier(request.matches[2]),model);
            reply(response,{{"id",recorded.id},{"state",recorded.state}});
        }));
#if defined(_WIN32)
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/context/compact)",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>16384)throw std::invalid_argument("Context request exceeds limits");
            if(!executor||!executor->supports_context())throw RunUnavailable("This provider has no registered context controls");
            const auto value=body(request,{"id","model_id","expected_head_revision","provider_profile_id","expected_provider_revision"});
            const auto admitted=request_local_connection_context(*executor,identifier(request.matches[1]),connection_input::context_request(value,new_id()));reply(response,{{"id",admitted.id},{"state",admitted.state}},202);
        }));
#endif
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/messages)",guarded([this](const Request& request,Response& response) {
            const auto value=body(request,{"role","data"});const auto role=string_field(value,"role",16);
            if(role!="user") throw std::invalid_argument("Client messages must have user role");
            if(!value.contains("data") || !value["data"].is_object()) throw std::invalid_argument("Message data must be an object");
            const auto& data=value["data"];
            if(data.size()!=1 || !data.contains("content")) throw std::invalid_argument("User messages currently require only a text content field");
            const auto content=string_field(data,"content",1024*1024);
            persistence.append_user_message(identifier(request.matches[1]),Json{{"content",content}}.dump()).get();reply(response,{{"saved",true}},201);
        }));
        server.Get(R"(/v1/sessions/([A-Za-z0-9_-]+)/runs)",guarded([this](const Request& request,Response& response) {
            reply(response,encode_all(persistence.runs(identifier(request.matches[1])).get()));
        }));
        server.Post(R"(/v1/sessions/([A-Za-z0-9_-]+)/interrupt)",guarded([this](const Request& request,Response& response) {
            body(request,{});
            if(request.params.size()>1||(!request.params.empty()&&(request.params.count("resume")!=1||request.get_param_value("resume")!="false")))
                throw std::invalid_argument("Session interruption supports only resume=false; durable session resume is unavailable");
            const auto session=identifier(request.matches[1]);
            persistence.session(session).get();
            const auto runs=persistence.runs(session).get();
            bool interrupted=false;
            if(!executor){reply(response,{{"interrupted",false}});return;}
            for(const auto& run:runs){
                if(run.state!=RunState::queued&&run.state!=RunState::running&&run.state!=RunState::paused)continue;
                try{executor->cancel(run.id);interrupted=true;}
                catch(const Conflict&){
                    const auto current=persistence.run(run.id).get();
                    if(current.state==RunState::queued||current.state==RunState::running||current.state==RunState::paused)throw;
                }
                catch(const NotFound&){
                    const auto current=persistence.run(run.id).get();
                    if(current.state==RunState::queued||current.state==RunState::running||current.state==RunState::paused)throw;
                }
            }
            reply(response,{{"interrupted",interrupted}});
        }));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response) {reply(response,encode(persistence.run(identifier(request.matches[1])).get()));}));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/plan)",guarded([this](const Request& request,Response& response){
            if(!request.params.empty())throw std::invalid_argument("Plan detail does not accept query parameters");
            const auto root=identifier(request.matches[1]);const auto run=persistence.run(root).get();
            if(!run.parent_id.empty()||run.graph_root)throw NotFound("Select an ordinary owning root");
            Json result={{"run",encode(run)},{"enabled",executor&&executor->supports_dynamic_planning()},{"plan",nullptr},{"questions",Json::array()},{"revisions",Json::array()},{"calls",Json::array()},{"nested_plans",Json::array()},{"policy",nullptr},{"budget",nullptr}};
            std::optional<RootBudgetRecord> budget;std::optional<DynamicPlanCapabilities> captured;
            try{captured=persistence.dynamic_capabilities(root).get();}catch(const NotFound&){}
            if(captured){result["policy"]=public_plan_policy(*captured);budget=persistence.root_budget(root).get();result["budget"]=public_plan_budget(*budget);}
            const auto plans=persistence.dynamic_plans_for_root(root).get();std::optional<DynamicPlanRecord> plan;for(const auto& candidate:plans)if(candidate.owner_run_id==root){if(plan)throw DatabaseError("Ordinary root has multiple plan owners");plan=candidate;}
            const auto all_plan_calls=plan?persistence.dynamic_plan_calls(root).get():std::vector<DynamicPlanCallRecord>{};
            if(plan){
                result["plan"]=public_plan(*plan);
                for(const auto& h:persistence.dynamic_human_requests(plan->id).get()){
                    result["questions"].push_back(public_plan_question(h));
                }
                for(const auto& revision:persistence.dynamic_plan_revisions(plan->id).get())result["revisions"].push_back({{"plan_id",revision.plan_id},{"revision",revision.revision},{"accepted_event_seq",revision.accepted_event_seq},{"call_id",revision.call_id},{"spec",Json::parse(revision.canonical_spec_json)}});
                for(const auto& call:all_plan_calls){
                    if(call.plan_id==plan->id)result["calls"].push_back(public_plan_call(call));
                }
            }
            for(const auto& nested:plans)if(nested.owner_run_id!=root){
                if(nested.depth<1||nested.depth>8||nested.parent_plan_id.empty()||nested.parent_node_label.empty())throw DatabaseError("Nested plan has an unsupported or incomplete owner link");
                Json owner={{"owner_run_id",nested.owner_run_id},{"parent_plan_id",nested.parent_plan_id},{"parent_node_label",nested.parent_node_label},{"depth",nested.depth},{"run",encode(persistence.run(nested.owner_run_id).get())},{"plan",public_plan(nested)},{"questions",Json::array()},{"revisions",Json::array()},{"calls",Json::array()}};
                for(const auto& h:persistence.dynamic_human_requests(nested.id).get())owner["questions"].push_back(public_plan_question(h));
                for(const auto& revision:persistence.dynamic_plan_revisions(nested.id).get())owner["revisions"].push_back({{"plan_id",revision.plan_id},{"revision",revision.revision},{"accepted_event_seq",revision.accepted_event_seq},{"call_id",revision.call_id},{"spec",Json::parse(revision.canonical_spec_json)}});
                for(const auto& call:all_plan_calls)if(call.plan_id==nested.id)owner["calls"].push_back(public_plan_call(call));
                result["nested_plans"].push_back(std::move(owner));
            }
            // Separate typed reads are never presented as one revision when an
            // owner concurrently changes topology, questions, budget or state.
            const auto fresh_plans=persistence.dynamic_plans_for_root(root).get();
            if(plans.size()!=fresh_plans.size()||persistence.run(root).get().state!=run.state||(budget&&persistence.root_budget(root).get().revision!=budget->revision)||(captured&&persistence.dynamic_capabilities(root).get().catalogue_finalized!=captured->catalogue_finalized))throw Conflict("Plan changed during inspection; refresh recorded state");
            if(!plans.empty()&&!plan)throw DatabaseError("Nested plan tree has no depth-zero root owner");
            for(std::size_t i=0;i<plans.size();++i)if(plans[i].id!=fresh_plans[i].id||plans[i].owner_run_id!=fresh_plans[i].owner_run_id||plans[i].parent_plan_id!=fresh_plans[i].parent_plan_id||plans[i].parent_node_label!=fresh_plans[i].parent_node_label||plans[i].depth!=fresh_plans[i].depth||plans[i].revision!=fresh_plans[i].revision||plans[i].state_sequence!=fresh_plans[i].state_sequence||plans[i].state!=fresh_plans[i].state)throw Conflict("Plan changed during inspection; refresh recorded state");
            const auto fresh_calls=plan?persistence.dynamic_plan_calls(root).get():std::vector<DynamicPlanCallRecord>{};if(all_plan_calls.size()!=fresh_calls.size())throw Conflict("Plan calls changed during inspection; refresh recorded state");
            for(std::size_t i=0;i<all_plan_calls.size();++i)if(all_plan_calls[i].id!=fresh_calls[i].id||all_plan_calls[i].plan_id!=fresh_calls[i].plan_id||all_plan_calls[i].owner_run_id!=fresh_calls[i].owner_run_id||all_plan_calls[i].provider_tool_call_id!=fresh_calls[i].provider_tool_call_id||all_plan_calls[i].origin_attempt_id!=fresh_calls[i].origin_attempt_id||all_plan_calls[i].state!=fresh_calls[i].state||all_plan_calls[i].accepted_revision!=fresh_calls[i].accepted_revision||all_plan_calls[i].accepted_event_seq!=fresh_calls[i].accepted_event_seq||all_plan_calls[i].result_event_seq!=fresh_calls[i].result_event_seq||all_plan_calls[i].conversation_commit_seq!=fresh_calls[i].conversation_commit_seq||all_plan_calls[i].continuation_attempt_id!=fresh_calls[i].continuation_attempt_id)throw Conflict("Plan calls changed during inspection; refresh recorded state");
            reply(response,result);
        }));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/events)",guarded([this](const Request& request,Response& response) {reply(response,encode_all(persistence.events(identifier(request.matches[1]),cursor(request)).get()));}));
        // A review is specific to the current backend authority. Only the
        // authenticated local owner can retrieve the private proposal.
        auto application_review=[this](const Request& request){
            if(!executor)throw RunUnavailable("Workspace unavailable");
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("Unexpected review parameters");
            const auto run=identifier(request.matches[1]),op=identifier(request.matches[2]);
            const auto pending=persistence.operation(op).get();
            if(pending.spec.run_id!=run)throw NotFound("Operation belongs to another run");
            const auto owner=persistence.run(run).get();
            if(pending.state!=OperationState::awaiting_approval||
               (owner.state!=RunState::running&&owner.state!=RunState::paused)||
               pending.expires_unix_ms<=std::chrono::duration_cast<std::chrono::milliseconds>(
                  std::chrono::system_clock::now().time_since_epoch()).count())
                throw Conflict("Operation no longer pending");
            const auto actual=executor->execution_workspace();
            const auto membership=executor->workspace_membership_snapshot();
            if(!actual.configured||actual.authority_id.empty()||actual.workspace_id!=pending.spec.workspace||
               membership.workspace_id!=actual.workspace_id||membership.revision<1)
                throw Conflict("Workspace mismatch");
            const auto args=Json::parse(pending.spec.arguments_json);
            if(args.is_object()&&args.contains("workspace_revision")&&args.at("workspace_revision")!=membership.revision)
                throw Conflict("Workspace changed");
            Json review={{"schema_version",1},{"run_id",run},{"operation_id",op},{"session_id",owner.session_id},
                {"workspace_id",actual.workspace_id},{"workspace_revision",membership.revision},
                {"tool",pending.spec.tool},{"arguments_json",pending.spec.arguments_json},
                {"resources",pending.spec.resources},{"expires_unix_ms",pending.expires_unix_ms}};
            review["review_id"]=context_digest(Json::array({"xmind.review.v1",actual.authority_id,review}).dump());
            return review;
        };
        server.Get(R"(/v1/application-runs/([A-Za-z0-9_-]+)/operations/([A-Za-z0-9_-]+))",
            guarded([application_review](const Request& request,Response& response){
                reply(response,application_review(request));
            }));
        server.Post(R"(/v1/application-runs/([A-Za-z0-9_-]+)/operations/([A-Za-z0-9_-]+)/decision)",
            guarded([this,application_review](const Request& request,Response& response){
                const auto value=body(request,{"decision","review_id"});
                const auto decision=string_field(value,"decision",8);
                if(decision!="allow"&&decision!="deny")throw std::invalid_argument("Invalid decision");
                const auto review=application_review(request);
                if(review.at("review_id")!=string_field(value,"review_id",64))throw Conflict("Review changed");
                // The journal checks pending state, owner liveness and expiry
                // transactionally before recording a one-time decision.
                const auto result=persistence.decide_operation(identifier(request.matches[2]),
                    decision=="allow"?OperationDecision::allow:OperationDecision::deny,"local-owner").get();
                if(result.state==OperationState::expired)throw Conflict("Approval expired");
                reply(response,{{"schema_version",1},{"run_id",result.spec.run_id},{"operation_id",result.id},
                    {"review_id",review.at("review_id")},{"decision",decision},{"state",to_string(result.state)}});
            }));
        server.Get(R"(/v1/application-runs/receipts/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response){
            if(!equal_token(request.get_header_value("Authorization"),authorization)||request.has_header("X-XMind-View-Origin")){
                reply(response,{{"detail","Local owner required"}},403);return;
            }
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("Receipt lookup does not accept query parameters");
            if(!executor)throw RunUnavailable("Execution workspace unavailable");
            const auto request_id=identifier(request.matches[1]);
            const auto id=application_receipt::run_id(request_id);
            // Wait for an overlapping admission to finish. A binding alone can
            // also mean capacity was exhausted before a run was ever created.
            std::lock_guard lock(application_admission_mutex);
            const auto stored=Json::parse(persistence.information("application-run-v1",id).get());
            const auto run=persistence.run(id).get();
            const auto workspace=executor->execution_workspace();
            const auto membership=executor->workspace_membership_snapshot();
            if(!workspace.configured||workspace.workspace_id!=membership.workspace_id||membership.revision<1||
               stored.at("workspace_id")!=workspace.workspace_id||stored.at("request_id")!=request_id||
               (stored.contains("workspace_revision")&&stored.at("workspace_revision")!=membership.revision)||
               stored.at("session_id")!=run.session_id||!run.parent_id.empty()||run.graph_root)
                throw Conflict("Application receipt binding changed");
            (void)persistence.session(run.session_id).get();
            response.set_header("Cache-Control","no-store");
            reply(response,{{"schema_version",1},{"request_id",request_id},{"run_id",id},{"session_id",run.session_id},
                {"workspace_id",workspace.workspace_id},{"workspace_revision",membership.revision},{"digest",stored.at("digest")}});
        }));
        server.Post("/v1/application-runs",guarded([this](const Request& request,Response& response){
            if(request.target.find('?')!=std::string::npos||!request.params.empty())
                throw std::invalid_argument("Application submission does not accept query parameters");
            const auto value=body(request,{"protocol","request_id","session_id","prompt","expected_workspace_id",
                                           "expected_workspace_authority_id","expected_workspace_revision"});
            if(!value.contains("protocol")||!value["protocol"].is_number_integer()||value["protocol"]!=1)
                throw std::invalid_argument("Unsupported application protocol");
            const auto request_id=identifier(string_field(value,"request_id",128));
            const auto prompt=string_field(value,"prompt",1024*1024);
            if(prompt.find_first_not_of(" \t\r\n")==std::string::npos)throw std::invalid_argument("Empty prompt");
            const auto supplied=value.contains("session_id")?identifier(string_field(value,"session_id",128)):std::string{};
            const auto target=workspace_admission(value);
            if(!target||target->revision<1)throw std::invalid_argument("Application submission requires a workspace revision");
            if(!executor)throw RunUnavailable("Agent execution unavailable");
            std::lock_guard lock(application_admission_mutex);
            validate_workspace_admission(*target,executor->execution_workspace());
            const auto membership=executor->workspace_membership_snapshot();
            if(membership.workspace_id!=target->workspace_id||membership.revision!=target->revision)
                throw Conflict("Application workspace membership changed");

            // A local backend has one authenticated owner. Keep only a digest
            // and the generated session identity outside ordinary run history.
            const auto id=application_receipt::run_id(request_id);
            const auto digest=application_receipt::binding(target->workspace_id,target->revision,supplied,prompt);
            auto session=supplied;
            Json receipt;
            try{receipt=Json::parse(persistence.information("application-run-v1",id).get());}
            catch(const NotFound&){}
            if(!receipt.is_null()){
                if(receipt.at("digest")!=digest||receipt.at("request_id")!=request_id)
                    throw Conflict("Application request ID has different input");
                session=identifier(receipt.at("session_id").get<std::string>());
            }
            std::optional<Run> run;
            try{run=persistence.run(id).get();}catch(const NotFound&){}
            if(run){
                if(receipt.is_null()||run->session_id!=session||!run->parent_id.empty()||run->graph_root)
                    throw Conflict("Application request identity is already in use");
                (void)persistence.session(session).get();
            }else{
                if(!executor->healthy())throw RunUnavailable("Agent execution unavailable");
                std::optional<ProviderProfileAdmission> profile;
                std::string model;
                if(executor->supports_profile_admission()){
                    if(!provider_profiles)throw RunUnavailable("Provider profiles unavailable");
                    const auto current=provider_profiles->configuration();
                    if(current.active.empty()){
                        reply(response,{{"code","provider_not_configured"},{"detail","Select a provider in Settings before submitting a run."}},409);
                        return;
                    }
                    profile=ProviderProfileAdmission{current.active,current.revision};
                }else if(provider_setup){
                    const auto current=provider_setup->configuration();
                    if(!current.configured){
                        reply(response,{{"code","provider_not_configured"},{"detail","Select a provider in Settings before submitting a run."}},409);
                        return;
                    }
                    model=current.model;
                }
                if(!executor->available())throw RunUnavailable("Agent execution unavailable");
                if(!supplied.empty())(void)persistence.session(session).get();
                if(receipt.is_null()){
                    if(session.empty())session=new_id();
                    receipt={{"request_id",request_id},{"session_id",session},{"digest",digest},
                             {"workspace_id",target->workspace_id},{"workspace_revision",target->revision}};
                    persistence.compare_information("application-run-v1",id,receipt.dump(),{}).get();
                }
                // Keep the request binding for an exact retry, but do not
                // create an empty conversation while all workers are busy.
                const auto busy=[&]{
                    reply(response,{{"schema_version",1},{"request_id",request_id},
                        {"workspace_id",target->workspace_id},{"workspace_revision",target->revision},
                        {"admitted",false},{"reason","capacity_full"}},503);
                };
                if(executor->admission_full())return busy();
                if(supplied.empty()){
                    try{(void)persistence.session(session).get();}
                    catch(const NotFound&){(void)persistence.create_session(session,"CLI session").get();}
                }
                try{run=executor->submit_workspace(id,session,prompt,model,*target,profile);}
                catch(const RunBusy&){
                    // Another client can take the slot after the preflight.
                    // Never promise non-admission if a run may exist.
                    try{(void)persistence.run(id).get();}
                    catch(const NotFound&){return busy();}
                    throw;
                }
                if(run->id!=id||run->session_id!=session||!run->parent_id.empty()||run->graph_root)
                    throw Conflict("Application run identity changed during admission");
            }
            reply(response,{{"schema_version",1},{"request_id",request_id},{"run_id",id},{"session_id",session},
                {"workspace_id",target->workspace_id},{"workspace_revision",target->revision}},202);
        }));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/event-page)",guarded([this](const Request& request,Response& response){
            const auto id=identifier(request.matches[1]);
            const auto after=cursor(request);
            if(request.params.size()!=1||!request.has_param("after")||after>watch_protocol::max_cursor)
                throw std::invalid_argument("Expected one event cursor");
            // Read state first. A transition racing this read can add events to
            // this page but a terminal state always has its committed receipt.
            const auto run=persistence.run(id).get();
            auto request_id=id;
            if(id.starts_with("app_")){
                try{
                    const auto receipt=Json::parse(persistence.information("application-run-v1",id).get());
                    if(!executor||receipt.at("workspace_id")!=executor->execution_workspace().workspace_id||
                       receipt.at("session_id")!=run.session_id)throw Conflict("Application watch scope changed");
                    request_id=identifier(receipt.at("request_id").get<std::string>());
                }catch(const NotFound&){/* An ordinary client may also use an app_ prefix. */}
            }
            const bool diagnostics=request.get_header_value_count("X-XMind-Watch-Diagnostics")==1&&
                request.get_header_value("X-XMind-Watch-Diagnostics")=="1";
            const bool legacy_receipts=diagnostics && request.get_header_value_count("X-XMind-Watch-Legacy-Receipts")==1&&
                request.get_header_value("X-XMind-Watch-Legacy-Receipts")=="1";
            const bool rejected_times=request.get_header_value_count("X-XMind-Watch-Rejected-Times")==1&&
                request.get_header_value("X-XMind-Watch-Rejected-Times")=="1";
            const bool action_failures=diagnostics && request.get_header_value_count("X-XMind-Watch-Action-Failures")==1&&
                request.get_header_value("X-XMind-Watch-Action-Failures")=="1";
            const bool response_times=request.get_header_value_count("X-XMind-Watch-Response-Times")==1&&
                request.get_header_value("X-XMind-Watch-Response-Times")=="1";
            const bool plans=request.get_header_value_count("X-XMind-Watch-Work-Plans")==1&&
                request.get_header_value("X-XMind-Watch-Work-Plans")=="1";
            const bool traffic=request.get_header_value_count("X-XMind-Watch-Provider-Traffic")==1&&
                request.get_header_value("X-XMind-Watch-Provider-Traffic")=="1";
            const bool edit_skips=request.get_header_value_count("X-XMind-Watch-Edit-Skips")==1&&
                request.get_header_value("X-XMind-Watch-Edit-Skips")=="1";
            const bool tool_receipts=request.get_header_value_count("X-XMind-Watch-Tool-Receipts")==1&&
                request.get_header_value("X-XMind-Watch-Tool-Receipts")=="1";
            const bool search_coverage=tool_receipts && request.get_header_value_count("X-XMind-Watch-Search-Coverage")==1 &&
                request.get_header_value("X-XMind-Watch-Search-Coverage")=="1";
            const auto rows=persistence.event_batch(id,after?after-1:0,watch_protocol::page_size+(after?1:0),legacy_receipts && response_times,diagnostics).get();
            if(after&&(rows.empty()||rows.front().sequence!=after)){
                reply(response,{{"code","cursor_unavailable"}},409);return;
            }
            auto events=Json::array();
            for(const auto& row:rows){
                if(row.sequence==after)continue;
                auto event=watch_protocol::project(row.kind,Json::parse(row.json),diagnostics,tool_receipts,edit_skips,traffic,plans,response_times,rejected_times,legacy_receipts,action_failures,search_coverage);
                event["seq"]=row.sequence;
                event["run_id"]=row.run_id;
                events.push_back(std::move(event));
            }
            reply(response,{{"schema_version",1},{"run_id",run.id},{"session_id",run.session_id},
                {"request_id",request_id},{"state",to_string(run.state)},{"after",after},{"after_terminal",after&&watch_protocol::terminal(to_string(run.state))&&rows.front().kind=="run."+to_string(run.state)},
                {"events",std::move(events)}});
        }));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/mcp-inputs)",guarded([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("MCP input listing does not accept query parameters");Json items=Json::array();for(const auto& pending:persistence.mcp_input_requests(identifier(request.matches[1])).get())items.push_back(encode(pending));reply(response,{{"requests",std::move(items)}});}));
        server.Post(R"(/v1/runs/([A-Za-z0-9_-]+)/mcp-inputs/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response){if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>32768)throw std::invalid_argument("MCP input response exceeds limits");const auto input=body(request,{"response_json"});const auto raw=string_field(input,"response_json",16384);const auto run=identifier(request.matches[1]),id=identifier(request.matches[2]);const auto pending=persistence.mcp_input_request(id).get();if(pending.run_id!=run)throw NotFound("MCP input request does not belong to this run");validate_mcp_input_response(pending,raw);const auto answered=persistence.answer_mcp_input_request(run,id,raw,"local-owner").get();reply(response,encode(answered));}));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/events/stream)",guarded([this](const Request& request,Response& response){event_stream(request,response,false,false);}));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/tree-events/stream)",guarded([this](const Request& request,Response& response){event_stream(request,response,false,true);}));
        server.Get(R"(/v1/graph-runs/([A-Za-z0-9_-]+)/events/stream)",guarded([this](const Request& request,Response& response){event_stream(request,response,true,true);}));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/children)",guarded([this](const Request& request,Response& response){
            if(!request.params.empty())throw std::invalid_argument("Owned children do not accept query parameters");
            reply(response,encode_all(persistence.owned_children(identifier(request.matches[1])).get()));
        }));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/children/([A-Za-z0-9_-]+)/history)",guarded([this](const Request& request,Response& response){
            if(!request.params.empty())throw std::invalid_argument("Owned child history does not accept query parameters");
            reply(response,encode_all(persistence.owned_child_history(identifier(request.matches[1]),identifier(request.matches[2])).get()));
        }));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/tree-events)",guarded([this](const Request& request,Response& response){
            if(request.params.size()>1||(!request.params.empty()&&!request.has_param("after")))throw std::invalid_argument("Invalid tree event cursor parameters");
            reply(response,encode_all(persistence.tree_events(identifier(request.matches[1]),cursor(request),256).get()));
        }));
        server.Get(R"(/v1/runs/([A-Za-z0-9_-]+)/operations)",guarded([this](const Request& request,Response& response) {
            auto rows=encode_all(persistence.operations(identifier(request.matches[1])).get());
            include_saved_counts(rows,persistence);
            reply(response,rows);
        }));
        server.Get(R"(/v1/operations/([A-Za-z0-9_-]+)/output)",guarded([this](const Request& request,Response& response) {
            for(const auto& [name,value]:request.params){(void)value;if(name!="channel"&&name!="after"&&name!="limit")throw std::invalid_argument("Unknown process output query");}
            auto parameter=[&](const char* name,std::uint64_t fallback,std::uint64_t maximum){
                if(!request.has_param(name))return fallback;if(request.get_param_value_count(name)!=1)throw std::invalid_argument("Duplicate process output query");
                const auto value=request.get_param_value(name);std::uint64_t parsed_value=0;const auto parsed=std::from_chars(value.data(),value.data()+value.size(),parsed_value);
                if(value.empty()||parsed.ec!=std::errc{}||parsed.ptr!=value.data()+value.size()||parsed_value>maximum)throw std::invalid_argument("Invalid process output query");return parsed_value;
            };
            const auto channel=request.has_param("channel")?request.get_param_value("channel"):std::string("stdout");
            if(request.has_param("channel")&&request.get_param_value_count("channel")!=1)throw std::invalid_argument("Duplicate process output channel");
            const auto offset=parameter("after",0,static_cast<std::uint64_t>(std::numeric_limits<std::int64_t>::max()));
            const auto limit=parameter("limit",65536,262144);if(limit==0)throw std::invalid_argument("Invalid process output page size");
            const auto page=persistence.read_process_output(identifier(request.matches[1]),channel,offset,static_cast<std::size_t>(limit)).get();
            static constexpr char digits[]="0123456789abcdef";std::string encoded;encoded.reserve(page.bytes.size()*2);
            for(unsigned char byte:page.bytes){encoded.push_back(digits[byte>>4]);encoded.push_back(digits[byte&15]);}
            reply(response,{{"operation_id",page.artifact.operation_id},{"run_id",page.artifact.run_id},{"state",page.artifact.state},{"channel",page.channel},{"encoding","hex"},{"data",std::move(encoded)},{"offset",page.offset},{"total_bytes",page.total_bytes},{"next_offset",page.offset+page.bytes.size()},{"complete",page.artifact.state=="complete"}});
        }));
        server.Get(R"(/v1/operations/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response) {
            reply(response,encode(persistence.operation(identifier(request.matches[1])).get()));
        }));
#if defined(_WIN32)
        server.Post(R"(/v1/operations/([A-Za-z0-9_-]+)/a2a/inspect)",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("A2A task inspection request exceeds limits");
            const auto inspect_request=body(request,{"include_artifacts"});
            if(inspect_request.contains("include_artifacts")&&!inspect_request["include_artifacts"].is_boolean())throw std::invalid_argument("A2A artifact option must be boolean");
            const bool include_artifacts=inspect_request.value("include_artifacts",false);
            const auto operation=persistence.operation(identifier(request.matches[1])).get();
            if(operation.spec.tool!="a2a_delegate")throw NotFound("A2A delegation operation not found");
            Json binding,result;
            try{binding=Json::parse(operation.spec.arguments_json);result=Json::parse(operation.result_json);}catch(const Json::exception&){throw DatabaseError("Stored A2A task receipt is invalid");}
            if(!binding.is_object()||!binding.contains("agent_id")||!binding["agent_id"].is_string()||!binding.contains("agent_revision")||!binding["agent_revision"].is_number_integer()||!binding.contains("card_url")||!binding["card_url"].is_string()||!binding.contains("protocol_version")||!binding["protocol_version"].is_string()||!binding.contains("endpoint")||!binding["endpoint"].is_string()||
               !result.is_object())throw Conflict("A2A operation has no inspectable task binding");
            const bool acknowledged=operation.state==OperationState::succeeded&&result.value("acknowledged_by_peer",false);
            const bool interrupted_with_task_id=operation.state==OperationState::uncertain&&result.value("reason",std::string{})=="a2a_dispatch_outcome_unknown";
            if(!result.contains("task_id")||!result["task_id"].is_string()||(!acknowledged&&!interrupted_with_task_id))throw Conflict("Only an acknowledged A2A task or an uncertain send with an observed task ID can be inspected; sends are never replayed");
            const auto agent_id=string_field(binding,"agent_id",64),card_url=string_field(binding,"card_url",8192),version=string_field(binding,"protocol_version",16),endpoint=string_field(binding,"endpoint",8192),task_id=string_field(result,"task_id",256);
            const auto expected_revision=binding["agent_revision"].get<std::int64_t>();
            if(expected_revision<1||expected_revision>9007199254740991LL||task_id.find_first_of("\r\n")!=std::string::npos)throw Conflict("Stored A2A task binding is invalid");
            auto resolved=remote_agents.resolve(agent_id);
            if(resolved.descriptor.revision!=expected_revision||resolved.descriptor.card_url!=card_url)throw Conflict("A2A registration changed; refusing to inspect through a different peer identity");
            A2aJsonRpcClient peer(card_url,std::move(resolved.bearer));
            const auto discovered=peer.discover(std::chrono::seconds(5));
            if(discovered.protocol_version!=version||discovered.endpoint!=endpoint)throw Conflict("A2A peer interface changed since task admission");
            const auto remote=Json::parse(peer.get_task(Json{{"id",task_id},{"includeArtifacts",include_artifacts}}.dump(),std::chrono::seconds(10)));
            if(!remote.is_object()||remote.size()>128)throw TransportError("A2A peer returned an invalid task snapshot");
            const auto encoded=remote.dump();if(encoded.size()>384*1024)throw TransportError("A2A task snapshot exceeds the local inspection limit");
            Json record={{"version",1},{"operation_id",operation.id},{"agent_id",agent_id},{"agent_revision",expected_revision},{"task_id",task_id},{"task_json",remote},{"inspected_unix_ms",std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()}};
            if(record.dump().size()>512*1024)throw TransportError("Persisted A2A task snapshot exceeds the local inspection limit");
            bool saved=false;
            for(int attempt=0;attempt<8&&!saved;++attempt){std::optional<std::string> previous;try{previous=persistence.information("native-a2a-task-observations",operation.id).get();}catch(const NotFound&){}try{persistence.compare_information("native-a2a-task-observations",operation.id,record.dump(),std::move(previous)).get();saved=true;}catch(const Conflict&){if(attempt==7)throw;}}
            std::string cancel_state="not_attempted";std::optional<std::string> control_text;try{control_text=persistence.information("native-a2a-task-controls",operation.id).get();}catch(const NotFound&){}if(control_text){Json control;try{control=Json::parse(*control_text);}catch(const Json::exception&){throw DatabaseError("Stored A2A cancellation receipt is invalid");}if(!control.is_object()||control.value("version",0)!=1||control.value("operation_id",std::string{})!=operation.id||control.value("agent_id",std::string{})!=agent_id||control.value("agent_revision",std::int64_t{})!=expected_revision||control.value("task_id",std::string{})!=task_id||!control.contains("state")||!control["state"].is_string()||(control["state"]!="outcome_unknown"&&control["state"]!="acknowledged"))throw DatabaseError("Stored A2A cancellation receipt does not match its saved task");cancel_state=control["state"].get<std::string>();}
            std::int64_t follow_up_sequence=0;std::string follow_up_state="none";
            for(std::int64_t sequence=1;sequence<=64;++sequence){std::optional<std::string> saved;try{saved=persistence.information("native-a2a-task-followups",operation.id+"-"+std::to_string(sequence)).get();}catch(const NotFound&){}if(!saved)break;Json follow_up;try{follow_up=Json::parse(*saved);}catch(const Json::exception&){throw DatabaseError("Stored A2A follow-up receipt is invalid");}if(!follow_up.is_object()||follow_up.value("version",0)!=1||follow_up.value("operation_id",std::string{})!=operation.id||follow_up.value("agent_id",std::string{})!=agent_id||follow_up.value("agent_revision",std::int64_t{})!=expected_revision||follow_up.value("task_id",std::string{})!=task_id||follow_up.value("sequence",std::int64_t{})!=sequence||!follow_up.contains("state")||!follow_up["state"].is_string())throw DatabaseError("Stored A2A follow-up receipt does not match its saved task");const auto state=follow_up["state"].get<std::string>();if(state=="acknowledged"){follow_up_sequence=sequence;follow_up_state="acknowledged";continue;}if(state=="outcome_unknown"||state=="ready"||state=="dispatching"||state=="not_dispatched"){follow_up_state=state;break;}throw DatabaseError("Stored A2A follow-up state is invalid");}
            Json inspected={{"operation_id",operation.id},{"agent_id",agent_id},{"task_id",task_id},{"task",std::move(remote)},{"inspected_unix_ms",record["inspected_unix_ms"]},{"cancel_state",cancel_state},{"follow_up_sequence",follow_up_sequence},{"follow_up_state",follow_up_state}};if(follow_up_state=="ready"||follow_up_state=="dispatching"||follow_up_state=="not_dispatched"){try{const auto pending=persistence.information("native-a2a-task-followups",operation.id+"-"+std::to_string(follow_up_sequence+1)).get();const auto retry=Json::parse(pending);if(retry.is_object()&&retry.contains("message")&&retry["message"].is_string()&&retry["message"].get_ref<const std::string&>().size()<=32768)inspected["follow_up_retry_message"]=retry["message"];}catch(const NotFound&){}catch(const Json::exception&){throw DatabaseError("Stored A2A follow-up message is invalid");}}
            reply(response,std::move(inspected));
        }));
        server.Post(R"(/v1/operations/([A-Za-z0-9_-]+)/a2a/resubscribe)",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("A2A resubscription request exceeds limits");
            (void)body(request,{});
            const auto operation=persistence.operation(identifier(request.matches[1])).get();
            if(operation.spec.tool!="a2a_delegate")throw NotFound("A2A delegation operation not found");
            Json binding,result;
            try{binding=Json::parse(operation.spec.arguments_json);result=Json::parse(operation.result_json);}catch(const Json::exception&){throw DatabaseError("Stored A2A task receipt is invalid");}
            const bool acknowledged=operation.state==OperationState::succeeded&&result.is_object()&&result.value("acknowledged_by_peer",false);
            const bool interrupted_with_task_id=operation.state==OperationState::uncertain&&result.is_object()&&result.value("reason",std::string{})=="a2a_dispatch_outcome_unknown";
            if(!binding.is_object()||!binding.contains("agent_id")||!binding["agent_id"].is_string()||!binding.contains("agent_revision")||!binding["agent_revision"].is_number_integer()||!binding.contains("card_url")||!binding["card_url"].is_string()||!binding.contains("protocol_version")||!binding["protocol_version"].is_string()||!binding.contains("endpoint")||!binding["endpoint"].is_string()||!result.is_object()||!result.contains("task_id")||!result["task_id"].is_string()||(!acknowledged&&!interrupted_with_task_id))throw Conflict("Only an acknowledged A2A task or an interrupted send with an observed task ID can be resubscribed; the original send is never replayed");
            const auto agent_id=string_field(binding,"agent_id",64),card_url=string_field(binding,"card_url",8192),version=string_field(binding,"protocol_version",16),endpoint=string_field(binding,"endpoint",8192),task_id=string_field(result,"task_id",256);
            const auto expected_revision=binding["agent_revision"].get<std::int64_t>();
            if(expected_revision<1||expected_revision>9007199254740991LL||task_id.find_first_of("\r\n")!=std::string::npos)throw Conflict("Stored A2A task binding is invalid");
            auto resolved=remote_agents.resolve(agent_id);
            if(resolved.descriptor.revision!=expected_revision||resolved.descriptor.card_url!=card_url)throw Conflict("A2A registration changed; refusing to resubscribe through a different peer identity");
            A2aJsonRpcClient peer(card_url,std::move(resolved.bearer));
            const auto discovered=peer.discover(std::chrono::seconds(5));
            if(discovered.protocol_version!=version||discovered.endpoint!=endpoint)throw Conflict("A2A peer interface changed since task admission");
            if(!discovered.streaming)throw Conflict("Registered A2A peer does not advertise task streaming");
            auto last_event_id=persistence.latest_a2a_event_id(operation.spec.run_id,operation.id).get().value_or(std::string{});
            Json events=Json::array();std::size_t encoded_bytes=0;const auto subscription_id=new_id();
            peer.resubscribe_to_task(Json{{"id",task_id}}.dump(),std::chrono::seconds(20),[&](const A2aStreamEvent& stream_event){
                if(events.size()>=64)throw TransportError("A2A peer exceeded the resubscription event limit");
                Json event;try{event=Json::parse(stream_event.result_json);}catch(const Json::exception&){throw TransportError("A2A peer returned invalid resubscription event JSON");}
                std::string event_task_id,event_context_id;
                const Json* value=&event;for(const auto* field:{"task","statusUpdate","status_update","artifactUpdate","artifact_update","message"})if(event.contains(field)&&event[field].is_object()){value=&event[field];break;}
                if(value->contains("id")&&(*value)["id"].is_string())event_task_id=(*value)["id"].get<std::string>();
                if(value->contains("taskId")&&(*value)["taskId"].is_string())event_task_id=(*value)["taskId"].get<std::string>();
                if(value->contains("contextId")&&(*value)["contextId"].is_string())event_context_id=(*value)["contextId"].get<std::string>();
                if(!event_task_id.empty()&&event_task_id!=task_id)throw TransportError("A2A peer resubscribed a different task");
                if(result.contains("context_id")&&result["context_id"].is_string()&&!result["context_id"].get<std::string>().empty()&&!event_context_id.empty()&&event_context_id!=result["context_id"].get<std::string>())throw TransportError("A2A peer changed task context during resubscription");
                const auto size=event.dump().size();if(size>512*1024||encoded_bytes>512*1024-size)throw TransportError("A2A resubscription exceeds the local observation limit");encoded_bytes+=size;
                Json journal={{"operation_id",operation.id},{"agent_id",agent_id},{"subscription_id",subscription_id},{"event_sequence",events.size()+1},{"resubscribed",true},{"event",event}};
                if(!stream_event.event_id.empty())journal["event_id"]=stream_event.event_id;
                if(!persistence.append_a2a_task_event(operation.spec.run_id,operation.id,journal.dump()).get())return;
                if(!stream_event.event_id.empty())last_event_id=stream_event.event_id;events.push_back(std::move(event));
            },last_event_id);
            reply(response,{{"operation_id",operation.id},{"agent_id",agent_id},{"task_id",task_id},{"subscription_id",subscription_id},{"subscription_state","closed"},{"last_event_id",last_event_id},{"events",std::move(events)}});
        }));
        server.Post(R"(/v1/operations/([A-Za-z0-9_-]+)/a2a/cancel)",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("A2A task cancellation request exceeds limits");
            (void)body(request,{});
            const auto operation=persistence.operation(identifier(request.matches[1])).get();
            if(operation.spec.tool!="a2a_delegate")throw NotFound("A2A delegation operation not found");
            if(operation.state!=OperationState::succeeded)throw Conflict("Only an acknowledged A2A task can be cancelled");
            Json binding,result;
            try{binding=Json::parse(operation.spec.arguments_json);result=Json::parse(operation.result_json);}catch(const Json::exception&){throw DatabaseError("Stored A2A task receipt is invalid");}
            if(!binding.is_object()||!binding.contains("agent_id")||!binding["agent_id"].is_string()||!binding.contains("agent_revision")||!binding["agent_revision"].is_number_integer()||!binding.contains("card_url")||!binding["card_url"].is_string()||!binding.contains("protocol_version")||!binding["protocol_version"].is_string()||!binding.contains("endpoint")||!binding["endpoint"].is_string()||
               !result.is_object()||!result.value("acknowledged_by_peer",false)||!result.contains("task_id")||!result["task_id"].is_string())throw Conflict("A2A operation has no acknowledged task to cancel");
            const auto agent_id=string_field(binding,"agent_id",64),card_url=string_field(binding,"card_url",8192),version=string_field(binding,"protocol_version",16),endpoint=string_field(binding,"endpoint",8192),task_id=string_field(result,"task_id",256);
            const auto expected_revision=binding["agent_revision"].get<std::int64_t>();
            if(expected_revision<1||expected_revision>9007199254740991LL||task_id.find_first_of("\r\n")!=std::string::npos)throw Conflict("Stored A2A task binding is invalid");
            auto resolved=remote_agents.resolve(agent_id);
            if(resolved.descriptor.revision!=expected_revision||resolved.descriptor.card_url!=card_url)throw Conflict("A2A registration changed; refusing to cancel through a different peer identity");
            A2aJsonRpcClient peer(card_url,std::move(resolved.bearer));
            const auto discovered=peer.discover(std::chrono::seconds(5));
            if(discovered.protocol_version!=version||discovered.endpoint!=endpoint)throw Conflict("A2A peer interface changed since task admission");
            const auto category="native-a2a-task-controls";
            const auto requested=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
            Json intent={{"version",1},{"operation_id",operation.id},{"agent_id",agent_id},{"agent_revision",expected_revision},{"task_id",task_id},{"state","outcome_unknown"},{"requested_unix_ms",requested}};
            const auto intent_json=intent.dump();
            try{persistence.compare_information(category,operation.id,intent_json,std::nullopt).get();}
            catch(const Conflict&){throw Conflict("A2A cancellation was already attempted; inspect the remote task instead of replaying cancellation");}
            const auto remote=Json::parse(peer.cancel_task(Json{{"id",task_id}}.dump(),std::chrono::seconds(10)));
            if(!remote.is_object()||remote.size()>128||!remote.contains("id")||!remote["id"].is_string()||remote["id"]!=task_id)throw TransportError("A2A peer returned an invalid cancellation task");
            if(remote.dump().size()>384*1024)throw TransportError("A2A cancellation task exceeds the local observation limit");
            Json acknowledged=intent;acknowledged["state"]="acknowledged";acknowledged["task_json"]=remote;acknowledged["acknowledged_unix_ms"]=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
            persistence.compare_information(category,operation.id,acknowledged.dump(),intent_json).get();
            reply(response,{{"operation_id",operation.id},{"agent_id",agent_id},{"task_id",task_id},{"task",remote},{"cancel_state","acknowledged"},{"requested_unix_ms",requested}});
        }));
        server.Post(R"(/v1/operations/([A-Za-z0-9_-]+)/a2a/follow-up)",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>200000)throw std::invalid_argument("A2A follow-up request exceeds limits");
            const auto input=body(request,{"sequence","message"});
            if(!input.contains("sequence")||!input["sequence"].is_number_integer())throw std::invalid_argument("A2A follow-up sequence is required");
            const auto sequence=input["sequence"].get<std::int64_t>();if(sequence<1||sequence>64)throw std::invalid_argument("A2A follow-up sequence is out of range");
            const auto text=string_field(input,"message",32768);
            const auto operation=persistence.operation(identifier(request.matches[1])).get();
            if(operation.spec.tool!="a2a_delegate")throw NotFound("A2A delegation operation not found");
            if(operation.state!=OperationState::succeeded)throw Conflict("Only an acknowledged A2A task can receive a follow-up");
            Json binding,result;
            try{binding=Json::parse(operation.spec.arguments_json);result=Json::parse(operation.result_json);}catch(const Json::exception&){throw DatabaseError("Stored A2A task receipt is invalid");}
            if(!binding.is_object()||!binding.contains("agent_id")||!binding["agent_id"].is_string()||!binding.contains("agent_revision")||!binding["agent_revision"].is_number_integer()||!binding.contains("card_url")||!binding["card_url"].is_string()||!binding.contains("protocol_version")||!binding["protocol_version"].is_string()||!binding.contains("endpoint")||!binding["endpoint"].is_string()||
               !result.is_object()||!result.value("acknowledged_by_peer",false)||!result.contains("task_id")||!result["task_id"].is_string())throw Conflict("A2A operation has no acknowledged task to continue");
            const auto agent_id=string_field(binding,"agent_id",64),card_url=string_field(binding,"card_url",8192),version=string_field(binding,"protocol_version",16),endpoint=string_field(binding,"endpoint",8192),task_id=string_field(result,"task_id",256);
            const auto expected_revision=binding["agent_revision"].get<std::int64_t>();
            if(expected_revision<1||expected_revision>9007199254740991LL||task_id.find_first_of("\r\n")!=std::string::npos)throw Conflict("Stored A2A task binding is invalid");
            const std::string category="native-a2a-task-followups",record_id=operation.id+"-"+std::to_string(sequence);
            if(sequence>1){
                std::optional<std::string> prior;try{prior=persistence.information(category,operation.id+"-"+std::to_string(sequence-1)).get();}catch(const NotFound&){}
                if(!prior)throw Conflict("A2A follow-ups must continue in order from an acknowledged response");
                Json previous;try{previous=Json::parse(*prior);}catch(const Json::exception&){throw DatabaseError("Stored A2A follow-up receipt is invalid");}
                if(!previous.is_object()||previous.value("version",0)!=1||previous.value("operation_id",std::string{})!=operation.id||previous.value("agent_id",std::string{})!=agent_id||previous.value("agent_revision",std::int64_t{})!=expected_revision||previous.value("task_id",std::string{})!=task_id||previous.value("sequence",std::int64_t{})!=sequence-1||previous.value("state",std::string{})!="acknowledged")throw Conflict("The previous A2A follow-up is not safely acknowledged");
            }
            auto resolved=remote_agents.resolve(agent_id);
            if(resolved.descriptor.revision!=expected_revision||resolved.descriptor.card_url!=card_url)throw Conflict("A2A registration changed; refusing to continue through a different peer identity");
            A2aJsonRpcClient peer(card_url,std::move(resolved.bearer));const auto discovered=peer.discover(std::chrono::seconds(5));
            if(discovered.protocol_version!=version||discovered.endpoint!=endpoint)throw Conflict("A2A peer interface changed since task admission");
            const auto current=Json::parse(peer.get_task(Json{{"id",task_id}}.dump(),std::chrono::seconds(10)));
            if(!current.is_object()||current.size()>128||!current.contains("id")||!current["id"].is_string()||current["id"]!=task_id||!current.contains("status")||!current["status"].is_object())throw TransportError("A2A peer returned an invalid follow-up task snapshot");
            const auto remote_state=current["status"].value("state",std::string{});
            if(remote_state!="TASK_STATE_INPUT_REQUIRED"&&remote_state!="input-required")throw Conflict("The remote task is not waiting for input; refresh it before replying");
            std::string context_id;if(current.contains("contextId")&&current["contextId"].is_string())context_id=current["contextId"].get<std::string>();else if(result.contains("context_id")&&result["context_id"].is_string())context_id=result["context_id"].get<std::string>();
            Json message={{"messageId","xmind-"+operation.id+"-followup-"+std::to_string(sequence)},{"role",version=="1.0"?"user":"ROLE_USER"},{"taskId",task_id}};
            if(!context_id.empty())message["contextId"]=context_id;
            if(version=="1.0")message["parts"]=Json::array({Json{{"kind","text"},{"text",text}}});else message["parts"]=Json::array({Json{{"text",text}}});
            const Json params={{"message",message}};
            Json attempt={{"version",1},{"operation_id",operation.id},{"agent_id",agent_id},{"agent_revision",expected_revision},{"task_id",task_id},{"sequence",sequence},{"message_id",message["messageId"]},{"message",text},{"state","ready"},{"requested_unix_ms",std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()}};
            std::string ready_json=attempt.dump();std::optional<std::string> existing;try{existing=persistence.information(category,record_id).get();}catch(const NotFound&){}
            if(existing){Json previous;try{previous=Json::parse(*existing);}catch(const Json::exception&){throw DatabaseError("Stored A2A follow-up receipt is invalid");}const auto previous_state=previous.is_object()?previous.value("state",std::string{}):std::string{};if(!previous.is_object()||(previous_state!="not_dispatched"&&previous_state!="ready"&&previous_state!="dispatching")||previous.value("message",std::string{})!=text||previous.value("task_id",std::string{})!=task_id||previous.value("sequence",std::int64_t{})!=sequence)throw Conflict("This A2A follow-up was already attempted; inspect the remote task instead of replaying it");if(previous_state!="ready"){try{persistence.compare_information(category,record_id,ready_json,std::move(existing)).get();}catch(const Conflict&){throw Conflict("A2A follow-up changed concurrently; refresh the remote task");}}}
            else{try{persistence.compare_information(category,record_id,ready_json,std::nullopt).get();}catch(const Conflict&){throw Conflict("This A2A follow-up was already attempted; inspect the remote task instead of replaying it");}}
            Json claimed=attempt;claimed["state"]="dispatching";claimed["attempt_id"]=new_id();const auto claimed_json=claimed.dump();try{persistence.compare_information(category,record_id,claimed_json,ready_json).get();}catch(const Conflict&){throw Conflict("A2A follow-up changed concurrently; refresh the remote task");}
            bool dispatched=false;std::string uncertain_json;
            try{
                const auto response_json=peer.send_message(params.dump(),std::chrono::seconds(15),{},[&]{Json sent=claimed;sent["state"]="outcome_unknown";uncertain_json=sent.dump();persistence.compare_information(category,record_id,uncertain_json,claimed_json).get();dispatched=true;});
                const auto acknowledged=Json::parse(response_json);Json task=acknowledged.contains("task")&&acknowledged["task"].is_object()?acknowledged["task"]:acknowledged;
                if(!task.is_object()||task.size()>128||!task.contains("id")||!task["id"].is_string()||task["id"]!=task_id)throw TransportError("A2A peer returned a different task after follow-up");
                if(task.contains("contextId")&&task["contextId"].is_string()&&!context_id.empty()&&task["contextId"]!=context_id)throw TransportError("A2A peer changed task context after follow-up");
                if(task.dump().size()>384*1024)throw TransportError("A2A follow-up task exceeds the local observation limit");
                Json saved=attempt;saved["state"]="acknowledged";saved["task_json"]=task;saved["acknowledged_unix_ms"]=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
                persistence.compare_information(category,record_id,saved.dump(),uncertain_json).get();
                reply(response,{{"operation_id",operation.id},{"agent_id",agent_id},{"task_id",task_id},{"sequence",sequence},{"task",task},{"follow_up_state","acknowledged"},{"requested_unix_ms",attempt["requested_unix_ms"]}});
            }catch(...){
                if(!dispatched){try{Json not_sent=attempt;not_sent["state"]="not_dispatched";persistence.compare_information(category,record_id,not_sent.dump(),claimed_json).get();}catch(...){}}
                throw;
            }
        }));
#endif
        if(recovery) {
            server.Get(R"(/v1/operations/([A-Za-z0-9_-]+)/inspection)",guarded([this](const Request& request,Response& response) {
                if(!request.params.empty()) throw std::invalid_argument("Inspection accepts only a recorded operation ID");
                reply(response,encode(recovery->inspect_uncertain(identifier(request.matches[1]))));
            }));
        }
        server.Post(R"(/v1/operations/([A-Za-z0-9_-]+)/reconcile)",guarded([this](const Request& request,Response& response) {
            if(request.target.find('?')!=std::string::npos||!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Process reconciliation request exceeds limits");
            const auto value=body(request,{"note","acknowledge_possible_side_effects","expected_tool","expected_run_id","owner_checked_stop_and_accepts_lost_output"});
            if(!value.contains("acknowledge_possible_side_effects")||!value["acknowledge_possible_side_effects"].is_boolean()||!value["acknowledge_possible_side_effects"].get<bool>())throw std::invalid_argument("Explicit acknowledgment of possible side effects is required");
            const auto note=string_field(value,"note",1024);
            const auto id=identifier(request.matches[1]);const auto observed=persistence.operation(id).get();
            // Untyped requests include the legacy reconcile-process command.
            // They must never acknowledge an MCP tool error.
            const auto expected=value.contains("expected_tool")?string_field(value,"expected_tool",32):"run_process";
            const bool browser_review=expected=="browser_use" && observed.spec.tool=="mcp_tool" && value.contains("expected_run_id");
            if(!browser_review && expected!=observed.spec.tool)
                throw Conflict("Operation does not match the requested recovery tool");
            if(value.contains("expected_run_id")&&string_field(value,"expected_run_id",128)!=observed.spec.run_id)
                throw Conflict("Operation does not belong to the reviewed run");
            if(value.contains("owner_checked_stop_and_accepts_lost_output")){
                if(expected!="run_process"||!value.contains("expected_tool")||!value.contains("expected_run_id")||
                   value.at("owner_checked_stop_and_accepts_lost_output")!=true)
                    throw std::invalid_argument("Bind the stop and output-loss acknowledgment to a process and run");
                reply(response,encode(persistence.acknowledge_lost_process(id,"local-owner",note,observed.spec.run_id).get()));
                return;
            }
            if(expected=="xlang3_tool"){
                reply(response,encode(persistence.reconcile_retired_xlang_worker(id,"local-owner",note).get()));
                return;
            }
            reply(response,encode(observed.spec.tool=="mcp_tool"?persistence.reconcile_acknowledged_mcp_error(id,"local-owner",note,browser_review).get():persistence.reconcile_interrupted_process(id,"local-owner",note).get()));
        }));
        server.Post(R"(/v1/operations/([A-Za-z0-9_-]+)/decision)",guarded([this](const Request& request,Response& response) {
            const auto value=body(request,{"decision"});const auto decision=string_field(value,"decision",8);
            if(decision!="allow" && decision!="deny") throw std::invalid_argument("Decision must be allow or deny");
            // This loopback adapter has one full-access principal authenticated
            // by its configured bearer credential. Never accept actor identity
            // from request JSON. Team principals/scopes require another adapter.
            reply(response,encode(persistence.decide_operation(identifier(request.matches[1]),
                decision=="allow"?OperationDecision::allow:OperationDecision::deny,"local-owner").get()));
        }));
        if(executor) {
            server.Post(R"(/v1/runs/([A-Za-z0-9_-]+)/plan/human/([A-Za-z0-9_-]+))",guarded([this](const Request& request,Response& response){
                if(!request.params.empty()||request.body.size()>131072)throw std::invalid_argument("Plan input request exceeds limits");
                const auto value=body(request,{"input_json","expected_revision","expected_state_sequence"});
                const auto input=string_field(value,"input_json",16384);plan_input_json(input);
                const auto revision=graph_revision(value,"expected_revision"),sequence=graph_revision(value,"expected_state_sequence");
                const auto root=identifier(request.matches[1]),question=identifier(request.matches[2]);const auto run=persistence.run(root).get();
                if(!run.parent_id.empty()||run.graph_root)throw NotFound("Select an ordinary owning root");
                const auto plans=persistence.dynamic_plans_for_root(root).get();if(plans.empty())throw NotFound("Root has no accepted plan");bool owned_question=false;for(const auto& plan:plans)for(const auto& actual:persistence.dynamic_human_requests(plan.id).get())if(actual.id==question&&actual.root_run_id==root)owned_question=true;if(!owned_question)throw NotFound("Question does not belong to this root");
                reply(response,encode(executor->plan_input(root,question,input,"local-owner",revision,sequence)));
            }));
            server.Post(R"(/v1/runs/([A-Za-z0-9_-]+)/plan/resume)",guarded([this](const Request& request,Response& response){
                if(!request.params.empty()||request.body.size()>4096)throw std::invalid_argument("Plan resume request exceeds limits");
                const auto value=body(request,{"expected_revision","expected_state_sequence"});const auto revision=graph_revision(value,"expected_revision"),sequence=graph_revision(value,"expected_state_sequence");
                const auto root=identifier(request.matches[1]);const auto run=persistence.run(root).get();if(!run.parent_id.empty()||run.graph_root||!persistence.dynamic_plan_for_root(root).get())throw NotFound("Select an ordinary root with an accepted plan");
                reply(response,encode(executor->resume_plan(root,"local-owner",revision,sequence)),202);
            }));
            server.Post("/v1/runs",guarded([this](const Request& request,Response& response) {
#if defined(_WIN32)
                reply(response,encode(submit_local_connection_run(*executor,connection_run_request(request))),202);
#else
                if(request.target.find('?')!=std::string::npos||!request.params.empty())throw std::invalid_argument("Run admission does not accept query parameters");
                const auto value=body(request,{"id","session_id","prompt","files","model_id","provider_profile_id","expected_provider_revision","expected_workspace_id","expected_workspace_authority_id","expected_workspace_revision","inbox_id"});
                const auto id=value.contains("id")?identifier(string_field(value,"id",128)):new_id();
                const auto model=value.contains("model_id")?string_field(value,"model_id",256):std::string{};
                const auto binding=profile_admission(value);const auto workspace=workspace_admission(value);const auto session=identifier(string_field(value,"session_id",128)),prompt=string_field(value,"prompt",1024*1024);
                const auto files=prompt_file_attachments(value);if(!files.empty()&&(!workspace||workspace->revision<1))throw std::invalid_argument("File attachments require the observed workspace membership revision");
                if(workspace)validate_workspace_admission(*workspace,executor?executor->execution_workspace():ExecutionWorkspaceMetadata{});
                const auto result=value.contains("inbox_id")?executor->submit_queued(id,session,prompt,model,string_field(value,"inbox_id",128),workspace,binding,files):!files.empty()?executor->submit_with_attachments(id,session,prompt,model,files,workspace,binding):workspace?executor->submit_workspace(id,session,prompt,model,*workspace,binding):binding?executor->submit_profile(id,session,prompt,model,*binding):executor->submit_model(id,session,prompt,model);
                reply(response,encode(result),202);
#endif
            }));
            server.Post(R"(/v1/runs/([A-Za-z0-9_-]+)/cancel)",guarded([this](const Request& request,Response& response) {
                body(request,{});const auto id=identifier(request.matches[1]);executor->cancel(id);
                reply(response,{{"id",id},{"cancellation_requested",true}},202);
            }));
        }else{
            // A connected inspection server knows the admission endpoint,
            // but cannot accept work. Authenticate before reporting readiness.
            server.Post("/v1/runs",guarded([](const Request&,Response&){
                throw RunUnavailable("Agent executor is unavailable");
            }));
        }
        inbox_service->start();
    }
};
HttpServer::HttpServer(PersistenceService& store,std::string token,RunExecutor* executor,EditRecoveryReader* recovery,std::vector<McpServerMetadata> configured,std::vector<ProcessProfileMetadata> profiles,AgentInstructionMetadata policy,ProviderSetup* setup,GraphExecution* graphs,ProviderProfileSetup* profile_setup,BackendOwnerControl* owner,McpOAuthSetup* oauth,PtySessions* terminals,McpResourceCatalog* resources,LocalConnectionBindings* bindings):impl_(std::make_unique<Impl>(store,std::move(token),executor,recovery,std::move(configured),std::move(profiles),policy,setup,graphs,profile_setup,owner,oauth,terminals,resources,bindings)) {}
HttpServer::~HttpServer(){stop();}
int HttpServer::bind(int port) {
    if(port<0 || port>65535 || impl_->port!=-1) throw std::invalid_argument("Invalid bind request");
    const auto bound=port==0?impl_->server.bind_to_any_port("127.0.0.1"):(impl_->server.bind_to_port("127.0.0.1",port)?port:-1);
    if(bound<0) throw std::runtime_error("Cannot bind loopback server");impl_->port=bound;return bound;
}
bool HttpServer::listen() {if(impl_->port<0) throw std::logic_error("Bind before listen");return impl_->server.listen_after_bind();}
void HttpServer::stop() {impl_->stopping=true;if(impl_->owns_inbox)impl_->inbox_service->close();impl_->server.stop();}
std::function<void(httplib::Request&,httplib::Response&)> HttpServer::bound_requests() {
    return [state=impl_](httplib::Request& request,httplib::Response& response){
        if(state->stopping){response.status=503;response.set_content("{\"detail\":\"Backend is stopping\"}","application/json");return;}
        state->server.dispatch(request,response);
    };
}
// Internal workspace instances share the outer adapter's Host validation
// without opening another listener.
std::function<void(httplib::Request&,httplib::Response&)> HttpServer::embedded_requests(int host_port){
    if(host_port<1||host_port>65535||impl_->port!=-1)throw std::invalid_argument("Invalid embedded host");
    impl_->port=host_port;
    impl_->embedded=true;
    return bound_requests();
}
std::function<bool()> HttpServer::bound_running(){return [state=impl_]{return !state->stopping.load();};}
#if !defined(_WIN32)
void HttpServer::mount_console_workspace(const std::string& id,HttpServer& workspace){
    if(&workspace==this||impl_->port<1||workspace.impl_->port!=impl_->port||
       !std::regex_match(id,std::regex("posix-local-file-v1:[0-9]+:[0-9]+"))||
       !workspace.impl_->executor||workspace.impl_->executor->execution_workspace().workspace_id!=id)
        throw std::invalid_argument("Invalid console workspace");
    const auto prefix="/v1/console-workspaces/"+id;
    const auto route=prefix+"/v1/.*";
    // The outer socket authenticates before reading the body. The selected
    // backend repeats admission on the original host, token and inner route.
    const auto forward=[prefix,child=std::weak_ptr<Impl>(workspace.impl_)](const Request& req,Response& res){
        const auto state=child.lock();
        if(!state||state->stopping){reply(res,{{"detail","Workspace unavailable"}},503);return;}
        if(!req.target.starts_with(prefix+"/v1/")){reply(res,{{"detail","Invalid workspace path"}},400);return;}
        Request inner=req;
        inner.path.erase(0,prefix.size());
        inner.target.erase(0,prefix.size());
        inner.matches={};
        state->server.dispatch(inner,res);
    };
    // Register directly on the socket, outside NativeRequestRouter's
    // in-process inventory. Browser selection remains cookie-bound.
    if(!impl_->console_workspaces.emplace(prefix,forward).second)
        throw std::invalid_argument("Duplicate console workspace");
    httplib::Server& socket=impl_->server;
    socket.Get(route,forward);
    socket.Post(route,forward);
    socket.Delete(route,forward);
}
std::function<void(httplib::Request&,httplib::Response&)> HttpServer::console_requests(){
    return [state=impl_,primary=bound_requests()](Request& req,Response& res){
        constexpr std::string_view base="/v1/console-workspaces/";
        if(state->stopping||!req.path.starts_with(base))return primary(req,res);
        const auto end=req.path.find('/',base.size());
        const auto entry=state->console_workspaces.find(req.path.substr(0,end));
        if(end==std::string::npos||entry==state->console_workspaces.end()){
            reply(res,{{"detail","Workspace unavailable"}},404);return;
        }
        entry->second(req,res);
    };
}
#endif
}

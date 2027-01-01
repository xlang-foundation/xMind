#if defined(_WIN32)
#include "connection_run_input.hpp"
#include "watch_headers.hpp"
#include "agentflow/agent_worker_native_execution.hpp"
#include "agentflow/agent_worker_native_links.hpp"
#include "agentflow/agent_worker_native_planning.hpp"
#include "agentflow/agent_worker_native_model.hpp"
#include "agentflow/python_tool_ipc_api.hpp"
#include "agentflow/schema_worker_service.hpp"
#include "agentflow/backend_owner_control.hpp"
#include "agentflow/connection_profiles.hpp"
#include "agentflow/remote_connection_authentication.hpp"
#include "agentflow/http_stream_transport.hpp"
#include "agentflow/connection_binding.hpp"
#include "connection_binding_values.hpp"
#include "remote_event_values.hpp"
#include "remote_snapshot_values.hpp"
#endif
#include "agentflow/xmind_ipc_api.hpp"
#include "agentflow/xmind_ipc_runtime.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/run_executor.hpp"
#include "agentflow/local_auth.hpp"
#include "agentflow/backend_owner.hpp"
#include "agent_worker_sdk_values.hpp"
#include <shared_mutex>
#include <optional>
#include <mutex>
#include <condition_variable>
#include "xlang3/xlang3.h"
#include <stdexcept>
#include "httplib.h"
#include "native_response_stream.hpp"
namespace agentflow {
namespace {
struct ApiContext {
    PersistenceService& store;
    RunExecutor* executor;
    std::string token;
#if defined(_WIN32)
    ConnectionProfiles connections;
    RemoteConnectionAuthentication authentication;
    LocalConnectionBindings bindings;
    BackendOwnerControl* owner=nullptr;
#endif
    mutable std::shared_mutex lifetime;
    bool active=true;
    std::mutex web_reply_mutex;
    std::condition_variable web_reply_changed;
    std::size_t web_replies=0;
    bool web_draining=false;
    void retain_web_reply(){std::lock_guard lock(web_reply_mutex);if(web_draining)throw RunUnavailable("Backend shutting down");if(web_replies>=64)throw RunBusy("Native request capacity is busy");++web_replies;}
    void release_web_reply(){std::lock_guard lock(web_reply_mutex);if(web_replies)--web_replies;web_reply_changed.notify_all();}
    void drain_web_replies(){std::unique_lock lock(web_reply_mutex);web_draining=true;web_reply_changed.wait_for(lock,std::chrono::seconds(10),[this]{return web_replies==0;});}
    std::function<void(httplib::Request&,httplib::Response&)> web_requests;
    int web_port=0;
    std::function<bool()> web_running;
    WorkspaceCommands workspaces;
#if defined(_WIN32)
    ApiContext(PersistenceService& persistence,RunExecutor* execution,const std::string& auth,BackendOwnerControl* control):store(persistence),executor(execution),token(auth),connections(persistence),authentication(persistence,connections),bindings(persistence,execution,control),owner(control){}
    std::optional<std::shared_lock<std::shared_mutex>> admit(){if(owner)return owner->admit();return {};}
#else
    ApiContext(PersistenceService& persistence,RunExecutor* execution,const std::string& auth,BackendOwnerControl* control)
        :store(persistence),executor(execution),token(auth){
        if(control)throw std::invalid_argument("Owner replacement is unavailable on this platform");
    }
    // POSIX owns a fixed runtime for the process lifetime. The shared lifetime
    // lock covers admission until service teardown takes the exclusive lock.
    std::optional<std::shared_lock<std::shared_mutex>> admit(){return {};}
#endif
    auto enter()const{std::shared_lock lock(lifetime);if(!active)throw RunUnavailable("unavailable");return lock;}
    bool accepts(const std::string& supplied)const {
        // The existing local owner token grants integration access, never
        // arbitrary SQL, credentials or a worker's private execution authority.
        if(supplied.size()!=token.size())return false;
        unsigned different=0;for(std::size_t i=0;i<token.size();++i)different|=static_cast<unsigned char>(token[i])^static_cast<unsigned char>(supplied[i]);
        return different==0;
    }
};
template<class F>auto api_call(F action)->decltype(action()){
    try{return action();}catch(const NotFound&){throw std::runtime_error("not_found");}catch(const Conflict&){throw std::runtime_error("conflict");}catch(const BackendQuiesced&){throw std::runtime_error("backend_quiesced");}catch(const RunBusy&){throw std::runtime_error("busy");}catch(const RunUnavailable&){throw std::runtime_error("unavailable");}catch(const std::invalid_argument&){throw std::runtime_error("invalid_arguments");}catch(...){throw std::runtime_error("internal_error");}
}
#if defined(_WIN32)
template<class F>auto authentication_call(F action)->decltype(action()){
    try{return action();}catch(const RemoteEventCursorGap&){throw std::runtime_error("remote_cursor_reset_required");}catch(const RemoteNegotiationError& error){throw std::runtime_error(error.reason()==RemoteNegotiationFailure::server_mismatch?"remote_server_mismatch":error.reason()==RemoteNegotiationFailure::unsupported_version?"remote_protocol_unsupported":error.reason()==RemoteNegotiationFailure::missing_capability?"remote_capability_missing":error.reason()==RemoteNegotiationFailure::expired_grant?"remote_grant_expired":"remote_protocol_invalid");}catch(const ProviderHttpError& error){throw std::runtime_error(error.status==401?"remote_unauthenticated":error.status==403?"remote_forbidden":"remote_unavailable");}catch(const TransportError&){throw std::runtime_error("remote_unavailable");}catch(...){const auto failure=std::current_exception();return api_call([&]()->decltype(action()){std::rethrow_exception(failure);});}
}

#endif
void set(X::Value& value,const char* name,const X::Value& field){if(!value.Set(name,field))throw std::runtime_error("Cannot construct xMind API record");}
X::Value session_value(X3PackageHost* host,const Session& session){auto value=X::Value::Dict(host);set(value,"id",X::Value::String(host,session.id));set(value,"title",X::Value::String(host,session.title));set(value,"parent_id",X::Value::String(host,session.parent_id));return value;}
X::Value run_value(X3PackageHost* host,const Run& run){auto value=X::Value::Dict(host);set(value,"id",X::Value::String(host,run.id));set(value,"session_id",X::Value::String(host,run.session_id));set(value,"state",X::Value::String(host,to_string(run.state)));set(value,"parent_id",X::Value::String(host,run.parent_id));set(value,"node_id",X::Value::String(host,run.node_id));set(value,"graph_root",X::Value(run.graph_root));return value;}
struct RootApi;
struct HostApi {
    explicit HostApi(RootApi*){}
    std::int64_t ApiVersion()const{return 1;}
    std::string Transport()const{return "xlang3-lrpc";}
    BEGIN_PACKAGE(HostApi)
        APISET().AddFunc<0>("ApiVersion",&HostApi::ApiVersion);
        APISET().AddFunc<0>("Transport",&HostApi::Transport);
    END_PACKAGE
};
#include "web_requests_api.hpp"
struct SessionsApi {
    std::shared_ptr<ApiContext> context;
    SessionsApi(RootApi*,std::string token);
    X::Value Open(std::string id){return api_call([&]{auto lifetime_lock=context->enter();return session_value(Host(),context->store.session(std::move(id)).get());});}
    X::Value Create(std::string id,std::string title){return api_call([&]{auto lifetime_lock=context->enter();auto admission=context->admit();return session_value(Host(),context->store.create_session(std::move(id),std::move(title)).get());});}
    BEGIN_PACKAGE(SessionsApi)
        APISET().AddFunc<1>("Open",&SessionsApi::Open);
        APISET().AddFunc<2>("Create",&SessionsApi::Create);
    END_PACKAGE
};
struct RunsApi {
    std::shared_ptr<ApiContext> context;
    RunsApi(RootApi*,std::string token);
    X::Value Open(std::string id){return api_call([&]{auto lifetime_lock=context->enter();return run_value(Host(),context->store.run(std::move(id)).get());});}
    X::Value Start(std::string id,std::string session,std::string prompt){return api_call([&]{auto lifetime_lock=context->enter();auto admission=context->admit();if(!context->executor)throw RunUnavailable("Run execution unavailable");return run_value(Host(),context->executor->submit(std::move(id),std::move(session),std::move(prompt)));});}
    void Cancel(std::string id){api_call([&]{auto lifetime_lock=context->enter();auto admission=context->admit();if(!context->executor)throw RunUnavailable("Run execution unavailable");context->executor->cancel(id);});}
    BEGIN_PACKAGE(RunsApi)
        APISET().AddFunc<1>("Open",&RunsApi::Open);
        APISET().AddFunc<3>("Start",&RunsApi::Start);
        APISET().AddFunc<1>("Cancel",&RunsApi::Cancel);
    END_PACKAGE
};
#if defined(_WIN32)
X::Value bound_value(X3PackageHost* host,const BoundConnectionSession& value){return sdk_values::to_value(host,connection_values::bound(value));}
X::Value bound_value(X3PackageHost* host,const BoundConnectionRun& value){return sdk_values::to_value(host,connection_values::bound(value));}
struct BoundSessionsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundSessionsApi()=default;explicit BoundSessionsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound connection service");}
    X::Value Open(std::string id){return api_call([&]{check();return bound_value(Host(),state->open_session(id));});}
    X::Value Create(std::string id,std::string title){return api_call([&]{check();return bound_value(Host(),state->create_session(id,title));});}
    X::Value Messages(std::string id,std::int64_t before,std::int64_t count){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->messages(id,before,count)));});}
    BEGIN_PACKAGE(BoundSessionsApi) APISET().AddFunc<1>("Open",&BoundSessionsApi::Open);APISET().AddFunc<2>("Create",&BoundSessionsApi::Create);APISET().AddFunc<3>("Messages",&BoundSessionsApi::Messages); END_PACKAGE
};
struct BoundRunsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundRunsApi()=default;explicit BoundRunsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound connection service");}
    X::Value Open(std::string id){return api_call([&]{check();return bound_value(Host(),state->open_run(id));});}
    X::Value ChildHistory(std::string session,std::string parent,std::string child){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->child_history(session,parent,child)));});}
    X::Value History(std::string session,std::string run,std::int64_t before,std::int64_t count){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->run_messages(session,run,before,count)));});}
    X::Value Start(std::string id,std::string session,std::string prompt){return api_call([&]{check();return bound_value(Host(),state->start_run(id,session,prompt));});}
    void Cancel(std::string id){api_call([&]{check();state->cancel_run(id);});}
    X::Value Submit(X::Value request){return api_call([&]{check();return bound_value(Host(),state->start_run(connection_input::run_request(sdk_values::from_value(request))));});}
    BEGIN_PACKAGE(BoundRunsApi) APISET().AddFunc<3>("ChildHistory",&BoundRunsApi::ChildHistory);APISET().AddFunc<4>("History",&BoundRunsApi::History);APISET().AddFunc<1>("Submit",&BoundRunsApi::Submit);APISET().AddFunc<1>("Open",&BoundRunsApi::Open);APISET().AddFunc<3>("Start",&BoundRunsApi::Start);APISET().AddFunc<1>("Cancel",&BoundRunsApi::Cancel); END_PACKAGE
};
struct BoundWorkspaceApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundWorkspaceApi()=default;explicit BoundWorkspaceApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    X::Value Info(){return api_call([&]{if(!state)throw RunUnavailable("Unbound workspace service");return sdk_values::to_value(Host(),connection_values::bound(state->workspace()));});}
    X::Value Membership(){return api_call([&]{if(!state)throw RunUnavailable("Unbound workspace service");return sdk_values::to_value(Host(),connection_values::bound(state->membership()));});}
    X::Value Files(std::string folder,std::int64_t revision,std::string path){return api_call([&]{if(!state)throw RunUnavailable("Unbound workspace service");return sdk_values::to_value(Host(),connection_values::bound(state->files(std::move(folder),revision,std::move(path))));});}
    X::Value File(std::string folder,std::int64_t revision,std::string path){return api_call([&]{if(!state)throw RunUnavailable("Unbound workspace service");return sdk_values::to_value(Host(),connection_values::bound(state->file(std::move(folder),revision,std::move(path))));});}
    X::Value Find(std::string folder,std::int64_t revision,X::Value request){return api_call([&]{if(!state)throw RunUnavailable("Unbound workspace service");return sdk_values::to_value(Host(),connection_values::bound(state->find(std::move(folder),revision,connection_input::find_request(sdk_values::from_value(request)))));});}
    BEGIN_PACKAGE(BoundWorkspaceApi) APISET().AddFunc<0>("Info",&BoundWorkspaceApi::Info);APISET().AddFunc<0>("Membership",&BoundWorkspaceApi::Membership);APISET().AddFunc<3>("Files",&BoundWorkspaceApi::Files);APISET().AddFunc<3>("File",&BoundWorkspaceApi::File);APISET().AddFunc<3>("Find",&BoundWorkspaceApi::Find); END_PACKAGE
};
struct BoundCommandsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundCommandsApi()=default;explicit BoundCommandsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    X::Value List(){return api_call([&]{if(!state)throw RunUnavailable("Unbound command service");return sdk_values::to_value(Host(),connection_values::bound(state->commands()));});}
    X::Value Invoke(std::string session,X::Value request){return api_call([&]{if(!state)throw RunUnavailable("Unbound command service");return bound_value(Host(),state->invoke_command(connection_input::command_request(sdk_values::from_value(request),std::move(session))));});}
    BEGIN_PACKAGE(BoundCommandsApi) APISET().AddFunc<0>("List",&BoundCommandsApi::List);APISET().AddFunc<2>("Invoke",&BoundCommandsApi::Invoke); END_PACKAGE
};
struct BoundProvidersApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundProvidersApi()=default;explicit BoundProvidersApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    X::Value List(){return api_call([&]{if(!state)throw RunUnavailable("Unbound provider service");return sdk_values::to_value(Host(),connection_values::bound(state->providers()));});}
    X::Value Select(std::string id,std::int64_t revision){return api_call([&]{if(!state)throw RunUnavailable("Unbound provider service");return sdk_values::to_value(Host(),connection_values::bound(state->select_provider(std::move(id),revision)));});}
    X::Value Save(X::Value request){return api_call([&]{if(!state)throw RunUnavailable("Unbound provider service");return sdk_values::to_value(Host(),connection_values::bound(connection_input::save_provider(*state,sdk_values::from_value(request))));});}
    X::Value Discover(X::Value request){return api_call([&]{if(!state)throw RunUnavailable("Unbound provider service");return sdk_values::to_value(Host(),connection_values::bound(connection_input::discover_provider_models(*state,sdk_values::from_value(request))));});}
    X::Value Import(X::Value request){return api_call([&]{if(!state)throw RunUnavailable("Unbound provider service");return sdk_values::to_value(Host(),connection_values::bound(connection_input::import_providers(*state,sdk_values::from_value(request))));});}
    BEGIN_PACKAGE(BoundProvidersApi) APISET().AddFunc<1>("Save",&BoundProvidersApi::Save);APISET().AddFunc<1>("Discover",&BoundProvidersApi::Discover);APISET().AddFunc<1>("Import",&BoundProvidersApi::Import);APISET().AddFunc<0>("List",&BoundProvidersApi::List);APISET().AddFunc<2>("Select",&BoundProvidersApi::Select); END_PACKAGE
};
struct BoundInboxApi {
    std::shared_ptr<CapturedLocalConnection> state;std::string session;BoundInboxApi()=default;BoundInboxApi(std::shared_ptr<CapturedLocalConnection> value,std::string id):state(std::move(value)),session(std::move(id)){}
    void check()const{if(!state)throw RunUnavailable("Unbound inbox service");}
    X::Value List(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->inbox(session)));});}
    X::Value Enqueue(X::Value request){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->enqueue_inbox(session,connection_input::inbox_request(sdk_values::from_value(request)))));});}
    X::Value Cancel(std::string id){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->cancel_inbox(session,id)));});}
    BEGIN_PACKAGE(BoundInboxApi) APISET().AddFunc<0>("List",&BoundInboxApi::List);APISET().AddFunc<1>("Enqueue",&BoundInboxApi::Enqueue);APISET().AddFunc<1>("Cancel",&BoundInboxApi::Cancel); END_PACKAGE
};
struct BoundContextsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundContextsApi()=default;explicit BoundContextsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound context service");}
    X::Value Open(std::string session,std::string model){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->context(session,model)));});}
    X::Value Request(std::string session,std::string id,std::string model){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->context_request(session,id,model)));});}
    X::Value Compact(std::string session,X::Value request){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->compact_context(session,connection_input::context_request(sdk_values::from_value(request)))));});}
    BEGIN_PACKAGE(BoundContextsApi) APISET().AddFunc<2>("Open",&BoundContextsApi::Open);APISET().AddFunc<3>("Request",&BoundContextsApi::Request);APISET().AddFunc<2>("Compact",&BoundContextsApi::Compact); END_PACKAGE
};
struct BoundSkillsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundSkillsApi()=default;explicit BoundSkillsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound skill service");}
    X::Value List(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->skills()));});}
    X::Value Open(std::string session){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->session_skills(session)));});}
    X::Value Select(std::string session,X::Value request){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->select_session_skills(session,connection_input::skill_selection(sdk_values::from_value(request)))));});}
    BEGIN_PACKAGE(BoundSkillsApi) APISET().AddFunc<0>("List",&BoundSkillsApi::List);APISET().AddFunc<1>("Open",&BoundSkillsApi::Open);APISET().AddFunc<2>("Select",&BoundSkillsApi::Select); END_PACKAGE
};
struct BoundAgentsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundAgentsApi()=default;explicit BoundAgentsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound agent service");}
    X::Value List(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->agents()));});}
    X::Value Definition(std::string id){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->agent_definition(id)));});}
    X::Value Open(std::string session){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->session_agent(session)));});}
    X::Value Select(std::string session,X::Value request){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->select_session_agent(session,connection_input::agent_selection(sdk_values::from_value(request)))));});}
    BEGIN_PACKAGE(BoundAgentsApi) APISET().AddFunc<0>("List",&BoundAgentsApi::List);APISET().AddFunc<1>("Definition",&BoundAgentsApi::Definition);APISET().AddFunc<1>("Open",&BoundAgentsApi::Open);APISET().AddFunc<2>("Select",&BoundAgentsApi::Select); END_PACKAGE
};
struct BoundModelsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundModelsApi()=default;explicit BoundModelsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    X::Value List(){return api_call([&]{if(!state)throw RunUnavailable("Unbound model service");return sdk_values::to_value(Host(),connection_values::bound(state->models()));});}
    X::Value Open(std::string session){return api_call([&]{if(!state)throw RunUnavailable("Unbound model service");return sdk_values::to_value(Host(),connection_values::bound(state->session_model(session)));});}
    X::Value Select(std::string session,X::Value request){return api_call([&]{if(!state)throw RunUnavailable("Unbound model service");return sdk_values::to_value(Host(),connection_values::bound(state->select_session_model(session,connection_input::model_selection(sdk_values::from_value(request)))));});}
    BEGIN_PACKAGE(BoundModelsApi) APISET().AddFunc<0>("List",&BoundModelsApi::List);APISET().AddFunc<1>("Open",&BoundModelsApi::Open);APISET().AddFunc<2>("Select",&BoundModelsApi::Select); END_PACKAGE
};
struct BoundGraphsApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundGraphsApi()=default;explicit BoundGraphsApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    X::Value Submit(X::Value request){return api_call([&]{if(!state)throw RunUnavailable("Unbound graph service");return bound_value(Host(),state->start_graph(connection_input::graph_request(sdk_values::from_value(request))));});}
    X::Value List(){return api_call([&]{if(!state)throw RunUnavailable("Unbound graph service");return sdk_values::to_value(Host(),connection_values::bound(state->graphs()));});}
    X::Value Open(std::string id){return api_call([&]{if(!state)throw RunUnavailable("Unbound graph service");return sdk_values::to_value(Host(),connection_values::bound(state->graph(id)));});}
    X::Value Children(std::string id){return api_call([&]{if(!state)throw RunUnavailable("Unbound graph service");return sdk_values::to_value(Host(),connection_values::bound(state->graph_children(id)));});}
    X::Value Input(std::string root,std::string node,std::string input,std::int64_t revision){return api_call([&]{if(!state)throw RunUnavailable("Unbound graph service");return sdk_values::to_value(Host(),connection_values::bound(state->graph_input(root,{},node,input,revision)));});}
    X::Value TreeInput(std::string root,std::string owner,std::string node,std::string input,std::int64_t revision,std::int64_t owner_revision){return api_call([&]{if(!state)throw RunUnavailable("Unbound graph service");if(owner.empty())throw std::invalid_argument("Nested graph owner is required");return sdk_values::to_value(Host(),connection_values::bound(state->graph_input(root,owner,node,input,revision,owner_revision)));});}
    X::Value Resume(std::string root,std::int64_t revision){return api_call([&]{if(!state)throw RunUnavailable("Unbound graph service");return bound_value(Host(),state->resume_graph(root,revision));});}
    BEGIN_PACKAGE(BoundGraphsApi) APISET().AddFunc<1>("Children",&BoundGraphsApi::Children);APISET().AddFunc<4>("Input",&BoundGraphsApi::Input);APISET().AddFunc<6>("TreeInput",&BoundGraphsApi::TreeInput);APISET().AddFunc<2>("Resume",&BoundGraphsApi::Resume);APISET().AddFunc<0>("List",&BoundGraphsApi::List);APISET().AddFunc<1>("Open",&BoundGraphsApi::Open);APISET().AddFunc<1>("Submit",&BoundGraphsApi::Submit); END_PACKAGE
};
struct BoundOperationsApi {
    std::shared_ptr<CapturedRunOperations> state;BoundOperationsApi()=default;explicit BoundOperationsApi(std::shared_ptr<CapturedRunOperations> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound operation scope");}
    X::Value List(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->list()));});}
    X::Value Open(std::string id){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->open(id)));});}
    X::Value Decide(std::string id,std::string decision){return api_call([&]{check();if(decision!="allow"&&decision!="deny")throw std::invalid_argument("Decision must be allow or deny");return sdk_values::to_value(Host(),connection_values::bound(state->decide(id,decision=="allow"?OperationDecision::allow:OperationDecision::deny)));});}
    BEGIN_PACKAGE(BoundOperationsApi) APISET().AddFunc<0>("List",&BoundOperationsApi::List);APISET().AddFunc<1>("Open",&BoundOperationsApi::Open);APISET().AddFunc<2>("Decide",&BoundOperationsApi::Decide); END_PACKAGE
};
struct BoundPermissionsApi {
    std::shared_ptr<CapturedSessionPermissions> state;BoundPermissionsApi()=default;explicit BoundPermissionsApi(std::shared_ptr<CapturedSessionPermissions> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound permission scope");}
    X::Value Pending(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->pending()));});}
    X::Value Grants(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->grants()));});}
    X::Value Revoke(std::string id,std::int64_t revision){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::bound(state->revoke(std::move(id),revision)));});}
    X::Value Reply(std::string id,X::Value request){return api_call([&]{check();const auto input=connection_input::permission_reply(sdk_values::from_value(request));return sdk_values::to_value(Host(),connection_values::bound(state->reply(std::move(id),input.first,input.second)));});}
    BEGIN_PACKAGE(BoundPermissionsApi) APISET().AddFunc<2>("Reply",&BoundPermissionsApi::Reply);APISET().AddFunc<0>("Pending",&BoundPermissionsApi::Pending);APISET().AddFunc<0>("Grants",&BoundPermissionsApi::Grants);APISET().AddFunc<2>("Revoke",&BoundPermissionsApi::Revoke); END_PACKAGE
};
struct BoundEventsApi {
    std::shared_ptr<ConnectionEventStream> state;BoundEventsApi()=default;explicit BoundEventsApi(std::shared_ptr<ConnectionEventStream> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound connection service");}
    X::Value Cursor(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::cursor(state->cursor()));});}
    X::Value Read(X::Value position){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::page(state->read(connection_values::cursor(sdk_values::from_value(position)))));});}
    BEGIN_PACKAGE(BoundEventsApi) APISET().AddFunc<0>("Cursor",&BoundEventsApi::Cursor);APISET().AddFunc<1>("Read",&BoundEventsApi::Read); END_PACKAGE
};
struct BoundConnectionApi {
    std::shared_ptr<CapturedLocalConnection> state;BoundConnectionApi()=default;explicit BoundConnectionApi(std::shared_ptr<CapturedLocalConnection> value):state(std::move(value)){}
    void check()const{if(!state)throw RunUnavailable("Unbound connection");}
    X::Value Identity(){return api_call([&]{check();return sdk_values::to_value(Host(),connection_values::identity(state->identity()));});}
    X::Value Inbox(std::string session);X::Value Contexts();X::Value Skills();X::Value Sessions();X::Value Runs();X::Value Graphs();X::Value Models();X::Value Agents();X::Value Providers();X::Value Commands();X::Value Workspace();X::Value Events(std::string session,std::string root);X::Value RunEvents(std::string session,std::string run);X::Value Operations(std::string session,std::string run);X::Value Permissions(std::string session);
    BEGIN_PACKAGE(BoundConnectionApi) APISET().AddFunc<1>("Inbox",&BoundConnectionApi::Inbox);APISET().AddFunc<0>("Contexts",&BoundConnectionApi::Contexts);APISET().AddFunc<0>("Skills",&BoundConnectionApi::Skills);APISET().AddFunc<0>("Agents",&BoundConnectionApi::Agents);APISET().AddFunc<1>("Permissions",&BoundConnectionApi::Permissions);APISET().AddFunc<0>("Providers",&BoundConnectionApi::Providers);APISET().AddFunc<0>("Workspace",&BoundConnectionApi::Workspace);APISET().AddFunc<0>("Commands",&BoundConnectionApi::Commands);APISET().AddFunc<0>("Models",&BoundConnectionApi::Models);APISET().AddFunc<0>("Graphs",&BoundConnectionApi::Graphs);APISET().AddFunc<0>("Identity",&BoundConnectionApi::Identity);APISET().AddFunc<0>("Sessions",&BoundConnectionApi::Sessions);APISET().AddFunc<0>("Runs",&BoundConnectionApi::Runs);APISET().AddFunc<2>("Events",&BoundConnectionApi::Events);APISET().AddFunc<2>("RunEvents",&BoundConnectionApi::RunEvents);APISET().AddFunc<2>("Operations",&BoundConnectionApi::Operations); END_PACKAGE
};
struct ConnectionObjects {BEGIN_PACKAGE(ConnectionObjects) APISET().AddClass<0,BoundInboxApi>("Inbox");APISET().AddClass<0,BoundContextsApi>("Contexts");APISET().AddClass<0,BoundSkillsApi>("Skills");APISET().AddClass<0,BoundConnectionApi>("Binding");APISET().AddClass<0,BoundSessionsApi>("Sessions");APISET().AddClass<0,BoundRunsApi>("Runs");APISET().AddClass<0,BoundGraphsApi>("Graphs");APISET().AddClass<0,BoundModelsApi>("Models");APISET().AddClass<0,BoundAgentsApi>("Agents");APISET().AddClass<0,BoundProvidersApi>("Providers");APISET().AddClass<0,BoundCommandsApi>("Commands");APISET().AddClass<0,BoundWorkspaceApi>("Workspace");APISET().AddClass<0,BoundEventsApi>("Events");APISET().AddClass<0,BoundOperationsApi>("Operations");APISET().AddClass<0,BoundPermissionsApi>("Permissions"); END_PACKAGE};
ConnectionObjects& connection_objects(){static auto value=[] {auto owner=std::make_shared<ConnectionObjects>();retain_xmind_ipc_service(owner);(void)xmind_ipc_runtime().RegisterPackage("_xmind_connection_objects",*owner);return owner;}();return *value;}
X::Value BoundConnectionApi::Permissions(std::string session){return api_call([&]{check();return connection_objects().__xlang3_package_->CreateInstance("Permissions",std::make_shared<BoundPermissionsApi>(state->permissions(std::move(session))));});}
X::Value BoundConnectionApi::Sessions(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Sessions",std::make_shared<BoundSessionsApi>(state));});}
X::Value BoundConnectionApi::Graphs(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Graphs",std::make_shared<BoundGraphsApi>(state));});}
X::Value BoundConnectionApi::Workspace(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Workspace",std::make_shared<BoundWorkspaceApi>(state));});}
X::Value BoundConnectionApi::Commands(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Commands",std::make_shared<BoundCommandsApi>(state));});}
X::Value BoundConnectionApi::Providers(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Providers",std::make_shared<BoundProvidersApi>(state));});}
X::Value BoundConnectionApi::Inbox(std::string session){return api_call([&]{check();(void)state->open_session(session);return connection_objects().__xlang3_package_->CreateInstance("Inbox",std::make_shared<BoundInboxApi>(state,std::move(session)));});}
X::Value BoundConnectionApi::Contexts(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Contexts",std::make_shared<BoundContextsApi>(state));});}
X::Value BoundConnectionApi::Skills(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Skills",std::make_shared<BoundSkillsApi>(state));});}
X::Value BoundConnectionApi::Agents(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Agents",std::make_shared<BoundAgentsApi>(state));});}
X::Value BoundConnectionApi::Models(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Models",std::make_shared<BoundModelsApi>(state));});}
X::Value BoundConnectionApi::Runs(){return api_call([&]{check();(void)state->identity();return connection_objects().__xlang3_package_->CreateInstance("Runs",std::make_shared<BoundRunsApi>(state));});}
X::Value BoundConnectionApi::RunEvents(std::string session,std::string run){return api_call([&]{check();return connection_objects().__xlang3_package_->CreateInstance("Events",std::make_shared<BoundEventsApi>(state->run_events(session,run)));});}
X::Value BoundConnectionApi::Events(std::string session,std::string root){return api_call([&]{check();return connection_objects().__xlang3_package_->CreateInstance("Events",std::make_shared<BoundEventsApi>(state->events(session,root)));});}
X::Value BoundConnectionApi::Operations(std::string session,std::string run){return api_call([&]{check();return connection_objects().__xlang3_package_->CreateInstance("Operations",std::make_shared<BoundOperationsApi>(state->operations(session,run)));});}
nlohmann::json remote_scope_identity(const std::shared_ptr<ApiContext>& context,const RemoteCapturedScope& scope){return {{"connection_id",scope.profile.id},{"profile_revision",scope.profile.revision},{"credential_revision",scope.credential_revision},{"server_id",scope.grant.server_id},{"protocol_version",scope.grant.protocol_version},{"scope_id",scope.scope_id},{"backend_generation",context->bindings.backend_generation()},{"command_routing",RemoteConnectionAuthentication::commands_available(scope)}};}
nlohmann::json remote_request_value(const RemoteCommandRecord& record){const auto state=record.state==RemoteCommandState::prepared?"prepared":record.state==RemoteCommandState::unknown?"unknown":record.state==RemoteCommandState::admitted?"admitted":"rejected";return {{"request_id",record.intent.request_id},{"operation",remote_command_operation(record.intent)},{"state",state},{"revision",record.revision},{"resource_id",record.resource_id},{"resource_revision",record.resource_revision}};}
struct RemoteRunSnapshotApi {
 std::shared_ptr<ApiContext> context;RemoteCapturedScope scope;RemoteSnapshotBase base;std::string generation;
 RemoteRunSnapshotApi()=default;RemoteRunSnapshotApi(std::shared_ptr<ApiContext> owner,RemoteCapturedScope captured,RemoteSnapshotBase baseline,std::string epoch):context(std::move(owner)),scope(std::move(captured)),base(std::move(baseline)),generation(std::move(epoch)){}
 static std::int64_t revision(const X::Value& value,bool zero=false){if(!value.IsInt64()||value.ToInt64()<(zero?0:1)||value.ToInt64()>=9007199254740991LL)throw std::invalid_argument("Invalid snapshot revision");return value.ToInt64();}
 void check(){if(!context)throw RunUnavailable("Captured snapshot unavailable");if(context->bindings.backend_generation()!=generation)throw Conflict("Captured snapshot backend generation changed");}
 nlohmann::json identity(){const auto value=remote_scope_identity(context,scope);if(value.at("backend_generation")!=generation)throw Conflict("Captured snapshot backend generation changed");return value;}
 X::Value result(const RemoteSnapshotAssembly& state){auto value=remote_snapshot_values::assembly(state,generation);value["binding"]=identity();return sdk_values::to_value(Host(),value);}
 X::Value Open(){return authentication_call([&]{if(!context)throw RunUnavailable("Captured snapshot unavailable");auto life=context->enter();auto admission=context->admit();check();const auto& c=base.consumer;const auto current=context->authentication.capture_run_snapshot(scope,c.id,c.initial.session_id,c.initial.run_id,base.checkpoint_revision);if(current.accepted!=base.accepted)throw Conflict("Captured snapshot baseline changed");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity()},{"consumer_id",c.id},{"checkpoint_revision",base.checkpoint_revision},{"accepted",remote_event_values::cursor(base.accepted,generation)}});});}
 X::Value Read(X::Value id,X::Value expected){return authentication_call([&]{if(!context)throw RunUnavailable("Captured snapshot unavailable");const auto expected_revision=revision(expected,true);std::optional<std::string> snapshot;if(!id.IsNone()){if(!id.IsString())throw std::invalid_argument("Invalid snapshot identity");snapshot=id.ToString();}auto life=context->enter();auto admission=context->admit();check();return result(context->authentication.read_run_snapshot_assembly(scope,base,snapshot,expected_revision,std::chrono::seconds(15)));});}
 X::Value Observe(std::string id){return authentication_call([&]{if(!context)throw RunUnavailable("Captured snapshot unavailable");auto life=context->enter();auto admission=context->admit();check();return result(context->authentication.observe_run_snapshot(scope,base,id));});}
 X::Value Reset(std::string id,X::Value expected,std::string digest){return authentication_call([&]{if(!context)throw RunUnavailable("Captured snapshot unavailable");const auto expected_revision=revision(expected);auto life=context->enter();auto admission=context->admit();check();const auto state=context->authentication.reset_run_snapshot(scope,base,id,expected_revision,digest);if(!state.snapshot_reset)throw TransportError("Missing snapshot reset receipt");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity()},{"checkpoint",remote_event_values::checkpoint(state,generation)},{"snapshot_reset",remote_snapshot_values::reset(*state.snapshot_reset)}});});}
 BEGIN_PACKAGE(RemoteRunSnapshotApi) APISET().AddFunc<0>("Open",&RemoteRunSnapshotApi::Open);APISET().AddFunc<2>("Read",&RemoteRunSnapshotApi::Read);APISET().AddFunc<1>("Observe",&RemoteRunSnapshotApi::Observe);APISET().AddFunc<3>("Reset",&RemoteRunSnapshotApi::Reset); END_PACKAGE
};
struct RemoteEventConsumerApi {
 std::shared_ptr<ApiContext> context;RemoteCapturedScope scope;std::string session,run,id;
 RemoteEventConsumerApi()=default;RemoteEventConsumerApi(std::shared_ptr<ApiContext> owner,RemoteCapturedScope captured,std::string session_id,std::string run_id,std::string consumer_id):context(std::move(owner)),scope(std::move(captured)),session(std::move(session_id)),run(std::move(run_id)),id(std::move(consumer_id)){}
 X::Value result(const RemoteEventCheckpoint& checkpoint,const std::string& generation){const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");auto value=remote_event_values::checkpoint(checkpoint,generation);value["binding"]=identity;return sdk_values::to_value(Host(),value);}
 static std::int64_t revision(const X::Value& value){if(!value.IsInt64()||value.ToInt64()<1||value.ToInt64()>=9007199254740991LL)throw std::invalid_argument("Invalid remote checkpoint revision");return value.ToInt64();}
 X::Value Open(){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();return result(context->authentication.open_run_event_consumer(scope,id,session,run),generation);});}
 X::Value Read(X::Value expected){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");const auto expected_revision=revision(expected);auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();return result(context->authentication.read_run_event_consumer(scope,id,session,run,expected_revision,std::chrono::seconds(15)),generation);});}
 X::Value Accept(X::Value expected,X::Value after){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");const auto expected_revision=revision(expected);auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto cursor=remote_event_values::cursor(sdk_values::from_value(after),generation);return result(context->authentication.accept_run_event_consumer(scope,id,session,run,expected_revision,cursor),generation);});}
 X::Value Snapshot(X::Value expected);
 X::Value ResumeSnapshot(std::string snapshot);
 BEGIN_PACKAGE(RemoteEventConsumerApi) APISET().AddFunc<0>("Open",&RemoteEventConsumerApi::Open);APISET().AddFunc<1>("Read",&RemoteEventConsumerApi::Read);APISET().AddFunc<2>("Accept",&RemoteEventConsumerApi::Accept);APISET().AddFunc<1>("Snapshot",&RemoteEventConsumerApi::Snapshot);APISET().AddFunc<1>("ResumeSnapshot",&RemoteEventConsumerApi::ResumeSnapshot); END_PACKAGE
};
struct RemoteScopeEventsApi {
 std::shared_ptr<ApiContext> context;RemoteCapturedScope scope;std::string session,run;
 RemoteScopeEventsApi()=default;
 RemoteScopeEventsApi(std::shared_ptr<ApiContext> owner,RemoteCapturedScope captured,std::string session_id,std::string run_id):context(std::move(owner)),scope(std::move(captured)),session(std::move(session_id)),run(std::move(run_id)){}
 X::Value Cursor(){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto cursor=context->authentication.run_event_cursor(scope,session,run);if(context->bindings.backend_generation()!=generation)throw Conflict("Captured remote backend generation changed");return sdk_values::to_value(Host(),remote_event_values::cursor(cursor,generation));});}
 X::Value Read(X::Value after){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto cursor=remote_event_values::cursor(sdk_values::from_value(after),generation);const auto page=context->authentication.read_run_events(scope,session,run,cursor,std::chrono::seconds(15));const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");auto value=remote_event_values::page(page,generation);value["binding"]=identity;return sdk_values::to_value(Host(),value);});}
 X::Value Consumer(std::string id);
 BEGIN_PACKAGE(RemoteScopeEventsApi) APISET().AddFunc<0>("Cursor",&RemoteScopeEventsApi::Cursor);APISET().AddFunc<1>("Read",&RemoteScopeEventsApi::Read);APISET().AddFunc<1>("Consumer",&RemoteScopeEventsApi::Consumer); END_PACKAGE
};
struct RemoteScopeSessionsApi {
 std::shared_ptr<ApiContext> context;RemoteCapturedScope scope;
 RemoteScopeSessionsApi()=default;RemoteScopeSessionsApi(std::shared_ptr<ApiContext> owner,RemoteCapturedScope captured):context(std::move(owner)),scope(std::move(captured)){}
 X::Value Open(std::string id){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto session=context->authentication.read_session(scope,id,std::chrono::seconds(15));const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity},{"session",{{"id",session.id},{"title",session.title},{"revision",session.revision}}}});});}
 X::Value Create(std::string request_id,std::string title){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto record=context->authentication.create_session(scope,request_id,title,std::chrono::seconds(15));const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity},{"request",remote_request_value(record)}});});}
 BEGIN_PACKAGE(RemoteScopeSessionsApi) APISET().AddFunc<1>("Open",&RemoteScopeSessionsApi::Open);APISET().AddFunc<2>("Create",&RemoteScopeSessionsApi::Create); END_PACKAGE
};
struct RemoteScopeRunsApi {
 std::shared_ptr<ApiContext> context;RemoteCapturedScope scope;
 RemoteScopeRunsApi()=default;RemoteScopeRunsApi(std::shared_ptr<ApiContext> owner,RemoteCapturedScope captured):context(std::move(owner)),scope(std::move(captured)){}
 X::Value Open(std::string session,std::string id){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto run=context->authentication.read_run(scope,session,id,std::chrono::seconds(15));const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity},{"run",{{"id",run.id},{"session_id",run.session_id},{"root_id",run.root_id},{"state",run.state},{"revision",run.revision}}}});});}
 X::Value Submit(std::string request_id,std::string session,X::Value expected_revision,std::string prompt){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");if(!expected_revision.IsInt64()||expected_revision.ToInt64()<1||expected_revision.ToInt64()>9007199254740991LL)throw std::invalid_argument("Invalid expected remote session revision");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto record=context->authentication.submit_run(scope,request_id,{session,prompt,expected_revision.ToInt64()},std::chrono::seconds(15));const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity},{"request",remote_request_value(record)}});});}
 X::Value Cancel(std::string request_id,std::string session,std::string run,X::Value expected_revision){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");if(!expected_revision.IsInt64()||expected_revision.ToInt64()<1||expected_revision.ToInt64()>9007199254740991LL)throw std::invalid_argument("Invalid expected remote run revision");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto record=context->authentication.cancel_run(scope,request_id,{session,run,expected_revision.ToInt64()},std::chrono::seconds(15));const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity},{"request",remote_request_value(record)}});});}
 BEGIN_PACKAGE(RemoteScopeRunsApi) APISET().AddFunc<2>("Open",&RemoteScopeRunsApi::Open);APISET().AddFunc<4>("Submit",&RemoteScopeRunsApi::Submit);APISET().AddFunc<4>("Cancel",&RemoteScopeRunsApi::Cancel); END_PACKAGE
};
struct RemoteScopeRequestsApi {
 std::shared_ptr<ApiContext> context;RemoteCapturedScope scope;
 RemoteScopeRequestsApi()=default;RemoteScopeRequestsApi(std::shared_ptr<ApiContext> owner,RemoteCapturedScope captured):context(std::move(owner)),scope(std::move(captured)){}
 X::Value observe(const std::string& id,bool reconcile){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto record=reconcile?context->authentication.reconcile_command(scope,id,std::chrono::seconds(15)):context->authentication.observe_command(scope,id);const auto identity=remote_scope_identity(context,scope);if(identity.at("backend_generation")!=generation)throw Conflict("Captured remote backend generation changed");return sdk_values::to_value(Host(),nlohmann::json{{"binding",identity},{"request",remote_request_value(record)}});});}
 X::Value Open(std::string id){return observe(id,false);}X::Value Reconcile(std::string id){return observe(id,true);}
 BEGIN_PACKAGE(RemoteScopeRequestsApi) APISET().AddFunc<1>("Open",&RemoteScopeRequestsApi::Open);APISET().AddFunc<1>("Reconcile",&RemoteScopeRequestsApi::Reconcile); END_PACKAGE
};
struct RemoteScopeApi {
 std::shared_ptr<ApiContext> context;RemoteCapturedScope scope;
 RemoteScopeApi()=default;RemoteScopeApi(std::shared_ptr<ApiContext> owner,RemoteCapturedScope captured):context(std::move(owner)),scope(std::move(captured)){}
 X::Value Identity(){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();context->authentication.validate_scope(scope);return sdk_values::to_value(Host(),remote_scope_identity(context,scope));});}
 X::Value Sessions();X::Value Requests();X::Value Runs();X::Value RunEvents(std::string session,std::string run);
 BEGIN_PACKAGE(RemoteScopeApi) APISET().AddFunc<0>("Identity",&RemoteScopeApi::Identity);APISET().AddFunc<0>("Sessions",&RemoteScopeApi::Sessions);APISET().AddFunc<0>("Requests",&RemoteScopeApi::Requests);APISET().AddFunc<0>("Runs",&RemoteScopeApi::Runs);APISET().AddFunc<2>("RunEvents",&RemoteScopeApi::RunEvents); END_PACKAGE
};
struct RemoteConnectionObjects {BEGIN_PACKAGE(RemoteConnectionObjects) APISET().AddClass<0,RemoteScopeApi>("Binding");APISET().AddClass<0,RemoteScopeSessionsApi>("Sessions");APISET().AddClass<0,RemoteScopeRequestsApi>("Requests");APISET().AddClass<0,RemoteScopeRunsApi>("Runs");APISET().AddClass<0,RemoteScopeEventsApi>("Events");APISET().AddClass<0,RemoteEventConsumerApi>("Consumer");APISET().AddClass<0,RemoteRunSnapshotApi>("Snapshot"); END_PACKAGE};
RemoteConnectionObjects& remote_connection_objects(){static auto value=[] {auto owner=std::make_shared<RemoteConnectionObjects>();retain_xmind_ipc_service(owner);(void)xmind_ipc_runtime().RegisterPackage("_xmind_remote_connection_objects",*owner);return owner;}();return *value;}
X::Value RemoteEventConsumerApi::ResumeSnapshot(std::string snapshot){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto base=context->authentication.reopen_run_snapshot(scope,id,session,run,snapshot);if(context->bindings.backend_generation()!=generation)throw Conflict("Captured snapshot backend generation changed");return remote_connection_objects().__xlang3_package_->CreateInstance("Snapshot",std::make_shared<RemoteRunSnapshotApi>(context,scope,base,generation));});}
X::Value RemoteEventConsumerApi::Snapshot(X::Value expected){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");const auto checkpoint_revision=revision(expected);auto life=context->enter();auto admission=context->admit();const auto generation=context->bindings.backend_generation();const auto base=context->authentication.capture_run_snapshot(scope,id,session,run,checkpoint_revision);if(context->bindings.backend_generation()!=generation)throw Conflict("Captured snapshot backend generation changed");return remote_connection_objects().__xlang3_package_->CreateInstance("Snapshot",std::make_shared<RemoteRunSnapshotApi>(context,scope,base,generation));});}
X::Value RemoteScopeEventsApi::Consumer(std::string id){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();(void)context->bindings.backend_generation();(void)context->authentication.open_run_event_consumer(scope,id,session,run);return remote_connection_objects().__xlang3_package_->CreateInstance("Consumer",std::make_shared<RemoteEventConsumerApi>(context,scope,session,run,std::move(id)));});}
X::Value RemoteScopeApi::Sessions(){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();(void)context->bindings.backend_generation();context->authentication.validate_scope(scope);return remote_connection_objects().__xlang3_package_->CreateInstance("Sessions",std::make_shared<RemoteScopeSessionsApi>(context,scope));});}
X::Value RemoteScopeApi::Requests(){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();(void)context->bindings.backend_generation();context->authentication.validate_scope(scope);return remote_connection_objects().__xlang3_package_->CreateInstance("Requests",std::make_shared<RemoteScopeRequestsApi>(context,scope));});}
X::Value RemoteScopeApi::Runs(){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();(void)context->bindings.backend_generation();context->authentication.validate_scope(scope);return remote_connection_objects().__xlang3_package_->CreateInstance("Runs",std::make_shared<RemoteScopeRunsApi>(context,scope));});}
X::Value RemoteScopeApi::RunEvents(std::string session,std::string run){return authentication_call([&]{if(!context)throw RunUnavailable("Captured remote connection unavailable");auto life=context->enter();auto admission=context->admit();(void)context->bindings.backend_generation();(void)context->authentication.run_event_cursor(scope,session,run);return remote_connection_objects().__xlang3_package_->CreateInstance("Events",std::make_shared<RemoteScopeEventsApi>(context,scope,std::move(session),std::move(run)));});}
struct ConnectionsApi {
    std::shared_ptr<ApiContext> context;
    ConnectionsApi(RootApi*,std::string token);
    X::Value value(const ConnectionProfileCatalog& catalog){
        auto profiles=X::Value::List(Host());
        for(const auto& profile:catalog.profiles){const bool local=profile.kind==ConnectionKind::local;auto entry=X::Value::Dict(Host());
            set(entry,"id",X::Value::String(Host(),profile.id));set(entry,"name",X::Value::String(Host(),profile.name));set(entry,"kind",X::Value::String(Host(),local?"local":"nexus"));set(entry,"origin",X::Value::String(Host(),profile.origin));set(entry,"revision",X::Value(profile.revision));set(entry,"status",X::Value::String(Host(),local?"connected":"not_connected"));set(entry,"command_routing",X::Value(local));set(entry,"authenticated",X::Value(local));if(!profiles.Append(entry))throw Conflict("Cannot construct connection catalog");
        }
        auto result=X::Value::Dict(Host());set(result,"revision",X::Value(catalog.revision));set(result,"active_id",X::Value::String(Host(),catalog.active_id));set(result,"profiles",profiles);return result;
    }
    X::Value Open(std::string id,std::int64_t revision){return api_call([&]{auto life=context->enter();return connection_objects().__xlang3_package_->CreateInstance("Binding",std::make_shared<BoundConnectionApi>(context->bindings.open(id,revision)));});}
    X::Value OpenScope(std::string id,std::int64_t revision,std::string scope){return authentication_call([&]{auto life=context->enter();auto admission=context->admit();(void)context->bindings.backend_generation();auto captured=context->authentication.open_scope(id,revision,scope);return remote_connection_objects().__xlang3_package_->CreateInstance("Binding",std::make_shared<RemoteScopeApi>(context,std::move(captured)));});}
    X::Value List(){return api_call([&]{auto life=context->enter();auto admission=context->admit();return value(context->connections.load_or_initialize());});}
    X::Value Save(X::Value profiles,std::int64_t revision){return api_call([&]{auto life=context->enter();auto admission=context->admit();if(!profiles.IsList()||profiles.Size()>32)throw std::invalid_argument("Connection profiles require a bounded list");return value(context->connections.apply(nlohmann::json{{"profiles",sdk_values::from_value(profiles)}}.dump(),revision));});}
    X::Value Select(std::string id,std::int64_t revision){return api_call([&]{auto life=context->enter();auto admission=context->admit();return value(context->connections.select(id,revision));});}
    X::Value Capabilities(){return api_call([&]{auto life=context->enter();auto admission=context->admit();auto result=X::Value::Dict(Host());set(result,"remote_authentication",X::Value(1));set(result,"remote_authentication_status",X::Value(1));set(result,"remote_authorized_scopes",X::Value(1));set(result,"remote_scoped_session_read",X::Value(1));set(result,"remote_scoped_session_create",X::Value(1));set(result,"remote_request_receipts",X::Value(1));set(result,"remote_scoped_run_read",X::Value(1));set(result,"remote_scoped_run_submit",X::Value(1));set(result,"remote_scoped_run_cancel",X::Value(1));set(result,"remote_scoped_run_events",X::Value(1));set(result,"remote_event_consumers",X::Value(1));set(result,"remote_run_snapshots",X::Value(1));return result;});}
    X::Value Authentication(std::string id,std::int64_t revision){return authentication_call([&]{auto life=context->enter();auto admission=context->admit();const auto status=context->authentication.inspect(id,revision);auto result=X::Value::Dict(Host());set(result,"connection_id",X::Value::String(Host(),status.connection_id));set(result,"profile_revision",X::Value(status.profile_revision));set(result,"credential_revision",X::Value(status.credential_revision));set(result,"state",X::Value::String(Host(),status.state));set(result,"server_id",status.server_id?X::Value::String(Host(),*status.server_id):X::Value(nullptr));set(result,"protocol_version",status.protocol_version?X::Value(*status.protocol_version):X::Value(nullptr));set(result,"expires_at",status.expires_at?X::Value(*status.expires_at):X::Value(nullptr));set(result,"command_routing",X::Value(false));return result;});}
    X::Value AuthorizedScopes(std::string id,std::int64_t revision){return authentication_call([&]{
        auto life=context->enter();auto admission=context->admit();const auto status=context->authentication.inspect(id,revision);
        auto scopes=X::Value::List(Host());for(const auto& scope:status.authorized_scopes){auto entry=X::Value::Dict(Host());auto actions=X::Value::List(Host());for(const auto& action:scope.actions)if(!actions.Append(X::Value::String(Host(),action)))throw Conflict("Cannot construct authorized scope actions");set(entry,"id",X::Value::String(Host(),scope.id));set(entry,"actions",actions);if(!scopes.Append(entry))throw Conflict("Cannot construct authorized scopes");}
        auto result=X::Value::Dict(Host());set(result,"connection_id",X::Value::String(Host(),status.connection_id));set(result,"profile_revision",X::Value(status.profile_revision));set(result,"credential_revision",X::Value(status.credential_revision));set(result,"state",X::Value::String(Host(),status.state));set(result,"server_id",status.server_id?X::Value::String(Host(),*status.server_id):X::Value(nullptr));set(result,"protocol_version",status.protocol_version?X::Value(*status.protocol_version):X::Value(nullptr));set(result,"expires_at",status.expires_at?X::Value(*status.expires_at):X::Value(nullptr));set(result,"scopes",scopes);set(result,"command_routing",X::Value(false));return result;
    });}
    X::Value Authenticate(std::string id,std::int64_t revision,X::Value request){return authentication_call([&]{
        auto life=context->enter();auto admission=context->admit();if(!request.IsDict()||request.Size()<2||request.Size()>3)throw std::invalid_argument("Invalid authentication fields");
        for(std::uint64_t i=0;i<request.Size();++i){X::Value key,field;if(!request.DictEntry(i,key,field)||!key.IsString())throw std::invalid_argument("Invalid authentication fields");const auto name=key.ToString();if(name!="credential"&&name!="expected_credential_revision"&&name!="timeout_ms")throw std::invalid_argument("Invalid authentication fields");}
        const auto integer=[](const X::Value& field){if(field.raw().tag==X3_TAG_BOOL||(!field.IsInt64()&&!field.IsUInt64())||(field.IsUInt64()&&field.ToUInt64()>INT64_MAX))throw std::invalid_argument("Invalid authentication revision or timeout");return field.ToInt64();};
        const auto expected=integer(request["expected_credential_revision"]);const auto timeout=request.Size()==3?integer(request["timeout_ms"]):15000;const auto field=request["credential"];if(!field.IsString())throw std::invalid_argument("Invalid remote credential");
        struct SecretText{std::string value;~SecretText(){volatile char* data=value.data();for(std::size_t i=0;i<value.size();++i)data[i]=0;}} plaintext{field.ToString()};
        if(plaintext.value.empty()||plaintext.value.size()>8192)throw std::invalid_argument("Invalid remote credential");SecretBytes credential({reinterpret_cast<const std::uint8_t*>(plaintext.value.data()),plaintext.value.size()});
        const auto receipt=context->authentication.authenticate(id,revision,expected,credential,std::chrono::milliseconds(timeout));auto result=X::Value::Dict(Host());set(result,"connection_id",X::Value::String(Host(),receipt.connection_id));set(result,"server_id",X::Value::String(Host(),receipt.server_id));set(result,"profile_revision",X::Value(receipt.profile_revision));set(result,"credential_revision",X::Value(receipt.credential_revision));set(result,"protocol_version",X::Value(receipt.protocol_version));set(result,"expires_at",X::Value(receipt.expires_at));set(result,"command_routing",X::Value(false));return result;
    });}
    BEGIN_PACKAGE(ConnectionsApi)
        APISET().AddFunc<3>("OpenScope",&ConnectionsApi::OpenScope);
        APISET().AddFunc<2>("AuthorizedScopes",&ConnectionsApi::AuthorizedScopes);
        APISET().AddFunc<2>("Authentication",&ConnectionsApi::Authentication);
        APISET().AddFunc<0>("Capabilities",&ConnectionsApi::Capabilities);
        APISET().AddFunc<3>("Authenticate",&ConnectionsApi::Authenticate);
        APISET().AddFunc<2>("Open",&ConnectionsApi::Open);
        APISET().AddFunc<0>("List",&ConnectionsApi::List);
        APISET().AddFunc<2>("Save",&ConnectionsApi::Save);
        APISET().AddFunc<2>("Select",&ConnectionsApi::Select);
    END_PACKAGE
};
#endif
struct WorkspacesApi {
    std::shared_ptr<ApiContext> context;
    WorkspacesApi(RootApi*,std::string token);
    static nlohmann::json encode(const WorkspaceGroupRecord& group){
        auto folders=nlohmann::json::array();
        for(const auto& folder:group.folders)
            folders.push_back({{"folder_id",folder.folder_id},{"name",folder.name},{"root",folder.root},{"ordinal",folder.ordinal}});
        return {{"workspace_id",group.workspace_id},{"name",group.name},{"revision",group.revision},
                {"primary_folder_id",group.primary_folder_id},{"folders",std::move(folders)}};
    }
    std::int64_t ApiVersion(){
        auto life=context->enter();
        if(!context->workspaces.info)throw RunUnavailable("Workspace registry unavailable");
        return 1;
    }
    X::Value catalogue(const std::vector<WorkspaceGroupRecord>& groups){
        auto entries=nlohmann::json::array();
        for(const auto& group:groups){
            if(group.folders.empty())throw Conflict("Missing workspace primary folder");
            entries.push_back({{"workspace_id",group.workspace_id},{"name",group.name},{"root",group.folders.front().root}});
        }
        return sdk_values::to_value(Host(),nlohmann::json{{"workspaces",std::move(entries)}});
    }
    X::Value List(){return api_call([&]{
        auto life=context->enter();
        if(!context->workspaces.list)throw RunUnavailable("Workspace registry unavailable");
        return catalogue(context->workspaces.list());
    });}
    X::Value Resolve(std::string folder){return api_call([&]{
        auto life=context->enter();
        if(!context->workspaces.resolve)throw RunUnavailable("Workspace resolver unavailable");
        return catalogue(context->workspaces.resolve(folder));
    });}
    X::Value Info(){return api_call([&]{
        auto life=context->enter();
        if(!context->workspaces.info)throw RunUnavailable("Workspace registry unavailable");
        return sdk_values::to_value(Host(),encode(context->workspaces.info()));
    });}
    X::Value InfoFor(std::string folder){return api_call([&]{
        auto life=context->enter();
        if(!context->workspaces.resolve)throw RunUnavailable("Workspace resolver unavailable");
        for(const auto& group:context->workspaces.resolve(folder))
            if(!group.folders.empty()&&group.folders.front().root==folder)
                return sdk_values::to_value(Host(),encode(group));
        return sdk_values::to_value(Host(),nlohmann::json{{"error","No registered workspace at the selected root"}});
    });}
    X::Value AddFolder(std::string folder){return api_call([&]{
        auto life=context->enter();auto admission=context->admit();
        if(!context->workspaces.add_folder)throw RunUnavailable("Workspace registry unavailable");
        try{return sdk_values::to_value(Host(),encode(context->workspaces.add_folder(folder)));}
        catch(const std::invalid_argument& error){
            return sdk_values::to_value(Host(),nlohmann::json{{"error",error.what()}});
        }
    });}
    BEGIN_PACKAGE(WorkspacesApi)
        APISET().AddFunc<0>("ApiVersion",&WorkspacesApi::ApiVersion);
        APISET().AddFunc<0>("List",&WorkspacesApi::List);
        APISET().AddFunc<1>("Resolve",&WorkspacesApi::Resolve);
        APISET().AddFunc<0>("Info",&WorkspacesApi::Info);
        APISET().AddFunc<1>("InfoFor",&WorkspacesApi::InfoFor);
        APISET().AddFunc<1>("AddFolder",&WorkspacesApi::AddFolder);
    END_PACKAGE
};
struct RootApi {
    std::mutex binding;
    std::vector<std::shared_ptr<ApiContext>> contexts;
    std::shared_ptr<ApiContext> capture(const std::string& token){
        std::lock_guard lock(binding);
        for(const auto& candidate:contexts)
            if(candidate->accepts(token))return candidate;
        throw std::runtime_error("unauthorized");
    }
    BEGIN_PACKAGE(RootApi)
        APISET().AddClass<0,HostApi,RootApi>("Host");
#if defined(_WIN32)
        APISET().AddClass<0,PythonToolsApi>("PythonTools");
        APISET().AddClass<0,SchemasApi>("Schemas");
        APISET().AddClass<0,NativeWorkersApi>("Workers");
        APISET().AddClass<0,NativeExecutionsApi>("Executions");
        APISET().AddClass<0,NativeWorkerLinksApi>("WorkerLinks");
        APISET().AddClass<0,NativePlanningApi>("Planning");
        APISET().AddClass<1,ConnectionsApi,RootApi>("Connections");
#endif
        APISET().AddClass<1,WebRequestsApi,RootApi>("WebRequests");
        APISET().AddClass<1,WorkspacesApi,RootApi>("Workspaces");
        APISET().AddClass<1,SessionsApi,RootApi>("Sessions");
        APISET().AddClass<1,RunsApi,RootApi>("Runs");
    END_PACKAGE
};
#if defined(_WIN32)
ConnectionsApi::ConnectionsApi(RootApi* root,std::string token):context(root->capture(token)){}
#endif
WorkspacesApi::WorkspacesApi(RootApi* root,std::string token):context(root->capture(token)){}
WebRequestsApi::WebRequestsApi(RootApi* root,std::string token):context(root->capture(token)){}
SessionsApi::SessionsApi(RootApi* root,std::string token):context(root->capture(token)){}
RunsApi::RunsApi(RootApi* root,std::string token):context(root->capture(token)){}
RootApi& api_root(){
    static auto root=[] {auto value=std::make_shared<RootApi>();auto& runtime=xmind_ipc_runtime();retain_xmind_ipc_service(value);auto package=runtime.RegisterPackage("xmind",*value);runtime.RegisterRemoteObject("xmind",package);(void)xmind_ipc_port();return value;}();return *root;
}
}
void ensure_xmind_ipc_api(){(void)api_root();}
struct XMindIpcServer::Impl {
    RootApi& root;
    std::shared_ptr<ApiContext> context;
    std::string endpoint;
    Impl(PersistenceService& store,RunExecutor* executor,const std::string& token,BackendOwnerControl* owner):root(api_root()){
        validate_local_auth_token(token);endpoint="lrpc:"+std::to_string(xmind_ipc_port());
        std::lock_guard lock(root.binding);
        for(const auto& existing:root.contexts)
            if(&existing->store==&store||existing->accepts(token))throw Conflict("Workspace already has an active owner");
        context=std::make_shared<ApiContext>(store,executor,token,owner);
#if defined(_WIN32)
        context->bindings.start();
#endif
        root.contexts.push_back(context);
    }
    ~Impl(){
        context->drain_web_replies();
        {std::unique_lock lock(context->lifetime);context->active=false;}
#if defined(_WIN32)
        context->bindings.close();
#endif
        std::lock_guard lock(root.binding);std::erase(root.contexts,context);
    }
};
XMindIpcServer::XMindIpcServer(PersistenceService& store,RunExecutor* executor,const std::string& token,BackendOwnerControl* owner):impl_(std::make_unique<Impl>(store,executor,token,owner)){}
XMindIpcServer::~XMindIpcServer()=default;
#if defined(_WIN32)
LocalConnectionBindings& XMindIpcServer::connection_bindings()noexcept{return impl_->context->bindings;}
#endif
const std::string& XMindIpcServer::endpoint()const noexcept{return impl_->endpoint;}
void XMindIpcServer::bind_workspaces(WorkspaceCommands commands){
    if(!commands.list||!commands.info||!commands.add_folder||!commands.resolve)throw std::invalid_argument("Incomplete workspace service");
    std::unique_lock lock(impl_->context->lifetime);
    if(impl_->context->workspaces.info)throw Conflict("Workspace binding already established");
    impl_->context->workspaces=std::move(commands);
}
void XMindIpcServer::bind_web_requests(std::function<void(httplib::Request&,httplib::Response&)> requests,int port,std::function<bool()> running){
    std::unique_lock lock(impl_->context->lifetime);impl_->context->web_requests=std::move(requests);impl_->context->web_port=port;impl_->context->web_running=std::move(running);
}
}

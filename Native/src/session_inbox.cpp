#include "agentflow/session_inbox.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/provider_setup.hpp"
#include "agentflow/provider_profile_setup.hpp"
#if defined(_WIN32)
#include "agentflow/backend_owner_control.hpp"
#endif
#include "prompt_file_values.hpp"
#include <atomic>
#include <condition_variable>
#include <map>
#include <mutex>
#include <shared_mutex>
#include <thread>
#include <random>
#include <sstream>
#include <iomanip>
#include <algorithm>
namespace agentflow {
namespace {using Json=nlohmann::json;
std::string new_id(){std::random_device random;std::ostringstream value;value<<std::hex<<std::setfill('0');for(int i=0;i<4;++i)value<<std::setw(8)<<random();return value.str();}
}
struct SessionInboxService::Impl {
    PersistenceService& persistence;RunExecutor* executor;BackendOwnerControl* owner_control;ProviderSetup* provider_setup;ProviderProfileSetup* provider_profiles;
    mutable std::shared_mutex lifetime;std::mutex closing;std::atomic<bool> stopping=false;
    struct QueuedSession {
        std::uint64_t generation=0;
        std::chrono::steady_clock::time_point retry_at{};
        std::string locked_input;
        std::chrono::seconds key_delay{0};
    };
    std::mutex queued_sessions_mutex;std::condition_variable_any queued_sessions_changed;std::map<std::string,QueuedSession> queued_sessions;std::jthread queued_session_dispatcher;
    Impl(PersistenceService& store,RunExecutor* execution,BackendOwnerControl* owner,ProviderSetup* setup,ProviderProfileSetup* profiles):persistence(store),executor(execution),owner_control(owner),provider_setup(setup?setup:dynamic_cast<ProviderSetup*>(execution)),provider_profiles(profiles?profiles:dynamic_cast<ProviderProfileSetup*>(execution)){}
    auto enter()const{std::shared_lock lock(lifetime);if(stopping)throw RunUnavailable("Inbox backend retired");return lock;}
    std::optional<std::shared_lock<std::shared_mutex>> admit()const{
#if defined(_WIN32)
        if(owner_control)return owner_control->admit();
#endif
        return {};
    }
    bool owner_admission_open()const{
#if defined(_WIN32)
        if(owner_control)return !owner_control->status().quiesced;
#endif
        return true;
    }
    void describe_holds(const std::string& session,std::vector<SessionInboxItem>& items){
        if(std::ranges::none_of(items,[](const auto& item){return item.state=="queued";}))return;
        std::optional<WorkspaceAdmission> target;
        std::string locked_input;
        {
            std::lock_guard lock(queued_sessions_mutex);
            const auto found=queued_sessions.find(session);
            if(found!=queued_sessions.end())locked_input=found->second.locked_input;
        }
        bool verified=false,held=false;
        try{target=current_workspace();verified=true;}catch(const std::exception&){}
        for(auto& item:items){
            if(item.state!="queued")continue;
            if(!verified || (!item.workspace_revision && target))item.hold_reason="workspace_unverified";
            else if(!Impl::matches(item,target))item.hold_reason="workspace_changed";
            else if(held)item.hold_reason="earlier_prompt";
            else if(item.hold_reason.empty() && item.id==locked_input)item.hold_reason="provider_key_unavailable";
            held=held || !item.hold_reason.empty();
        }
    }
    void enqueue_session_for_dispatch(const std::string& session,std::chrono::milliseconds delay=std::chrono::milliseconds::zero()){
        {std::lock_guard lock(queued_sessions_mutex);auto& entry=queued_sessions[session];if(!entry.locked_input.empty())return;++entry.generation;entry.retry_at=std::chrono::steady_clock::now()+delay;}
        queued_sessions_changed.notify_one();
    }
    std::optional<WorkspaceAdmission> current_workspace()const{
        if(!executor)return {};
        const auto metadata=executor->execution_workspace();
        if(!metadata.configured)return {};
        const auto membership=executor->workspace_membership_snapshot();
        if(membership.workspace_id!=metadata.workspace_id || membership.revision<1)
            throw Conflict("Cannot verify the queued prompt workspace");
        WorkspaceAdmission target{metadata.workspace_id,metadata.authority_id,membership.revision};
        validate_workspace_admission(target,metadata);
        return target;
    }
    static bool matches(const SessionInboxItem& item,const std::optional<WorkspaceAdmission>& target){
        if(!target)return item.workspace_id.empty() && item.workspace_revision==0;
        return item.workspace_id==target->workspace_id && item.workspace_revision==target->revision;
    }
    bool session_has_active_root(const std::string& session){
        const auto active=[](RunState state){return state==RunState::queued||state==RunState::running||state==RunState::paused;};
        const auto runs=persistence.runs(session).get();return std::any_of(runs.begin(),runs.end(),[&](const auto& run){return run.parent_id.empty()&&active(run.state);});
    }
    bool recover_queued_sessions(){
        try{
            // Recover only pending session IDs. A bad historical session or
            // a large claimed prompt must not prevent recovery of other work.
            const auto sessions=persistence.queued_session_ids().get();
            std::lock_guard lock(queued_sessions_mutex);
            for(const auto& id:sessions)queued_sessions.try_emplace(id);
            return true;
        }catch(const std::exception&){return false;}
    }
    void dispatch_queued_session(const std::string& session,std::uint64_t generation){
        // A transient lookup failure must not leave a due session spinning.
        std::string locked_input;
        try{
            auto life=enter();
            // A failing root marks its pending inputs held in the same
            // transaction. Read the queue after observing root state, so a
            // newly terminal root cannot release a pre-failure snapshot.
            const bool active=session_has_active_root(session);
            // A claimed, provably undispatched root keeps its original ID,
            // budget and place ahead of any subsequent queued messages.
            const auto recovery=active?persistence.recovering_input(session).get():std::optional<SessionInboxItem>{};
            const auto items=recovery?std::vector<SessionInboxItem>{}:persistence.session_inbox(session).get();
            const auto pending=std::find_if(items.begin(),items.end(),[](const auto& item){return item.state=="queued";});
            if(!recovery&&pending==items.end()){
                std::lock_guard lock(queued_sessions_mutex);const auto found=queued_sessions.find(session);if(found!=queued_sessions.end()&&found->second.generation==generation)queued_sessions.erase(found);return;
            }
            const auto* next=recovery?&*recovery:&*pending;
            if(!next->hold_reason.empty()){
                // Only cancellation can release this head. Do not poll the
                // provider, unlock credentials or submit a held prompt.
                std::lock_guard lock(queued_sessions_mutex);
                const auto found=queued_sessions.find(session);
                if(found!=queued_sessions.end()&&found->second.generation==generation)
                    found->second.retry_at=std::chrono::steady_clock::time_point::max();
                return;
            }
            if(active&&!recovery)throw RunBusy("Waiting for the active turn");
            auto admission=admit();
            if(stopping||!executor||!executor->healthy()||!executor->available()||!owner_admission_open())throw RunUnavailable("Queued session execution is not currently available");
            std::optional<ProviderProfileAdmission> profile;std::string model;
            if(executor->supports_profile_admission()){
                if(!provider_profiles)throw RunUnavailable("Queued session provider binding is unavailable");
                const auto state=provider_profiles->configuration();if(state.active.empty())throw RunUnavailable("Select a provider profile before queued input can run");
                profile=ProviderProfileAdmission{state.active,state.revision};
            }else if(provider_setup){
                const auto state=provider_setup->configuration();if(!state.configured)throw RunUnavailable("Configure a provider before queued input can run");model=state.model;
            }
            // Persist stable membership, then acquire the current generation's
            // authority only after matching that membership on recovery.
            const auto workspace=current_workspace();
            if(!matches(*next,workspace)){
                if(recovery)persistence.retire_recovering_input(next->run_id,false).get();
                throw Conflict("Queued prompt workspace changed");
            }
            std::vector<PromptFileAttachment> files;
            if(!next->files_json.empty()&&next->files_json!="[]"){
                if(!workspace)throw Conflict("Queued files require a workspace");
                files=prompt_input::prompt_file_attachments(Json{{"files",Json::parse(next->files_json)}});
            }
            try{
                executor->submit_queued(recovery?next->run_id:new_id(),session,next->content,model,next->id,workspace,profile,std::move(files));
            }catch(const ProviderKeyUnavailable&){
                locked_input=next->id;
            }catch(const ToolAccessDenied&){
                if(recovery)persistence.retire_recovering_input(next->run_id,false).get();
                throw;
            }catch(const ToolFileError&){
                if(recovery)persistence.retire_recovering_input(next->run_id,false).get();
                throw;
            }catch(const Conflict&){
                if(recovery)persistence.retire_recovering_input(next->run_id,false).get();
                throw;
            }catch(const std::invalid_argument&){
                if(recovery)persistence.retire_recovering_input(next->run_id,false).get();
                throw;
            }
        }catch(...){}
        std::lock_guard lock(queued_sessions_mutex);
        const auto found=queued_sessions.find(session);
        if(found==queued_sessions.end()||found->second.generation!=generation)return;
        auto& pending=found->second;
        using namespace std::chrono;
        if(locked_input.empty()){
            pending.key_delay=seconds(0);
            pending.retry_at=steady_clock::now()+milliseconds(500);
        }else{
            pending.key_delay=pending.locked_input==locked_input
                ?std::min(seconds(30),pending.key_delay*2):seconds(5);
            pending.retry_at=steady_clock::now()+pending.key_delay;
        }
        pending.locked_input=std::move(locked_input);
    }
    void start_queued_session_dispatcher(){
        if(!executor||queued_session_dispatcher.joinable())return;
        queued_session_dispatcher=std::jthread([this](std::stop_token stop){
            bool recovered=false;
            auto retry=std::chrono::steady_clock::time_point{};
            while(!stop.stop_requested()){
                if(!recovered&&std::chrono::steady_clock::now()>=retry){
                    recovered=recover_queued_sessions();
                    retry=std::chrono::steady_clock::now()+std::chrono::seconds(1);
                }
                std::vector<std::pair<std::string,std::uint64_t>> due;
                {
                    std::unique_lock lock(queued_sessions_mutex);
                    queued_sessions_changed.wait_for(lock,stop,std::chrono::milliseconds(500),[&]{
                        const auto now=std::chrono::steady_clock::now();return std::any_of(queued_sessions.begin(),queued_sessions.end(),[&](const auto& value){return value.second.retry_at<=now;});
                    });
                    if(stop.stop_requested())return;
                    const auto now=std::chrono::steady_clock::now();for(const auto& [session,pending]:queued_sessions)if(pending.retry_at<=now)due.emplace_back(session,pending.generation);
                }
                for(const auto& [session,generation]:due){if(stop.stop_requested())return;dispatch_queued_session(session,generation);}
            }
        });
    }
    void stop_queued_session_dispatcher(){
        if(!queued_session_dispatcher.joinable())return;queued_session_dispatcher.request_stop();queued_sessions_changed.notify_all();queued_session_dispatcher.join();
    }
    void start(){std::lock_guard serialize(closing);if(stopping)throw RunUnavailable("Inbox backend retired");start_queued_session_dispatcher();}
    void close(){std::lock_guard serialize(closing);{std::unique_lock lock(lifetime);if(stopping.exchange(true))return;}stop_queued_session_dispatcher();}
};
SessionInboxService::SessionInboxService(PersistenceService& store,RunExecutor* execution,BackendOwnerControl* owner,ProviderSetup* setup,ProviderProfileSetup* profiles):impl_(std::make_unique<Impl>(store,execution,owner,setup,profiles)){}
SessionInboxService::~SessionInboxService(){close();}
void SessionInboxService::start(){impl_->start();}
void SessionInboxService::close(){impl_->close();}
std::vector<SessionInboxItem> SessionInboxService::list(const std::string& session)const{
    auto life=impl_->enter();
    auto items=impl_->persistence.session_inbox(session).get();
    impl_->describe_holds(session,items);
    return items;
}
SessionInboxItem SessionInboxService::receipt(const std::string& session,const std::string& id)const{
    auto life=impl_->enter();
    auto items=impl_->persistence.inbox_receipt_context(session,id).get();
    if(items.back().state=="queued")impl_->describe_holds(session,items);
    return std::move(items.back());
}
SessionInboxItem SessionInboxService::enqueue(const std::string& session,SessionInboxRequest request){
    auto life=impl_->enter();auto admission=impl_->admit();auto files_json=Json::array();auto validation=Json::array();for(const auto& file:request.files)validation.push_back({{"path",file.path},{"folder_id",file.folder_id},{"name",file.name},{"description",file.description},{"mention",file.mention}});request.files=prompt_input::prompt_file_attachments(Json{{"files",validation}});
    if(!request.files.empty()&&(!request.workspace||request.workspace->revision<1))
        throw std::invalid_argument("Queued file attachments require observed workspace membership admission");
    const auto target=impl_->current_workspace();
    if(request.workspace){
        if(!target)throw RunUnavailable("Queued workspace admission requires an opened root");
        validate_workspace_admission(*request.workspace,{true,{},target->workspace_id,target->authority_id});
        if(request.workspace->revision && request.workspace->revision!=target->revision)
            throw Conflict("Workspace membership changed while queuing the prompt");
    }
    const auto workspace_id=target?target->workspace_id:std::string{};
    const auto revision=target?target->revision:0;
    for(const auto& file:request.files)files_json.push_back({{"path",file.path},{"folder_id",file.folder_id},{"name",file.name}});
    const auto saved=impl_->persistence.enqueue_session_input(request.id,session,request.content,files_json.dump(),workspace_id,revision).get();
    try{impl_->enqueue_session_for_dispatch(session,impl_->session_has_active_root(session)?std::chrono::milliseconds::zero():std::chrono::seconds(1));}catch(...){}return saved;
}
void SessionInboxService::cancel(const std::string& session,const std::string& id){
    auto life=impl_->enter();auto admission=impl_->admit();
    impl_->persistence.cancel_session_input(session,id).get();
    // Invalidate an in-flight observation of the cancelled head. A later
    // prompt, including a local command, need not wait out its retry delay.
    {
        std::lock_guard lock(impl_->queued_sessions_mutex);
        const auto found=impl_->queued_sessions.find(session);
        if(found==impl_->queued_sessions.end())return;
        auto& entry=found->second;
        if(!entry.locked_input.empty()&&entry.locked_input!=id)return;
        ++entry.generation;
        entry.locked_input.clear();
        entry.retry_at=std::chrono::steady_clock::now();
    }
    impl_->queued_sessions_changed.notify_one();
}
}

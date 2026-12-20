#include "agentflow/permission_waiter.hpp"
#include "agentflow/persistence_service.hpp"
#include "agentflow/xlang_sqlite.hpp"
#include <atomic>
#include <chrono>
#include <filesystem>
#include <iostream>
#include <random>
#include <thread>

using namespace agentflow;
using namespace std::chrono_literals;
namespace {
void require(bool value,const char* message) {if(!value) throw std::runtime_error(message);}
template<class Error,class Action> void rejects(Action action) {
    try {action();} catch(const Error&) {return;} throw std::runtime_error("Expected rejection did not occur");
}
std::int64_t expiry() {return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count()+600000;}
struct Directory {
    std::filesystem::path path=std::filesystem::temp_directory_path()/("xmind-permission-"+std::to_string(std::random_device{}()));
    Directory() {std::filesystem::create_directory(path);}
    ~Directory() {std::error_code ignored;std::filesystem::remove_all(path,ignored);}
};
struct WaitingTask {
    std::stop_source stop;
    std::future<Operation> result;
    WaitingTask(PermissionWaiter& waiter,std::string id,OperationSpec spec,std::function<bool()> bound={})
        :result(std::async(std::launch::async,[this,&waiter,id=std::move(id),spec=std::move(spec),bound=std::move(bound)]{return waiter.acquire(id,spec,expiry(),stop.get_token(),{},bound);})) {}
    ~WaitingTask() {stop.request_stop();if(result.valid()) result.wait();}
    Operation get() {return result.get();}
    std::future_status wait_for(std::chrono::milliseconds duration) {return result.wait_for(duration);}
};
void proposed(PersistenceService& store,const std::string& id) {
    const auto deadline=std::chrono::steady_clock::now()+5s;
    while(std::chrono::steady_clock::now()<deadline) {
        try {require(store.operation(id).get().state==OperationState::awaiting_approval,"Expected a durable pending proposal");return;}
        catch(const NotFound&) {std::this_thread::sleep_for(5ms);}
    }
    throw std::runtime_error("Permission proposal timed out");
}
}
int main(int argc,char** argv) {
    if(argc!=3) return 2;
    try {
        Directory directory;const auto database=(directory.path/"state.sqlite").string();
        const std::vector<std::string> roots{argv[1],argv[2]};
        PersistenceService store(database,roots);PermissionWaiter waiter(store);
        store.create_session("owner","owner").get();store.start_prompt_run("owner","owner",R"({"content":"permission contract"})").get();store.transition("owner",RunState::queued,RunState::running).get();
        OperationSpec spec{"owner",directory.path.string(),"controlled_effect",R"({"path":"fixture.txt"})"};
        std::stop_source already_cancelled;already_cancelled.request_stop();
        rejects<PermissionCancelled>([&]{waiter.acquire("never-proposed",spec,expiry(),already_cancelled.get_token());});
        rejects<NotFound>([&]{store.operation("never-proposed").get();});
        WaitingTask denied(waiter,"denied",spec);
        proposed(store,"denied");require(denied.wait_for(20ms)==std::future_status::timeout,"Waiting must not imply permission");
        rejects<PermissionRevoked>([&]{waiter.acquire("stale",spec,expiry(),{},{},[]{return false;});});
        rejects<NotFound>([&]{store.operation("stale").get();});
        std::atomic<bool> attached{true};
        WaitingTask revoked(waiter,"lost-tab",spec,[&]{return attached.load();});
        proposed(store,"lost-tab");attached=false;
        require(revoked.wait_for(2s)==std::future_status::ready,"Disconnect must end the wait without a decision");
        rejects<PermissionRevoked>([&]{revoked.get();});
        require(store.operation("lost-tab").get().state==OperationState::cancelled,"Stale permission must be retired");
        rejects<Conflict>([&]{store.decide_operation("lost-tab",OperationDecision::allow,"fixture-controller").get();});
        require(store.operation("denied").get().state==OperationState::awaiting_approval,"Unrelated approval must survive revocation");
        store.decide_operation("denied",OperationDecision::deny,"fixture-controller").get();
        rejects<PermissionDenied>([&]{denied.get();});
        require(store.operation("denied").get().state==OperationState::denied,"Denial must survive permission wait");
        WaitingTask allowed(waiter,"allowed",spec);
        proposed(store,"allowed");store.decide_operation("allowed",OperationDecision::allow,"fixture-controller").get();
        require(allowed.get().state==OperationState::executing,"Waiter must return a durably claimed exact approval");
        store.finish_operation("allowed",OperationState::failed,R"({"reason":"fixture_no_effect"})").get();
        WaitingTask cancelled(waiter,"cancelled",spec);
        proposed(store,"cancelled");cancelled.stop.request_stop();
        rejects<PermissionCancelled>([&]{cancelled.get();});
        require(store.operation("cancelled").get().state==OperationState::cancelled,"Wait cancellation must retire the pending permission");
        WaitingTask expired(waiter,"expired",spec);
        proposed(store,"expired");
        {XlangSqlite inject(database,roots);inject.execute("UPDATE operations SET expires_ms=1 WHERE id='expired'");}
        rejects<PermissionExpired>([&]{expired.get();});
        require(store.operation("expired").get().state==OperationState::expired,"Maintenance expiry must retire a pending permission");
        // Claim contention queues authorization only; no fixture tool is invoked.
        store.request_operation("occupant",spec,expiry()).get();store.decide_operation("occupant",OperationDecision::allow,"fixture-controller").get();store.claim_operation("occupant",spec).get();
        auto shared=spec;
        shared.resources={"process-profile:fixture"};
        WaitingTask queued(waiter,"waiting-workspace",shared);
        proposed(store,"waiting-workspace");store.decide_operation("waiting-workspace",OperationDecision::allow,"fixture-controller").get();
        require(queued.wait_for(150ms)==std::future_status::timeout,"Busy workspace must not return a second effect claim");
        attached=true;
        WaitingTask granted(waiter,"lost-grant",spec,[&]{return attached.load();});
        proposed(store,"lost-grant");store.decide_operation("lost-grant",OperationDecision::allow,"fixture-controller").get();
        require(store.operation("lost-grant").get().state==OperationState::ready,"Expected an unused grant");
        attached=false;
        require(granted.wait_for(2s)==std::future_status::ready,"Revocation must retire an unused grant under contention");
        rejects<PermissionRevoked>([&]{granted.get();});
        require(store.operation("lost-grant").get().state==OperationState::cancelled,"Unused grant survived revocation");
        require(store.operation("occupant").get().state==OperationState::executing,"Revocation changed an executing claim");
        store.finish_operation("occupant",OperationState::failed,R"({"reason":"fixture_no_effect"})").get();
        require(queued.get().state==OperationState::executing,"After verified occupancy ends the granted claim may proceed");
        // A busy resource is not a quarantine. Let the proposal open, then
        // make its workspace uncertain before the controller approves it.
        OperationSpec command{"owner",spec.workspace,"run_process",R"({"profile_id":"test"})"};
        WaitingTask race(waiter,"command-race",command);
        proposed(store,"command-race");
        OperationSpec edit{"owner",spec.workspace,"replace_file",R"({"path":"fixture.txt"})"};
        WaitingTask editing(waiter,"edit-race",edit);
        proposed(store,"edit-race");
        store.finish_operation("waiting-workspace",OperationState::uncertain,R"({"reason":"fixture_uncertainty"})").get();
        store.decide_operation("command-race",OperationDecision::allow,"fixture-controller").get();
        rejects<WorkspaceEffectUncertain>([&]{race.get();});
        require(store.operation("command-race").get().state==OperationState::cancelled,"Claim did not recheck the new quarantine");
        store.decide_operation("edit-race",OperationDecision::allow,"fixture-controller").get();
        rejects<WorkspaceEffectUncertain>([&]{editing.get();});
        require(store.operation("edit-race").get().state==OperationState::cancelled,"Stale approval authorized an edit");
        for(const std::string tool:{"create_file","replace_file","patch_file"}){
            const auto id="blocked-"+tool;
            auto request=edit;
            request.tool=tool;
            rejects<WorkspaceEffectUncertain>([&]{store.request_operation(id,request,expiry()).get();});
            const auto stopped=store.operation(id).get();
            require(stopped.state==OperationState::cancelled&&stopped.decision_actor.empty(),"Blocked file change reached approval");
            rejects<Conflict>([&]{store.decide_operation(id,OperationDecision::allow,"late").get();});
        }
        rejects<WorkspaceEffectUncertain>([&]{waiter.acquire("command-blocked",command,expiry(),{},"trusted-profile");});
        const auto blocked=store.operation("command-blocked").get();
        require(blocked.state==OperationState::cancelled&&blocked.decision_actor.empty(),"An existing quarantine issued a trusted grant");
        require(blocked.result_json.find(R"("blocking_run_id":"owner")")!=std::string::npos &&
                blocked.result_json.find(R"("blocking_operation_id":"waiting-workspace")")!=std::string::npos,
                "Same-session hold lost its operation reference");
        rejects<Conflict>([&]{store.decide_operation("command-blocked",OperationDecision::allow,"late").get();});
        WaitingTask quarantined(waiter,"quarantined",spec);
        proposed(store,"quarantined");store.decide_operation("quarantined",OperationDecision::allow,"fixture-controller").get();
        rejects<WorkspaceEffectUncertain>([&]{quarantined.get();});
        require(store.operation("quarantined").get().state==OperationState::cancelled,"Uncertain workspace must retire a new unused grant");
        store.set_session_access("owner",spec.workspace,"full",0).get();
        rejects<WorkspaceEffectUncertain>([&]{store.request_operation("full-blocked",command,expiry()).get();});
        const auto full=store.operation("full-blocked").get();
        require(full.state==OperationState::cancelled&&full.decision_actor.empty(),"Full access issued an unusable grant");
        // The same profile also blocks a different workspace. An independent
        // command can still request permission when both resources are clear.
        store.create_session("other","other").get();
        store.start_prompt_run("other","other",R"({"content":"cross-workspace check"})").get();
        store.transition("other",RunState::queued,RunState::running).get();
        OperationSpec remote{"other","other-workspace","run_process",command.arguments_json,shared.resources};
        rejects<WorkspaceEffectUncertain>([&]{store.request_operation("shared-profile",remote,expiry()).get();});
        const auto cross=store.operation("shared-profile").get();
        require(cross.decision_actor.empty()&&cross.result_json==R"({"reason":"workspace_effect_uncertain"})",
                "Profile quarantine prompted or disclosed another workspace");
        remote.workspace=spec.workspace;
        rejects<WorkspaceEffectUncertain>([&]{store.request_operation("shared-workspace",remote,expiry()).get();});
        require(store.operation("shared-workspace").get().result_json==cross.result_json,
                "Workspace quarantine disclosed another conversation");
        remote.workspace="other-workspace";
        remote.resources={"process-profile:independent"};
        require(store.request_operation("independent",remote,expiry()).get().state==OperationState::awaiting_approval,"Unrelated command was blocked");
        store.cancel_operation("independent",remote).get();
        store.transition("other",RunState::running,RunState::cancelled).get();
        store.transition("owner",RunState::running,RunState::failed).get();store.close();
        std::cout<<"Native permission wait contracts passed: persisted decisions, denial, cancellation, expiry, one-shot claims and workspace exclusion. No product effect tool was executed.\n";
        return 0;
    } catch(const std::exception& error) {std::cerr<<error.what()<<'\n';return 1;}
}

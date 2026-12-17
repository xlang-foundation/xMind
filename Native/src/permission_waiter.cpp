#include "agentflow/permission_waiter.hpp"
#include <chrono>
#include <condition_variable>
#include <mutex>

namespace agentflow {
Operation PermissionWaiter::acquire(const std::string& id,const OperationSpec& spec,std::int64_t expiry,std::stop_token cancel,std::string trusted_actor,
    const std::function<bool()>& still_bound) {
    if(cancel.stop_requested()) throw PermissionCancelled("Operation cancelled before proposal");
    if(still_bound && !still_bound())throw PermissionRevoked("Authority changed before proposal");
    const auto proposal=journal_.request_operation(id,spec,expiry).get();
    if(!trusted_actor.empty()&&proposal.state==OperationState::awaiting_approval)journal_.decide_operation(id,OperationDecision::allow,std::move(trusted_actor)).get();
    std::mutex mutex;std::condition_variable_any changed;std::unique_lock lock(mutex);
    for(;;) {
        if(cancel.stop_requested()) {
            // A decision may race cancellation; neither state authorizes an
            // effect here. Never change an already claimed operation's outcome.
            try {journal_.cancel_operation(id,spec).get();} catch(const Conflict&) {}
            throw PermissionCancelled("Operation permission wait cancelled");
        }
        const auto current=journal_.operation(id).get();
        const auto now=std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
        if((current.state==OperationState::awaiting_approval || current.state==OperationState::ready) && current.expires_unix_ms<=now) {
            try {journal_.expire_operation(id).get();} catch(const Conflict&) {}
            continue;
        }
        // Retire only this proposal or its unused grant. A competing denial,
        // expiry or claim retains its recorded outcome. The adapter still
        // checks authority at dispatch to cover the final claim race.
        if(still_bound && (current.state==OperationState::awaiting_approval || current.state==OperationState::ready)){
            bool bound=false;
            try {bound=still_bound();} catch(...) { /* An unavailable binding cannot authorize a claim. */ }
            if(!bound){
                try {journal_.cancel_operation(id,spec).get();}
                catch(const Conflict&){
                    if(journal_.operation(id).get().state==current.state)throw;
                    continue;
                }
                throw PermissionRevoked("Authority changed before permission claim");
            }
        }
        switch(current.state) {
        case OperationState::ready:
            try {
                auto claimed=journal_.claim_operation(id,spec).get();
                // Ownership has transferred. The effect adapter performs its
                // pre-dispatch cancellation check and journals the outcome;
                // this permission layer must not hide a claimed operation if
                // outcome storage fails during a cancellation race.
                return claimed;
            } catch(const WorkspaceEffectBusy&) {
                // Retry only the durable permission claim, never a tool effect.
            } catch(const WorkspaceEffectUncertain&) {
                try {journal_.cancel_operation(id,spec).get();} catch(const Conflict&) {}
                throw;
            } catch(const Conflict&) {
                // Expiry or owner cancellation can commit between the state
                // read and claim. Observe that persisted outcome on the next
                // pass; a still-ready identity/owner conflict is not retryable.
                if(journal_.operation(id).get().state==OperationState::ready) throw;
                continue;
            }
            break;
        case OperationState::awaiting_approval:break;
        case OperationState::denied:throw PermissionDenied("Operation permission denied");
        case OperationState::expired:throw PermissionExpired("Operation permission expired");
        case OperationState::cancelled:throw PermissionCancelled("Operation permission cancelled");
        default:throw Conflict("Operation no longer belongs to this permission wait");
        }
        // Durable decisions are the authority. Polling also observes repository
        // changes from maintenance or future database adapters. Cancellation
        // wakes immediately; notification/subscription optimization is separate.
        changed.wait_for(lock,cancel,std::chrono::milliseconds(100),[]{return false;});
    }
}
}

#pragma once
#include <algorithm>
#include <chrono>
#include <condition_variable>
#include <functional>
#include <mutex>
#include <stop_token>

namespace agentflow {
// A pending native read can outlive the first-output budget even when no
// callback fires. Only the caller thread owns the model event clock. Never
// run its predicate on the transport callback thread or under its mutex.
template<class Ready>
bool wait_for_provider_event(std::condition_variable_any& changed,std::unique_lock<std::mutex>& lock,
    std::stop_token cancel,std::chrono::steady_clock::time_point deadline,
    const std::function<bool()>& first_output_expired,Ready ready){
    using Clock=std::chrono::steady_clock;
    if(!first_output_expired)return changed.wait_until(lock,cancel,deadline,ready);
    while(!cancel.stop_requested()){
        lock.unlock();
        const bool expired=first_output_expired();
        lock.lock();
        const auto now=Clock::now();
        if(expired||now>=deadline)return false;
        if(ready())return true;
        const auto poll=std::min(deadline,now+std::chrono::milliseconds(25));
        changed.wait_until(lock,cancel,poll,ready);
    }
    return false;
}
}

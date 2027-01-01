#pragma once
#include "agentflow/machine_server.hpp"
#include <atomic>
#include <exception>

namespace agentflow {
// The notification thread posts intent only. A click arriving during
// discovery must wait for a new observation that began after the click.
class TrayLink {
    std::atomic<bool> requested_{false};
public:
    struct Status {int port=-1;bool open=false;};
    void request() noexcept{requested_.store(true);}
    bool pending()const noexcept{return requested_.load();}
    template<class Probe>
    Status poll(Probe probe){
        const bool open=requested_.exchange(false);
        try{
            const auto owner=probe();
            if(owner&&owner->pid&&owner->generation&&owner->state=="ready")
                return {owner->web_port,open&&owner->web_port!=0};
        }catch(const std::exception&){/* A failed click cannot survive reconnection. */}
        return {};
    }
};
}

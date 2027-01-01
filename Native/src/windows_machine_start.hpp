#pragma once
#include "agentflow/machine_server.hpp"
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <memory>
#include <stdexcept>
#include <utility>

namespace agentflow {
// Serialize the gap between discovering an offline machine and starting
// the child that acquires the lifetime owner mutex. A per-store file lock
// alone does not cover different data roots. This lock grants no authority.
class MachineStart {
    struct Release {
        void operator()(HANDLE value) const noexcept {
            ReleaseMutex(value);
            CloseHandle(value);
        }
    };
    std::unique_ptr<void,Release> guard_;
    std::optional<ServerObservation> owner_;
public:
    explicit MachineStart(std::optional<ServerObservation> observed=wait_for_machine_server())
        :owner_(std::move(observed)){
        if(owner_)return;
        // No inheritable handles. The launched server must acquire the
        // separate machine lock itself. An abandoned launch needs discovery
        // just as much as a successful one.
        HANDLE mutex=CreateMutexW(nullptr,FALSE,L"Global\\xMind.Server.Startup");
        if(!mutex)throw std::runtime_error("Cannot coordinate machine-wide xMind startup");
        const DWORD result=WaitForSingleObject(mutex,30000);
        if(result!=WAIT_OBJECT_0&&result!=WAIT_ABANDONED){
            CloseHandle(mutex);
            throw std::runtime_error("Another xMind startup is unresolved. No replacement was started.");
        }
        guard_.reset(mutex);
        owner_=wait_for_machine_server();
        if(owner_)guard_.reset();
    }
    MachineStart(const MachineStart&)=delete;
    MachineStart& operator=(const MachineStart&)=delete;
    const std::optional<ServerObservation>& owner()const noexcept{return owner_;}
};
}

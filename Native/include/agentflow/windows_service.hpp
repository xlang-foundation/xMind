#pragma once
#include "agentflow/machine_server.hpp"
#include <functional>
#include <stop_token>

namespace agentflow {
// Portable clients must not start a replacement while SCM owns lifecycle.
// Returns false only if the service is absent. Fail closed on a stopped or
// mismatched service.
bool require_installed_server(bool recovering_observer=false);
// Keep the checked generation for the workspace handshake.
std::optional<ServerObservation> locate_installed_server(bool recovering_observer=false);
// Recheck under the store locks without waiting for service initialization.
std::optional<ServerObservation> poll_installed_server();
// One discovery cycle for status, web and the tray. A registered service
// must match the IPC owner. Never wait here for a scheduled restart.
std::optional<ServerObservation> observe_desktop_server();
// Preserve the reason a registered service has no usable endpoint. A
// diagnostic is never an owner identity or permission to start a server.
enum class ServicePhase {absent,starting,stopping,stopped,failed,changing,unavailable,running};
struct ServiceObservation {
    ServicePhase phase=ServicePhase::absent;
    std::uint32_t win32_exit_code=0;
    const char* name()const noexcept{
        switch(phase){
        case ServicePhase::absent:return "absent";
        case ServicePhase::starting:return "starting";
        case ServicePhase::stopping:return "stopping";
        case ServicePhase::stopped:return "stopped";
        case ServicePhase::failed:return "failed";
        case ServicePhase::changing:return "changing";
        case ServicePhase::running:return "running";
        default:return "unavailable";
        }
    }
};
std::optional<ServerObservation> observe_desktop_status(ServiceObservation& service);
int dispatch_windows_service();
void set_service_recovery();
int run_service_owner(std::stop_token,const std::function<void()>& ready,const std::function<void()>& progress);
}

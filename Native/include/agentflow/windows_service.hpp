#pragma once
#include <functional>
#include <stop_token>

namespace agentflow {
// Portable clients must not start a replacement while SCM owns lifecycle.
// Returns false only if the service is absent. Throws on a stopped service,
// lost permissions, or disagreement between SCM and the SDK listener.
bool require_installed_server(bool recovering_observer=false);
int dispatch_windows_service();
void set_service_recovery();
int run_service_owner(std::stop_token,const std::function<void()>& ready,const std::function<void()>& progress);
}

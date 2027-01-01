#pragma once
#include <cstdint>
#include <functional>
#include <optional>
#include <string>

namespace agentflow {
// One discovery address for the product, independent of workspace or package.
inline constexpr std::uint32_t machine_server_port=17642;
inline constexpr std::int64_t machine_service_version=1;
struct ServerObservation {
    std::uint32_t pid;
    std::uint64_t generation;
    std::string state;
    std::uint16_t web_port;
};
std::optional<ServerObservation> observe_machine_server();
// Wait through an in-progress startup or shutdown. Only a free machine lock
// and an absent endpoint permit the caller to consider cold startup.
std::optional<ServerObservation> wait_for_machine_server();
// Only the process entry point may acquire ownership. False means a compatible
// server is already ready. The lock outlives the SDK listener at process exit.
bool acquire_machine_server();
void publish_machine_ready();
void publish_machine_stopping();
void publish_machine_web_port(std::uint16_t);
using WorkspaceOpener=std::function<bool(const std::string&,const std::string&)>;
void set_machine_workspace_opener(WorkspaceOpener,std::string protected_locator={});
std::string machine_workspace_locator(const ServerObservation&);
bool request_machine_workspace(const ServerObservation&,const std::string& key,const std::string& ticket);
}

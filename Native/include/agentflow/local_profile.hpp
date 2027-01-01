#pragma once
#include "agentflow/secret_protection.hpp"
#include <cstdint>
#include <optional>
#include <string>
#include <vector>
#include <functional>
#include <memory>
#include <mutex>
#include <stdexcept>
namespace httplib { struct Request; struct Response; }
namespace agentflow {
struct NativeRequestSession;
struct NativeRequestSessionCache {
    std::mutex mutex;
    std::shared_ptr<NativeRequestSession> session;
};
struct LocalProfileOptions {
    struct NewProfileExecutionPolicy {
        std::string agent_execution;
        bool approved_edits;
    };
    std::string workspace, profile_root, provider_config, graphs_config, python_tools_config, language_server_config, process_config, mcp_config;
    std::string web_assets,web_packages;
    std::optional<bool> approved_edits;
    bool require_existing_profile = false;
    bool upgrade_backend = false;
    bool defer_busy_upgrade = false;
    std::optional<std::string> agent_execution;
    // Trusted startup defaults for a new profile, never an existing policy override.
    std::optional<NewProfileExecutionPolicy> new_profile_execution;
};
struct LocalProfileConnection {
    std::string workspace, directory;
    std::uint16_t port = 0;
    std::uint32_t process_id = 0;
    bool started = false;
    SecretBytes auth;
    bool approved_edits = true;
    std::string agent_execution="thread";
    std::string ipc_endpoint;
    std::function<void(httplib::Request&,httplib::Response&)> bound_requests;
    // Move this cache with its authenticated backend connection. Outstanding
    // replies retain their original session across connection replacement.
    std::shared_ptr<NativeRequestSessionCache> request_session=std::make_shared<NativeRequestSessionCache>();
    std::string process_birth;
    // A discovered IPC owner must remain the same even when a request
    // channel is rebuilt after an interrupted observation.
    std::uint64_t ipc_generation=0;
};
struct LocalWorkspaceProfile {
    std::string workspace_id, root, name;
};
// Native machine-local process rendezvous. Agent state and all SQLite I/O remain
// in the backend. A failed/unknown owner never authorizes a new empty profile.
LocalProfileConnection connect_local_profile(const LocalProfileOptions &options);
void start_default_server();
std::string protect_workspace_locator(const std::string& profile);
std::optional<LocalProfileConnection> connect_workspace_catalogue(const std::string& profile_root);
std::string workspace_command(const LocalProfileConnection& connection,const std::string& method,
                              const std::string& folder={});
class PersistenceService;
// One protected, relocatable model registry per managed owner. No workspace
// locator or mount ticket is published for this database.
std::shared_ptr<PersistenceService> open_owner_models(const std::string& primary_profile,
                                                      const std::vector<std::string>& imports);
class WorkspaceRegistry;
std::shared_ptr<void> bind_workspace_store(const std::string& profile,const std::string& database,PersistenceService& service);
std::string workspace_storage(const std::string& root);
std::mutex& workspace_storage_gate();
void check_workspace_storage(const std::string& root,const std::string& folder);
struct StorageMoveError : std::runtime_error {using std::runtime_error::runtime_error;};
struct StorageMoveReview {
    struct Workspace {std::string name,root;};
    std::string confirmation;
    std::vector<Workspace> workspaces;
    bool shared_models=false;
};
// Empty confirmation only inspects the current stores. Apply requires the
// exact inventory reviewed by the owner, rechecked under the startup lock.
StorageMoveReview move_workspace_storage(const std::string& root,const std::string& expected,
    const std::string& destination,WorkspaceRegistry& registry,const std::string& confirmation);
struct WorkspaceLaunch {
    std::vector<std::string> arguments;
    SecretBytes auth;
};
WorkspaceLaunch prepare_service_workspace();
WorkspaceLaunch consume_workspace_ticket(const std::string& primary_record,
    const std::string& key,const std::string& ticket);
// Read the same protected profile and authenticate an already active replacement
// after the exact captured owner has exited. Never launch or activate an owner.
std::optional<LocalProfileConnection> observe_local_profile_replacement(const LocalProfileConnection &previous);
#if defined(_WIN32)
std::shared_ptr<const LocalProfileConnection> reconnect_local_observer(const LocalProfileConnection& previous);
#endif
// Authenticate a freshly spawned profile server against its owner-controlled
// DPAPI profile record before allowing the managed-copy runtime fast path.
void validate_local_profile_launch(const std::string &state_file,const std::string &workspace,
                                   const std::string &runtime,const std::string &manifest,
                                   const std::string &auth_token,const std::string &owner_receipt={},
                                   const std::string &language_server_config={},
                                   const std::string &mcp_config={},
                                   std::string *mcp_document=nullptr,const std::string &agent_execution="thread",
                                   std::string *provider_route_config=nullptr);
// Returns only validated profiles already present under the user-local profile
// root. This never opens a client-supplied path or creates profile storage.
std::vector<LocalWorkspaceProfile> list_local_workspace_profiles(const std::string &profile_root = {});
void publish_local_profile_ready(const std::string &state_file, int port, const std::string &token,
                                 const std::string &workspace, const std::string &workspace_id,
                                 const std::string &authority,const std::string &ipc_endpoint={},int web_port=0);
// Publish only public adapter metadata outside the selected workspace.
// Returns the protected physical rendezvous path. A fresh native-owned leaf
// may be redirected by MSIX; existing aliases and profile paths stay rejected.
std::string validate_local_view_ready(const std::string &file, const std::string &workspace);
void publish_local_view_ready(const std::string &file, const std::string &metadata,
                              const std::string &workspace);
} // namespace agentflow

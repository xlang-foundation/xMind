#pragma once
#include "agentflow/provider_profile_setup.hpp"
#include "agentflow/run_executor.hpp"
#include <memory>

namespace agentflow {
class PersistenceService;
struct PosixProviderRun {
    ChatProviderConfig provider;
    SecretBytes key;
    ProviderProfileMetadata profile;
};
class PosixProviderSetup : public ProviderProfileSetup {
public:
    virtual std::unique_ptr<PosixProviderSetup> for_workspace(PersistenceService& sessions) = 0;
    virtual SessionModelState select_session_model(const std::string& session,
        std::optional<std::string> model, std::int64_t revision, ProviderProfileAdmission binding) = 0;
    virtual ProviderProfileMetadata local_run_profile(const std::string& session, const std::string& model,
        const std::optional<ProviderProfileAdmission>& binding) const = 0;
    virtual PosixProviderRun capture_run(const std::string& session, const std::string& model,
        const std::optional<ProviderProfileAdmission>& binding) const = 0;
};
std::unique_ptr<PosixProviderSetup> open_posix_provider_setup(PersistenceService& store, const std::string& base_url);
}

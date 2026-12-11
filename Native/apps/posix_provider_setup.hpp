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
    virtual PosixProviderRun capture_run(const std::string& model,
        const std::optional<ProviderProfileAdmission>& binding) const = 0;
};
std::unique_ptr<PosixProviderSetup> open_posix_provider_setup(PersistenceService& store, const std::string& base_url);
}

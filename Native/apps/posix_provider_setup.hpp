#pragma once
#include "agentflow/provider_profile_setup.hpp"
#include <memory>

namespace agentflow {
class PersistenceService;
std::unique_ptr<ProviderProfileSetup> open_posix_provider_setup(PersistenceService& store, const std::string& base_url);
}

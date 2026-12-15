#include "posix_provider_setup.hpp"
#include "agentflow/provider_catalogue.hpp"
#include "agentflow/provider_profiles.hpp"
#include <algorithm>

namespace agentflow {
namespace {
ProviderProfileRoute provider_route(const std::string& base_url) {
    if (!base_url.starts_with("https://") || base_url.size() > 8000 || base_url.ends_with('/') ||
        base_url.find_first_of("@?#\\") != std::string::npos ||
        std::ranges::any_of(base_url, [](unsigned char byte) { return byte <= 32 || byte == 127; }))
        throw std::invalid_argument("Set a trusted HTTPS provider API base URL without a trailing slash");
    return {"openai.compatible", "openai-compatible", base_url + "/chat/completions",
            "server", "provider:profile:openai.compatible"};
}

void check_route(std::string_view route, const ProviderProfileRoute& policy) {
    if (route != policy.id) throw std::invalid_argument("Provider route is not allowed by backend policy");
}

class StoredPosixProviderSetup final : public PosixProviderSetup {
    const ProviderProfileRoute route_;
    const ProviderCataloguePolicy catalogue_;
    ProviderProfiles profiles_;

    std::string public_provider() const {
        return catalogue_.endpoint == "https://serve.cantorai.com/v1/models" ? "cantorserve" : route_.provider;
    }

    ProviderProfileRuntimeMetadata public_metadata(const ProviderProfileSnapshot& state) const {
        ProviderProfileRuntimeMetadata result{state.revision, state.active, {}};
        for (const auto& profile : state.profiles)
            result.profiles.push_back({profile.id, profile.route_id, public_provider(), profile.model, profile.revision});
        return result;
    }
public:
    StoredPosixProviderSetup(PersistenceService& store, const std::string& base_url)
        : route_(provider_route(base_url)), catalogue_{base_url + "/models"}, profiles_(store, {route_}) {}

    ProviderProfileRuntimeMetadata configuration() const override {
        return public_metadata(profiles_.snapshot());
    }

    PosixProviderRun capture_run(const std::string& model,
        const std::optional<ProviderProfileAdmission>& binding) const override {
        const auto state = profiles_.snapshot();
        if (binding && (binding->id != state.active || binding->revision != state.revision))
            throw Conflict("Provider profile changed before run admission");
        const auto active = std::ranges::find(state.profiles, state.active, &SavedProviderProfile::id);
        if (active == state.profiles.end() || active->model.empty())
            throw RunUnavailable("Configure a provider and choose a model before starting a run");
        if (!model.empty() && model != active->model) throw Conflict("Select the model in the saved provider profile first");
        auto key = profiles_.credential(active->id);
        if (profiles_.snapshot().revision != state.revision) throw Conflict("Provider profile changed before run admission");
        ChatProviderConfig provider{route_.endpoint, active->model};
        provider.tools = Capability::supported;
        if (public_provider() == "cantorserve") {
            provider.stream_usage = Capability::supported;
            // A streamed source edit can outlast the default two minutes.
            // The agent still caps each call at the remaining run budget.
            provider.deadline = std::chrono::minutes(5);
        }
        if (catalogue_.endpoint == "https://serve.cantorai.com/v1/models" && active->model == "Qwen3.8-27B-INT4-GPU-4K")
            provider.model_input_limits.emplace(active->model, 4096);
        return {std::move(provider), std::move(key),
            {active->id, route_.id, public_provider(), active->model, active->revision}};
    }

    std::vector<ProviderProfileRouteMetadata> profile_routes() const override {
        return {{route_.id, public_provider(), route_.wire, true}};
    }

    std::vector<std::string> discover_models(std::string id, std::string route, SecretBytes key,
        std::int64_t expected_revision, std::stop_token cancel) override {
        check_route(route, route_);
        if (id.empty() || id.size() > 256 || id.starts_with("sk-") ||
            id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:/-") != std::string::npos)
            throw std::invalid_argument("Invalid provider profile identity");
        if (profiles_.snapshot().revision != expected_revision)
            throw Conflict("Provider profile discovery revision changed");
        if (key.view().empty()) {
            try {
                key = profiles_.credential(id);
            } catch (const NotFound&) {
                throw std::invalid_argument("New provider profile discovery requires a key");
            }
        }
        auto models = discover_provider_models(catalogue_, key, cancel);
        if (profiles_.snapshot().revision != expected_revision)
            throw Conflict("Provider profile changed during model discovery");
        return models;
    }

    ProviderProfileRuntimeMetadata save_profile(std::string id, std::string route, std::string model,
        SecretBytes key, std::int64_t expected_revision, bool activate) override {
        check_route(route, route_);
        return public_metadata(profiles_.save(std::move(id), std::move(route), std::move(model),
            std::move(key), expected_revision, activate));
    }

    ProviderProfileRuntimeMetadata select_profile(std::string id, std::int64_t expected_revision) override {
        return public_metadata(profiles_.select(std::move(id), expected_revision));
    }

    ProviderProfileRuntimeMetadata import_yaml_configuration(const std::filesystem::path&, std::int64_t) override {
        throw RunUnavailable("Provider configuration file import is unavailable on this platform");
    }
};
}

std::unique_ptr<PosixProviderSetup> open_posix_provider_setup(PersistenceService& store, const std::string& base_url) {
    return std::make_unique<StoredPosixProviderSetup>(store, base_url);
}
}

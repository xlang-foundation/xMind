#include "posix_provider_setup.hpp"
#include "agentflow/provider_catalogue.hpp"
#include "agentflow/provider_profiles.hpp"
#include <algorithm>
#include <mutex>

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
    std::shared_ptr<ProviderProfiles> profiles_;
    PersistenceService& store_;
    std::shared_ptr<std::mutex> mutations_;

    SecretBytes saved_key(const std::string& id) const {
        // Keep storage availability and profile conflicts distinct from a
        // missing or unreadable key. Never expose the key path or OS errors.
        try { return profiles_->credential(id); }
        catch (const PersistenceBusy&) { throw; }
        catch (const PersistenceClosed&) { throw; }
        catch (const DatabaseError&) { throw; }
        catch (const Conflict&) { throw; }
        catch (const std::runtime_error&) { throw ProviderKeyUnavailable(); }
        catch (const std::invalid_argument&) { throw ProviderKeyUnavailable(); }
        catch (const std::length_error&) { throw ProviderKeyUnavailable(); }
    }

    static void public_model(const std::string& model, const SecretBytes& key) {
        if (model.empty() || model.size() > 256 || model.starts_with("sk-") ||
            model.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.:/-") != std::string::npos)
            throw std::invalid_argument("Invalid session model identity");
        const auto bytes = key.view();
        if (!bytes.empty() && std::search(model.begin(), model.end(), bytes.begin(), bytes.end()) != model.end())
            throw std::invalid_argument("Provider credentials cannot be used in model names");
    }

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
        : route_(provider_route(base_url)), catalogue_{base_url + "/models"}, profiles_(std::make_shared<ProviderProfiles>(store, std::vector<ProviderProfileRoute>{route_})),
          store_(store), mutations_(std::make_shared<std::mutex>()) {}

    // The account and mutation lock belong to the launcher. Only the
    // conversation-specific model selection belongs to the workspace.
    StoredPosixProviderSetup(const StoredPosixProviderSetup& owner, PersistenceService& sessions)
        : route_(owner.route_), catalogue_(owner.catalogue_), profiles_(owner.profiles_),
          store_(sessions), mutations_(owner.mutations_) {}
    std::unique_ptr<PosixProviderSetup> for_workspace(PersistenceService& sessions) override {
        return std::make_unique<StoredPosixProviderSetup>(*this,sessions);
    }

    ProviderProfileRuntimeMetadata configuration() const override {
        return public_metadata(profiles_->snapshot());
    }

    SessionModelState select_session_model(const std::string& session, std::optional<std::string> model,
                                           std::int64_t revision, ProviderProfileAdmission binding) override {
        // Serialize profile edits with the check and commit of a session selection.
        std::lock_guard guard(*mutations_);
        const auto state = profiles_->snapshot();
        const auto active = std::ranges::find(state.profiles, state.active, &SavedProviderProfile::id);
        if (active == state.profiles.end() || binding.id != state.active || binding.revision != state.revision)
            throw Conflict("Provider profile changed before session model selection");
        std::optional<SessionModelSelection> selection;
        if (model) {
            public_model(*model, saved_key(active->id));
            selection = SessionModelSelection{std::move(*model), active->id, active->route_id};
        }
        return store_.replace_session_model(session, std::move(selection), revision).get();
    }

private:
    // Both paths bind to the same saved selection while mutations_ is held.
    ProviderProfileMetadata selected_profile(const ProviderProfileSnapshot& state,
        const std::string& session, const std::string& model,
        const std::optional<ProviderProfileAdmission>& binding) const {
        if (binding && (binding->id != state.active || binding->revision != state.revision))
            throw Conflict("Provider profile changed before run admission");
        const auto active = std::ranges::find(state.profiles, state.active, &SavedProviderProfile::id);
        if (active == state.profiles.end() || active->model.empty())
            throw RunUnavailable("Configure a provider and choose a model before starting a run");
        const auto saved = store_.session_model(session).get().selected;
        if (saved && !binding) throw Conflict("Conversation model requires provider-bound run admission");
        const auto& effective = saved && saved->provider_profile_id == active->id &&
            saved->provider_route_id == active->route_id ? saved->model_id : active->model;
        if (!model.empty() && model != effective)
            throw Conflict("Conversation model changed before run admission");
        return {active->id, route_.id, public_provider(), effective, active->revision};
    }

public:
    ProviderProfileMetadata local_run_profile(const std::string& session, const std::string& model,
        const std::optional<ProviderProfileAdmission>& binding) const override {
        std::lock_guard guard(*mutations_);
        return selected_profile(profiles_->snapshot(), session, model, binding);
    }

    PosixProviderRun capture_run(const std::string& session, const std::string& model,
        const std::optional<ProviderProfileAdmission>& binding) const override {
        std::lock_guard guard(*mutations_);
        const auto state = profiles_->snapshot();
        auto profile = selected_profile(state, session, model, binding);
        auto key = saved_key(profile.id);
        const auto& effective = profile.model;
        public_model(effective, key);
        if (profiles_->snapshot().revision != state.revision) throw Conflict("Provider profile changed before run admission");
        ChatProviderConfig provider{route_.endpoint, effective};
        provider.tools = Capability::supported;
        if (public_provider() == "cantorserve") {
            provider.stream_usage = Capability::supported;
            // A streamed source edit can outlast the default two minutes.
            // The agent still caps each call at the remaining run budget.
            provider.deadline = std::chrono::minutes(5);
        }
        if (catalogue_.endpoint == "https://serve.cantorai.com/v1/models" && effective == "Qwen3.8-27B-INT4-GPU-4K")
            provider.model_input_limits.emplace(effective, 4096);
        return {std::move(provider), std::move(key), std::move(profile)};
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
        const auto state = profiles_->snapshot();
        if (state.revision != expected_revision)
            throw Conflict("Provider profile discovery revision changed");
        if (key.view().empty()) {
            if (std::ranges::find(state.profiles, id, &SavedProviderProfile::id) == state.profiles.end())
                throw std::invalid_argument("New provider profile discovery requires a key");
            key = saved_key(id);
        }
        auto models = discover_provider_models(catalogue_, key, cancel);
        if (profiles_->snapshot().revision != expected_revision)
            throw Conflict("Provider profile changed during model discovery");
        return models;
    }

    ProviderProfileRuntimeMetadata save_profile(std::string id, std::string route, std::string model,
        SecretBytes key, std::int64_t expected_revision, bool activate) override {
        check_route(route, route_);
        std::lock_guard guard(*mutations_);
        return public_metadata(profiles_->save(std::move(id), std::move(route), std::move(model),
            std::move(key), expected_revision, activate));
    }

    ProviderProfileRuntimeMetadata select_profile(std::string id, std::int64_t expected_revision) override {
        std::lock_guard guard(*mutations_);
        return public_metadata(profiles_->select(std::move(id), expected_revision));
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

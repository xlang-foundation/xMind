#pragma once
#include "agentflow/model_provider.hpp"
#include <memory>

namespace agentflow {
class PersistenceService;
struct ExecutionWorkspaceMetadata;
class PosixValidation {
public:
    PosixValidation(std::string configuration, const ExecutionWorkspaceMetadata& workspace);
    ~PosixValidation();
    ModelToolDefinition definition() const;
    std::string execute(PersistenceService& store, const std::string& run, const std::string& operation,
        const std::string& profile, std::int64_t expiry, std::stop_token cancel);
private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};
}

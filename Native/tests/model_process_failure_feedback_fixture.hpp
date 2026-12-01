#pragma once
#include <string>

namespace agentflow {
class PersistenceService;
struct ProcessProfile;
}

namespace model_process_failure_feedback_fixture {
void contract();
void check_sealed_coding_catalogue(agentflow::PersistenceService& store,const std::string& run_id,
                                   const std::string& workspace_root,const agentflow::ProcessProfile& profile);
}

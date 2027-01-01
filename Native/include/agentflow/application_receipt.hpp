#pragma once
#include "agentflow/context_records.hpp"
#include "nlohmann/json.hpp"

namespace agentflow::application_receipt {
// Persisted v1 identity. A generated session is represented by an empty
// supplied session, so the caller can verify a lost first-turn reply.
inline std::string run_id(const std::string& request){
    return "app_"+context_digest("xmind.exec.v1/"+request);
}
inline std::string binding(const std::string& workspace,std::int64_t revision,
                           const std::string& supplied,const std::string& prompt){
    return context_digest(nlohmann::json::array({workspace,revision,supplied,prompt}).dump());
}
}

#pragma once

#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>
#include "agent_definition_records.hpp"

namespace agentflow {
enum class RunState { queued, running, paused, completed, failed, cancelled };
inline std::string to_string(RunState state) {
    switch(state) {
    case RunState::queued:return "queued"; case RunState::running:return "running";
    case RunState::paused:return "paused"; case RunState::completed:return "completed";
    case RunState::failed:return "failed"; case RunState::cancelled:return "cancelled";
    }
    throw std::invalid_argument("Invalid run state");
}
struct NotFound : std::runtime_error { using std::runtime_error::runtime_error; };
struct Conflict : std::runtime_error { using std::runtime_error::runtime_error; };
struct DatabaseError : std::runtime_error { using std::runtime_error::runtime_error; };
struct Session {
    std::string id, title;
    std::string parent_id;
    std::optional<std::int64_t> fork_boundary_sequence;
    std::string fork_boundary_type;
};
struct Run { std::string id, session_id; RunState state; std::string parent_id,node_id;bool graph_root=false;std::string provider_context_json; };
struct Event { std::int64_t sequence; std::string run_id, kind, json; };
struct Message { std::int64_t sequence; std::string role, json; };
struct SessionAgentEvent { std::int64_t sequence; std::string session_id, agent_id; std::optional<std::string> previous_agent_id; std::int64_t created_ms=0; };
struct SessionArchive { Session session; std::vector<Message> messages; std::optional<AgentDefinition> agent; };
struct MessagePage { std::vector<Message> messages; std::optional<std::int64_t> next_before_sequence; std::string turn_metrics_json{}; };
struct SessionInboxItem {std::string id,session_id,content,state,run_id;std::int64_t created_ms=0;std::string files_json="[]",workspace_id;std::int64_t workspace_revision=0;std::string hold_reason;};
struct ProcessOutputArtifact {
    std::string operation_id,run_id,state;
    std::uint64_t stdout_bytes=0,stderr_bytes=0;
};
struct ProcessOutputPage {
    ProcessOutputArtifact artifact;
    std::string channel;
    std::uint64_t offset=0,total_bytes=0;
    std::string bytes;
};

}

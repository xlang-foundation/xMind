#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace agentflow {
// Only explicit changes to this record advance the objective. Ordinary chat,
// including tool results, never supplies implicit revision commands.
struct SessionGoal {
    std::string session_id,objective;
    std::int64_t revision=0,current_revision=0;
    std::vector<std::string> criteria,attempts;
    // One completed node per criterion in the last admitted graph attempt.
    std::vector<std::string> evidence;
};
struct GoalChange {
    SessionGoal goal;
    std::string cancel_root;
};
}

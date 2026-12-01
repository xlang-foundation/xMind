#pragma once

namespace agentflow::detail {
inline constexpr char process_command_denial_json[]=
    R"({"error":{"code":"permission_denied","message":"Controller denied this command before dispatch. Do not repeat the same command in this turn; choose another permitted approach or explain the blocker."}})";
}

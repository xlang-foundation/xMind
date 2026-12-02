#pragma once

namespace agentflow::detail {
inline constexpr char process_redundant_command_option_json[]=
    R"({"error":{"code":"process_redundant_command_option","message":"No command was dispatched. This PowerShell profile supplies -Command. Pass the script as arguments[0], without a leading -Command or -c.","argument_index":0}})";
inline constexpr char process_command_denial_json[]=
    R"({"error":{"code":"permission_denied","message":"Controller denied this command before dispatch. Do not repeat the same command in this turn; choose another permitted approach or explain the blocker."}})";
}

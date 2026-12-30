#pragma once
#include "session_prompts.hpp"
#include <string>
#include <string_view>
namespace agentflow {
// Shared by local execution and backend-owned process-worker request assembly.
inline void append_native_coding_workflow(std::string& instructions, bool search = true, bool patch = true, bool edit = true, bool multiple_patch_folders = true) {
    instructions += session_prompts::build;
    instructions += session_prompts::files;
#ifdef _WIN32
    instructions += session_prompts::windows;
#endif
    if (patch || edit) instructions += session_prompts::preserve_tests;
    if (edit) instructions += session_prompts::debug;
    if (search) instructions += session_prompts::search;
    instructions += session_prompts::inspect;
    if (patch) {
        instructions += session_prompts::patch;
        if (multiple_patch_folders) instructions += session_prompts::multiple_folders;
    }
    if (edit) instructions += session_prompts::edit;
    instructions += session_prompts::validation;
}
inline constexpr std::string_view native_process_only_coding_workflow =
    session_prompts::process_only;
inline constexpr std::string_view native_compact_edit_workflow =
    session_prompts::compact_edit;
inline constexpr std::string_view native_patch_syntax_error =
    session_prompts::patch_error;
}

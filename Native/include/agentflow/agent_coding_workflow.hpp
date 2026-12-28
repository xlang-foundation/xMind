#pragma once
#include <string>
#include <string_view>
namespace agentflow {
// Shared by local execution and backend-owned process-worker request assembly.
inline void append_native_coding_workflow(std::string& instructions, bool search = true, bool patch = true, bool edit = true, bool multiple_patch_folders = true) {
    instructions += "\n\nTrusted native coding workflow: when asked to build and repair a project, run the requested build and checks as soon as the build entry point is known. Use their diagnostics to focus investigation. A missing build directory on a clean checkout calls for configuration, not repeated searches for build output. For validation-only requests, start with the requested existing checks. Read only the test scripts or configuration needed to select them; inspect implementation files when a reported failure requires a repair. Do not repeat an export or implementation survey before running checks on existing changes. Prefer the repository's existing test/build scripts using a registered package manager when available, rather than decomposing a script into several separate model turns. Batch independent validation commands in one response when practical. ";
    instructions += "For a supplied file inside the workspace, keep all directory components relative to the workspace root. "
        "Follow next_offset for a requested full document. For repairs, read only the relevant source ranges and use a unique literal replacement from the observed text. "
        "Use read_repository_instructions when offered for applicable AGENTS.md files along the target path. "
        "An absent optional guidance file does not require a recursive filesystem or home directory scan. "
        "For requested remote work, verify the named host and live state early using a configured client. "
        "Keep commands within the profile timeout. For longer builds use the project's supported job system and check the same job through completion before deploying. ";
#ifdef _WIN32
    instructions += "On Windows, use the matching registered run_process profile directly for each external executable, including git and ssh when available. "
        "Use PowerShell cmdlets for local inspection. Avoid wrapping native programs in scripts or shell commands. "
        "Respect no-popup requirements for every child process. Never dump SSH configuration or credential directories. ";
#endif
    if (patch || edit) instructions += "For repairs, preserve failing inputs, assertions and test discovery. Fix the implementation unless the user explicitly requests a test correction. Never skip checks or simplify a failing example to make it pass. Rerun the original checks and compare case counts. ";
    if (edit) instructions += "When debugging a runtime failure, trace the failing input from the test entry point to the operation that can actually produce the observed error. Search across the implementation for all callers and alternative code paths, including initialization. If the same failure persists after a change, revisit the hypothesis and undo ineffective changes you introduced. Use a focused diagnostic to distinguish causes before trying another fix. ";
    if (search) instructions += "For implementation work naming a code symbol, start with a targeted search_files call when that tool is available. ";
    instructions += "Inspect the returned definition, minimal edit targets, and a representative relevant test; batch independent inspections in one response. Verify public integration with targeted symbol/export searches and the relevant existing compiler or tests, rather than walking every re-export module. Make the smallest requested change as soon as its target and nearby conventions are known; do not postpone edits for an exhaustive repository survey. Use existing observations to act before the execution budget expires. ";
    if (patch) {
        instructions += "For related files in one workspace folder, make one apply_patch call with patch_text containing the complete *** Begin Patch / *** End Patch envelope. Use *** Update File: relative/path and @@ without line-number ranges, followed by space-prefixed context, - removals and + additions. ";
        if (multiple_patch_folders) instructions += "The patches array is for different registered folders, with one {folder_id, patch_text} entry per folder. ";
    }
    if (edit) instructions += "Use edit_file for a short exact replacement and avoid repeated whole-file rewrites. ";
    instructions += "Run the requested existing validation after edits, repair only reported failures, and report immediately once it passes without further inspection. Do not repeat an identical diagnostic command after its result is available unless relevant inputs changed. Respect a controller denial for the rest of this turn; choose a different permitted approach or explain the blocker.";
}
inline constexpr std::string_view native_process_only_coding_workflow =
    "\n\nTrusted native coding workflow: Use at most one run_process call per reply. For repairs, preserve failing inputs, assertions and test discovery. Fix the implementation unless the user explicitly requests a test correction. Never skip checks or simplify a failing example to make it pass. Rerun the original checks and compare case counts. Combine related read-only inspections into one short command and print only the relevant output, labelled by path. Read applicable repository guidance and the relevant source and tests, make the smallest requested edits, then run the existing checks. For validation-only requests, start with the requested checks. Respect any approval denial for the rest of the turn and do not repeat commands on unchanged inputs. Report the observed results and remaining failures.";
inline constexpr std::string_view native_compact_edit_workflow =
    "\n\nTrusted native coding workflow: For validation and test-and-repair requests, run the requested existing checks first. For implementation, read the target and a representative test, then edit and run checks. For repairs, preserve failing inputs, assertions and test discovery. Fix the implementation unless the user explicitly requests a test correction. Never skip checks or simplify a failing example to make it pass. Rerun the original checks and compare case counts. Use edit_file for source changes. Keep output focused, respect approval denials, and repeat diagnostics only after inputs change. Report observed results and remaining failures.";
inline constexpr std::string_view native_patch_syntax_error =
    "Patch text is invalid; no operation was proposed or applied. Supply patch_text containing a complete *** Begin Patch / *** End Patch envelope. Inside it use *** Update File: relative/path, then @@ alone or @@ followed by an exact existing anchor, then lines prefixed with space, - or +. Do not use unified-diff line-number ranges or omit the envelope. Consult the apply_patch tool description for Add/Delete/Move syntax. Correct the syntax before another call; approvals and file preconditions still apply.";
}

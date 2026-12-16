# Workspace-bound console launch on macOS

## Reproduction

Use the [parent launch contract](../native-interactive-cli.md#discovery-for-application-callers) with the authenticated backend that owns the Vue benchmark. Give only the child process a PATH beginning with the verified runtime binary directory. Set its working directory to the Vue project root and run `xmind` without arguments. In the terminal, use `/watch RUN_ID` for the corrected test and the missing target from the [three-turn check](20261216-command-evidence.md), then `/exit`.

## Observations on 2026-12-16

- The previous executable exited 2 in a Mac pseudo-terminal with a Windows-only managed profile message. The new contract reproduced this in grouped-937.
- Grouped-938 passed the 11 selected native tests in 42.99 seconds. The native source inventories matched before and after. Tests exercised no arguments, scoped capabilities, sibling workspace denial, explicit root selection, wrong and empty credentials, malformed ports, profile-option conflicts, explicit port precedence and help. The local build used the existing working tree with pending edits.
- With automatic terminal detection and a process-local PATH, the candidate opened chat on the existing backend. Attaching to 7a022007 showed exit 0, four tests passed and one zero exit. Attaching to 2fded5c5 showed exit 1, no tests run and one nonzero exit. The second summary did not inherit the first. The console returned to the prompt after each watch and exited 0.
- Deploy-939 installed the same binary with SHA-256 b9e670c68bf25199ea3db018aff53635d6b833242e0953ffb6215af44e82908b. The preview reopened and its response matched the cinema index. After the restart the API port changed. With the updated child environment, scoped human and JSONL replays agreed with the parent application lookup for all three turns. The watch-939 before and after checks matched binary, runtime, application client and profile hashes. The journal retained 69,032 events, 2,576 messages, 973 runs and 498 operations during replay.

The user shell and system PATH were unchanged. This exercise covers a trusted parent launching a console against an existing backend on this Mac. It does not cover standalone server discovery, an installed global launcher, Linux execution or Windows profile behavior.

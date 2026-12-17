# Foreground timeout and effect recovery on macOS

A known timeout tells the user why a command stopped. It cannot establish that no changes occurred. The POSIX agent now reports `process_timeout_uncertain` only after a timed-out foreground process group retires and the operation receipt is saved. Loss of process supervision still uses the generic uncertain reason. The permission check remains authoritative. The shared UI now requires a validated outcome for this exact operation, profile and complete output before displaying the review form.

## Native and renderer checks

The new test originally failed with the generic interruption error. A real wait-only fixture forked a child and reached a two-second deadline. The test checked the recorded termination, complete output artifact, absence of the parent, child and group, and rejection of a second approved claim while the first was uncertain. Reconciliation preserved the timeout and left the operation failed. The cancellation test still covers Stop before and after dispatch.

The Mac build passed native_requested_source_contract, native_application_cli_contract, native_posix_commands_contract and native_chat_provider_contract in 46.74 seconds. The renderer initially failed three cases. All 262 tests passed with `node --test tests/renderer.test.js` from extensions/vscode after the change. This includes unbound output, wrong profile, inconsistent lengths and incomplete capture. No installed editor, Windows or Linux qualification is implied.

## Reproduction in Edge and CLI

Use the existing vue-benchmark workspace with Default permissions and CantorServe gpt-oss-120b-4080x2. The installed binary SHA-256 was `05508367f2b077d85d3a9a36dfad8cdf2ab97e10a082a9b6107a3ef84c6c684e` and chat.js was `518078594d46f82869944841f123cb0bf214c1f31c50cc599f752ef8355fa9d5`. The restart preserved all prior rows checked in runs, operations, events and session_inbox. The managed cinema site rendered 1593 entries afterward.

The persisted transcript confirms the fork retained 1627 prior messages, including 736 local server requests. The first visible message was a page boundary. Use `/new` for an empty conversation. The original timings reflect the inherited history.

In the existing benchmark fork send “Run /bin/sleep 125 once.” Verify the exact executable, argument, workspace and 120-second timeout. Approve once. Reload Edge while the child is running. Observe the same selected run, live tool name and Stop control. Use an authenticated local CLI to capture the same run twice, once live and once after the deadline. Substitute the actual IDs and use protected paths for local logs.

```sh
xmind --workspace "$DIR" watch "$RUN" --after 0 --jsonl --diagnostics --tool-receipts > "$LIVE"
xmind --workspace "$DIR" watch "$RUN" --after 0 --jsonl --diagnostics --tool-receipts > "$REPLAY"
xmind --workspace "$DIR" usage "$SESSION" --limits --json > "$USAGE"
node Tools/check-command-timeout.mjs "$LIVE" "$REPLAY" "$USAGE"
```

Session `d051db182184130e8c124e8414d876d1`, run `f254cea732614918abe3429edd55c398`, operation `bdb39714ad19a937aa68f422de9e84f0`. Both full captures used cursor 0. A first attempt with 99524 failed with cursor_unavailable and exit 2 because it was outside the run. The rejected attempt remains in the local logs. Process 5381 ran in group 5380. After reload Edge showed the same running command.

## Live result

The model request completed. The command timed out after 120025 ms with exit 137 and complete, empty stdout and stderr. There was one execution and no retry. The run failed with `process_timeout_uncertain`. Edge showed the same failure and linked to the uncertain command. The single request reported 5788 input tokens, 34 output, 0 cached and 5822 total. Model time was 90.6 s and total turn time was 216.8 s.

Before releasing this fixture's quarantine, checked that PID 5381 and group 5380 were absent. Compared sorted relative paths, modes, sizes, modification times and content digests or symlink destinations for 15469 benchmark entries before and after, excluding .git and node_modules. The aggregate SHA-256 remained `3889ff8d0bf22451d043eb6241f0d18cb99cf1ea5923031abfd4ce0c4c035111`. This comparison does not cover external effects. Recorded the inspection in Edge and acknowledged only the reviewed sleep operation. Events 99550 and 99551 recorded failure and reconciliation. The operation retained its timed_out termination. The run remained failed.

After restarting the same runtime, Edge restored the reviewed timeout. CLI watch exited 1 for the failed run on both captures. The 25 records from 99525 through 99549 matched after excluding observer timestamps. The terminal stream stops at run.failed. The later reconciliation remains in the operation history. To check resume, repeat watch with `--after 99547` (the operation.executing sequence) and pass this JSONL as the fourth argument to the checker. That capture matched the two remaining events. Both usage snapshots were byte-identical, SHA-256 `7332cf51de5f4e879e2d947d9b8d0cbda12908719a49d83ad9c4428e7e03a77d`. Tools/check-session-usage.mjs verified the dispatch limits and totals. The managed cinema site again rendered 1593 entries.

Local data is under .agentflow/macos-web-capability. The full captures are watch56-0.jsonl and replay56-0.jsonl, the resumed capture is replay56-99547.jsonl and the final usage file is usage56b.json. These files contain local session identifiers and are excluded from version control.

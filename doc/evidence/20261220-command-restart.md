# Losing the xMind backend while a command runs

External headless Edge on the Mac drove real Mac ARM64 and Linux ARM64
owners. The browser, CLI, command execution, process exit, storage and
restart were real. A scripted TLS peer supplied the model calls and usage.
The test killed only the isolated test owner.

| Native runtime | Trial 1083 | Trial 1084 |
| --- | --- | --- |
| Mac ARM64 | [30 ms](20261220-mac-command1083.receipts) | [30 ms](20261220-mac-command1084.receipts) |
| Linux ARM64 guest | [36 ms](20261220-linux-command1083.receipts) | [35 ms](20261220-linux-command1084.receipts) |

Times include sending SIGKILL, observing owner exit and polling until
both recorded PIDs disappeared. They measure this command and child.
A process disappearing cannot prove that its prior actions had no effect.

## What the user can verify

1. In Default access, the CLI requested a new clamp function. Edge
   approved its creation and then submitted a separate test command.
2. The bounded test fixture recorded its parent PID and its own PID in
   an exclusively created file. Both processes were alive and SQLite
   showed a running turn and executing command when the owner was killed.
   The fixture would otherwise exit after 30 seconds. Both PIDs had to
   disappear in less than five seconds.
3. On restart, CLI watch reported a failed turn with server_restart.
   Edge reopened the same session, run and operation twice. Activity
   showed the command, explained the incomplete evidence and offered no
   release control. The child-written file survived. The operation stayed
   uncertain. No second execution was recorded.
4. The user requested a different command. Edge checked its arguments
   and approved it. The native claim refused dispatch. CLI watch showed
   workspace_effect_uncertain and no executing event. The operation was
   cancelled. Edge showed the failure immediately and after reload.
   Usage retained three turns with two, one and one requests and 450
   fixture tokens.

Quarantine remains in force because this restart has no complete
output artifact and verified retirement receipt. The external test
observer does not grant xMind permission to clear it. The user still
sees an approval request for the new command before the native claim
checks quarantine.

## Reproduce

Use the [Mac setup](20261220-repair-handoff.md#mac-and-linux-replay-1023)
with final argument `crash-command`. Keep the three existing fixture
paths and `clamp-process.pids` free. The Linux web contract runner adds
`handoff-crash-command`. Trial 1084 also repeated both
[file recovery scenarios](20261220-crash-after-write.md) on each runtime.
Verify the captured identities, times and outcomes from the repository root.

```sh
for log in doc/evidence/20261220-*-command108[34].receipts; do
  node Tools/handoff-edge.mjs --verify-command-crash "$log" "$log" || exit 1
done
```

Both owners used the executables from the offline file recovery trial.
Shared renderer SHA-256 was
ac04dba3a133c4b4110e16062354e34321b0956084ccd63e7a67de4b24b02d93.

## Live provider check

After an idle restart, Edge 159.0.4402.72 loaded the Mac UI and verified
the workspace, session, composer, Activity and Metrics. In the existing
Vue benchmark, run `cd4ac535b27e4223893226ed44635f89` asked for the root
TypeScript target and module. The native journal recorded one call and
HTTP 503. Edge displayed service unavailable after 30.26 seconds. No
tool executed. The benchmark status and diff hashes remained unchanged.
The live request did not establish successful model execution.

Mac browser and extension suites passed 1,260 tests. The 0.1.164
editor checks passed 562 tests each on ARM64 Linux and emulated x64
Linux. No tests were skipped. The x64 results cover the editor only.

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
observer does not grant xMind permission to clear it. In trials 1083 and 1084, the user still saw an approval request for the
new command before the native claim checked quarantine. This prompted
the change below.

## Reproduce

Use the [Mac setup](20261220-repair-handoff.md#mac-and-linux-replay-1023)
with final argument `crash-command`. Keep the three existing fixture
paths and `clamp-process.pids` free. The Linux web contract runner adds
`handoff-crash-command`. Trial 1084 also repeated both
[file recovery scenarios](20261220-crash-after-write.md) on each runtime.
Verify the captured identities, times and outcomes from the repository root.

```sh
for log in doc/evidence/20261220-*-command108[34].receipts; do
  node Tools/handoff-edge.mjs --verify-command-crash "$log" "$log" --before-preflight || exit 1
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

## Checking before approval

The repository now checks command resources inside the transaction that
records a proposal. For an existing uncertain resource it writes one
cancelled operation, no decision actor and no approval event. It also
checks all resources at claim time. A running holder can finish normally
while the user considers a different request.

| Replay | Mac ARM64 | Linux ARM64 guest |
| --- | --- | --- |
| Isolated command crash | [1087](20261220-mac-command1087.receipts) | [1087](20261220-linux-command1087.receipts) |
| After both file recovery cases | [1092](20261220-mac-command1092.receipts) | [1092](20261220-linux-command1092.receipts) |

Each session had two approvals, for the initial creation and the first
command. The later blocked command appeared in Edge Activity as cancelled
both live and after reload. Its operation ID matched the SQLite record.
The only operation event in the blocked run was operation.cancelled.
CLI watch preserved workspace_effect_uncertain. The original command
remained uncertain. The model calls were scripted as above.

The native permission waiter contract also checked the race where an
executing holder becomes uncertain during review. Approval could not
authorize the new command. Full access, a trusted actor and another
workspace using the same profile were blocked. A separate profile in an
independent workspace remained available. This test passed on the Mac
and Linux. Both POSIX command contracts passed, including timeout and
incomplete output. Mac also passed the operation repository and
permission grants tests. The Windows process executor test was updated
but was not run.

The standalone permission guest initially failed unpacking its image
with 768 MiB. Including it in the 1280 MiB command group fixed startup.
The Linux permission test passed alone and together with the commands
contract. These checks used incremental builds with the following
executable SHA-256 values.

| Executable | SHA-256 |
| --- | --- |
| Mac controlled provider | d6108a1de718a17c6aba080b6deceda1f27f05fcf97c9b5ab11a4dea56b64e50 |
| Linux ARM64 | 9835e4fc8070ed5690d67ec8dd112f75475f3df3e395eb4147aa1731629c2209 |
| Mac local service | 911a41aea084b00a0111726e4572519c6706cc2a746a285567755cffc8392c87 |

Use the same crash driver as above. Verify the new receipts with

```sh
for platform in mac linux; do
  for trial in 1087 1092; do
    log="doc/evidence/20261220-$platform-command$trial.receipts"
    node Tools/handoff-edge.mjs --verify-command-crash "$log" "$log" --command-only || exit 1
  done
done
```

After the guarded Mac service restart, Edge loaded the workspace,
composer, Activity and Metrics. The live Vue request in
`7d648b9535354c269e540aa6d6f11b48` reached CantorServe. Events
137953–137960 recorded one call, HTTP 503 and failure before any tool
ran. Edge displayed 30.10 seconds. The benchmark status and diff hashes
remained unchanged.

## File changes and read-only inspection

[Mac ARM64](20261220-mac-command1098.receipts) and
[Linux ARM64](20261220-linux-command1098.receipts) repeated the command
crash in Edge and then continued the same session. This exercise used
a scripted TLS peer with real native file and command tools.

The fourth turn requested support for reversed bounds. The peer first
requested a file read and required the original expression in the tool
result. It proposed a replacement. Both databases recorded a cancelled
replace_file with no decision actor and just one operation.cancelled
event. Edge reloaded the failed turn, checked both proposed snapshots,
and showed **blocked before approval** instead of suggesting that a
controller decision was pending.

The fifth turn asked for a fresh read. The peer required the original
expression in the matching new tool response before answering. The
driver independently checked the exact bytes. The CLI reported request
counts of 2, 1, 1, 2 and 2, totaling 916 fixture tokens. Only the first
creation and the interrupted command required approval. The workspace
remained quarantined.

Native permission checks covered all three file operations, including
a replacement that became unsafe while approval was open. The renderer
checks distinguish a pre-approval hold from ordinary cancellation,
uncertain execution and pending review. Mac browser and extension tests
passed 1,261 cases. Linux editor tests passed 563 cases each on ARM64
and emulated x64 with 0.1.165 packages.

The first Mac command contract run ended with "Validation cancelled
before dispatch" during the two-second paused process fixture. Native
jobs overlapped in that run. Its local log is
`test1096-xmind_posix_commands.result`. The cause was not established.
The Linux command contract passed. The Windows-specific runner and
patch tests were updated but were not executed.

The isolated Mac rerun used the same executable and unchanged
two-second fixture deadline. It passed, including the paused process
timeout, retirement check and capture-loss quarantine. The Linux
permission and command contracts then passed in one boot, followed
sequentially by [Mac Edge](20261220-mac-command1100.receipts) and
[Linux through Edge](20261220-linux-command1100.receipts). All 3,108
entries in the local input manifest matched after the sequential checks.
This included tracked Native, Tools, browser and extension files,
executables, guest images, SDK runtime library and served renderer.
These were focused incremental checks.

| Input | SHA-256 |
| --- | --- |
| Mac test owner | d5fd0778c59ce1d07acfebb0933888b52b09e0135daadf129c7876b291df3649 |
| Linux ARM64 | f9aa01aa41b746c1a7581ae46cd9409959f76f78f2390ec2ff46d591a529598a |
| Mac service | bcb66106101f315f8a21fea5599e124e6d61a2072c4ba1109e69145b9f384eee |
| Renderer | cc1cab48beb1866e789244084d51d122511671a17accadb005e5914ce99fce27 |

The crash driver now includes both file turns by default. Verify the
session, operation IDs, proposed write cancellation, original hash and
token totals with

```sh
for platform in mac linux; do
  for trial in 1098 1100; do
    log="doc/evidence/20261220-$platform-command$trial.receipts"
    node Tools/handoff-edge.mjs --verify-command-crash "$log" "$log" || exit 1
  done
done
```

After the idle service restart, both the Mac executable and served
renderer matched the hashes above. Edge loaded the Vue workspace,
Activity, Metrics and composer. Live run
`6e0db273753a40e4819a56e1090c229c` failed with CantorServe HTTP 503
after 30.10 seconds, before a tool ran. This live run did not validate
the scripted repair or file inspection.

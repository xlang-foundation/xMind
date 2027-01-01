# Windows recovery after an interrupted command

## Method

The test used a dedicated local data folder and workspace under the
development checkout. No model or user project was involved. The opt-in
`xmind_interrupted_command_peer` target is a Windows GUI fixture without
a console or descendants. The package does not ship the fixture.

1. Configure a trusted test process profile for the fixture with the
   fixed argument `--record-and-wait`, a 75-second limit and no other
   arguments. Register a graph with a foreground `run_process` step and
   a dependent file read. Submit it from the packaged CLI to a new session.
2. Wait for the command to create a fresh numbered marker containing its
   PID. It flushes and closes the marker, then waits for 60 seconds. Verify
   its image, process birth, parent PID and absence of a visible window.
3. Terminate only the isolated server after matching its image, PID and
   creation time. Verify the command job exits, discovery is offline, and
   the marker remains. Reconnect from the CLI without resubmitting the run.
4. Inspect the root, children, operation and event tree. Verify the
   command stopped and inspect the marker files before reviewing. Exercise
   the one-shot and interactive review paths on separate runs. Compare
   events, operation receipts and files across subsequent restarts.

This targets a lost command result after an external effect. The graph
uses a native process tool. A separate crash of an xMind agent worker
requires a different test.

## Results and corrections

* With `58bc6c2a`, the first command wrote its marker under server 39096.
  Replacement 19152 answered the initial CLI status and child queries,
  then discovery timed out. The native view recorded
  `Access violation - no RTTI data!`. The server had published readiness
  before the embedded view finished loading. It stayed alive without a
  working discovery service. The failure logs were preserved before
  retiring this isolated process. The underlying RTTI exception was not
  independently localized.
* `bf786eb6` delayed profile, discovery and Windows service readiness until
  the embedded browser initialized. Its first packaged startup rejected
  the bundled assets because there was no explicit path override. It
  exited before readiness. `acb8bbbc` corrected the check. The replacement
  reported the web port on its first ready response and recovered the
  original failed root and child with one uncertain operation.
* Edge showed the missing-output warning, the stopped-process checkbox
  and a disabled release button. The CLI rejected the parent run ID and
  missing stop confirmation. These left the operation list byte-identical.
  The correct child-bound review recorded a failure with incomplete output.
  The open page still showed the review form after the CLI completed.
* `6c32652d` checks one uncertain operation per background refresh and
  requests a current snapshot when the operation changes. After upgrade,
  the first reviewed operation was byte-identical. A second independent
  run wrote one additional marker before server 40040 was interrupted.
  Server 41272 recovered both sessions at the same browser origin under
  a new generation. The interactive CLI recorded the second owner review.
  In the same open Edge tab the review controls disappeared and the
  expanded Activity summary changed to **reviewed** without reloading.
  The operation stayed failed and the UI identified incomplete output.
* For each root the original 14 events were retained in order. Review
  appended `operation.failed` and `operation.reconciled`. Each tree had
  one tool start and one failed child. Neither dependent read ran.
  Exactly two markers remained, containing the distinct command PIDs
  42204 and 39124. No existing operation or graph was resubmitted.

The full API description parsed with 17 operations and 61 resolved local
references. The required operation fields matched all four CLI samples
before and after review. This was a structural check of the documented
subset. Live review requests used the managed xlang3 IPC console.

## Final package

The x64 Release build at `7aac2450` used xlang3 `f9c86f71`. It also clarified
the last scheduling checkpoint on failed graphs. Windows CTest passed
96/96 native cases in 154.37 seconds. All native commands matched their
registrations. The other 101 registered cases use Node and were excluded.
The 7,705-entry inventory of native inputs, browser assets, shared renderer,
SDK, tools, test commands and binaries matched before and after the suite
and after the final Edge check.

| Artifact | SHA-256 |
| --- | --- |
| Inventory | `1fbac8cd9dd7b7e8144f24ddb47d343437f14e9739d1fa6963de5a7c95b96eca` |
| xmind.exe | `e0c034f39c668a893c8008f363b1ff6626a5bf28f9222328d4d1972785cbf88f` |
| Development package manifest | `adae210c82e542e5b8e44b94ac6d775ddbca636d69116761475c5215072babe5` |
| First event tree | `e4fb38db817003b6808edd68600ea9e55b126a93780e1109eaeebfbe7a9c08b1` |
| Second event tree | `1a3a54a0efe35e6a6720ba4550e6d91e68ca22397dd4d324c4420df5b64ecda2` |

The final isolated owner 20656 published port 63305 at readiness. Edge
showed both sessions with **failed · outcome unknown**, **not started**
and **reviewed**. Both original operation IDs matched. The event trees,
second child list and second reviewed operation list matched their prior
CLI responses byte for byte. The package and managed copy each verified
1,730 files. Only the isolated fixture was stopped. The original desktop
owner remained running.

The test does not cover service boot, other OS accounts, Linux or macOS.
The no-replay result applies to the two checked Windows foreground commands.
Recovery of pending approvals and queued work still needs separate coverage.

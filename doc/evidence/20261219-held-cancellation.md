# Queue cancellation during a provider outage

The browser and VS Code client now keep cancellation and receipt lookup on
the same origin, workspace route and submission store. A completed server
receipt remains valid when clearing the local pending ID fails. If that ID
survives, the next check reads the original queue and receipt before any
new admission. A storage error without a verified cancellation still fails.

The first eight tests in cancel970.before had five failures. Switching
origins or workspaces while DELETE was pending could lead to a receipt
lookup on the replacement connection. Switching workspaces during the
receipt lookup could return an obsolete result. Errors reading or clearing
local storage could hide a verified cancellation. The guard already
rejected switches during the initial authentication in that test setup.
The final ten cases also cover a switch during receipt authentication.

Run from the repository root with Node 26.

```sh
node --test extensions/vscode/tests/queue-cancellation.test.js
```

The Mac client, renderer and browser suite passed 1,244 tests with no
skips (browser970.log). The Linux ARM64 VM verified 547 tests with the
packaged extension and simulated editor host. See
editor-linux-20261220T071203Z-13505.serial. The 0.1.151 test VSIX had
SHA-256 25b0cfd9b942250fb5c4e444f30b4ba3fff855ed9b0e2304a1a3f7d3a7ed37ba.
Edge on the Mac also opened the Linux workspace, composer, Activity and
Metrics (ui970.result). Before and after the Mac owner restart the tracked
tables matched in both journals (state970.before and state970.after).

## Live Edge check during HTTP 503

This is an outage-specific check. It sends a real read-only request on
the configured model and queues a second read. A healthy model may
complete both reads and will not satisfy this fault test. Run from
the existing benchmark directory containing playwright-core with the
Mac owner on loopback port 56384 and the Vue workspace selected.

```sh
node "$root/Tools/check-held-cancellation-edge.mjs" "$w" "$d/multi378.sqlite"
```

In Mac session d30a4077 the provider returned 503. The follow-up stayed
on hold after reload. The first attempt to drop the cancellation reply
used a separate HTTP fetch and did not get a success status. The journal
still showed the original queued row (held970.log). The retry opened
the same session. Edge sent the actual request and the harness used
the DevTools protocol to interrupt only the response after HTTP 204.
Edge fetched the receipt once (GET 200). Edit cancelled prompt restored
the exact question without sending. The journal contained one failed run,
one cancelled input without a run ID and no operations. The source stayed
unchanged (held971.log). This test exercises recovery from a transport
failure. The local storage faults use the isolated client tests above.

The final script ran from start to finish in a fresh session fd713327
(held972.log). Run baf9d6cb returned 503. The second read remained
queued across reload until cancellation. Edge 159.0.4402.72 recorded
DELETE 204 then GET 200. All draft, run, operation and file assertions
passed. Neither 503 is a successful model response.

An independent query over the two run IDs found one user message per
session and exactly one each of tool.completed, budget.model_call.started,
model.http_response (503), budget.model_call.finished and run.failed
(503) per run. Neither journal contained an assistant reply or model.usage
for these runs. No second provider attempt was recorded.

The same editor test script with --emulate-x64 ran 547 passing tests
under Linux x64 Node 26.12.0 through QEMU user emulation in the ARM64 VM.
See editor-linux-20261220T071522Z-14210.serial. The 0.1.151 x64 VSIX
SHA-256 was eb5c1da548df83021100b4c8dbaa4abc13cec32d89cbe73df41f1e813a80452c.
This checked the extension, leaving the native x64 runtime and a real
Linux VS Code window outside the scope of this test.

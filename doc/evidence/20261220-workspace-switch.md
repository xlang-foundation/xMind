# Pending approvals and queued edits across workspace switches

The browser connection test reproduced both a decision and a queue
cancellation from the old view immediately after selecting a new project.
This demonstrates stale UI dispatch. It does not establish that a change
reached a different repository.

The browser now retires the previous controller before awaiting terminal
shutdown or workspace selection. Old proposal reads lose authority to
send a decision. While the selection is pending, the approval and inbox
controls are inert. Synchronous click guards also cover the interval before
the DOM observer runs. A rejected switch reactivates the original workspace
from its catalogue and preserves the draft.

## External Edge on macOS

Build the [controlled native fixture](20261220-repair-handoff.md) with
current UI assets. Use the existing Vue benchmark and its existing nested
xlang3 checkout on Mac. The guest uses temporary directories in RAM and
has no Git checkout. Run from the benchmark harness on Mac.

```sh
node "$repo/Tools/check-mac-handoff.mjs" "$build/Native/xmind-handoff-only" "$sdk" "$repo/views/browser" switch
```

On Linux run the handoff-switch case of Tools/check-linux-web.zsh with
--contracts. The targeted guest run used the existing ARM64 server image,
updated assets and the workspace-check marker. Both runs used Edge
159.0.4402.72 on Mac with real native tools and a scripted loopback model.

1. The CLI proposes creating clamp.cjs. In Edge queue a comment edit and
   enter another draft. Click Allow creation and hold the proposal GET.
2. Select the secondary workspace and hold selection before the backend.
   Release the GET. Require HTTP 200. Attempt clicks on the original
   controls, then release selection. Verify no proposal, queued item,
   draft or selected conversation appears in the second workspace.
3. Type a second draft. Return to Vue, check the original run, draft
   and inbox ID, then cancel the queue item. Verify zero decision POSTs.
   Review the original content and approve. Require one POST.
4. Check both journals read-only. Verify filesystem identities using the
   device and inode, a single completed run and successful creation, exact
   contents, two model calls, and a cancelled queue item without a run.
   Require zero sessions, runs, operations and inbox rows in the secondary
   journal and no secondary clamp.cjs.

| ARM64 owner | Session | Successful creation |
| --- | --- | --- |
| Mac 1129 | 7fa2861158855327c5a8ddcac2f739c3 | 36722147026c8b43e900845e037351d9 |
| Linux 1130 | e2579d4a5b006a605f2e38e9215e565c | ec7497a4fe73ff3e2a173003d8dd6458 |

Earlier trials 1123 and 1125 checked the pending controls before adding
the delayed GET. Trials 1126 and 1128 failed when the browser removed
a one-shot route. Trial 1127 could not locate a now-inert button by role.
The harness retains element handles and keeps interception installed
through both selections. Failed journals were retained.

Mac Git HEAD, status and diff hashes matched before and after cleanup
in both checkouts. Vue had no root AGENTS.md. The nested AGENTS.md hash
was unchanged. This does not verify instruction selection in the model
context or two concurrently executing projects. Live CantorServe,
Linux Git checkout coverage and Windows remain separate checks.

All 1,264 Mac browser and editor tests passed with zero skips. After
an idle restart, both served scripts matched their tested files and
Edge verified the session, workspace, composer, Activity and Metrics
on port 56384 (switch1131).

## Stop with two pending approvals

Set `EDGE_TEST_SWITCH_STOP=1` and run the [root guidance
scenario](20261220-root-guidance.md) with Mac mode `guidance` or
Linux mode `handoff-guidance`. This variant uses the existing Vue
benchmark and secondary workspace with a controlled TLS peer.

1. Leave the primary approval and queued prompt pending. Hold the
   workspace selection request and verify that Send and Stop are
   disabled. The browser unit test also invokes the Stop handler
   synchronously and checks recovery after a rejected switch.
2. Start a secondary creation. Click Stop with the approval visible.
   Edge intercepts HTTP 202 for the secondary run's cancellation.
   Hold the response while switching back to the primary workspace.
3. Release the response and click the retired control programmatically.
   Check the primary run, enabled Stop, draft and inbox ID. Remove
   the queued prompt separately. Use the original approval to verify
   stale guidance rejection and approve the refreshed creation.
4. Return to the secondary workspace. Check the saved draft, session
   and run, with no active Stop or approval. Expect one cancellation
   response. Inspect both databases, including a cancelled secondary
   run and operation, no secondary inbox entry and no secondary file.
   Check the primary file against the exact expected contents.

| Backend | Primary session | Cancelled secondary run |
| --- | --- | --- |
| Mac 1217 | b985c96e88b8251ef97b4f909d197824 | 80d14b085a604f5fa10d989ccc05db93 |
| Linux ARM64 1218 | 6f7a8dd1c0d39bab4e5c79d7adf43571 | 39b9d9248c69492091c787016a4cdca8 |

Mac Edge 159.0.4402.72 passed both. The first test expected HTTP 200
instead of 202 (1212). The old UI passed isolation (1213) but failed
the explicit disabled check during selection (1214). The targeted
test initially lacked the asset directory (1215) and passed with the
configured assets (1216). All 1,265 browser and editor tests passed
with zero skips (1219). All 3,109 manifest entries and 20 extra checks
matched. The idle Mac service restarted and passed the Edge startup
check (1220). Served chat.js SHA-256 was
cd0abe9e96dfcf2f3ba88b8c18e47f5faae401fe8db51536e1cc40251335a605.

This verifies cancellation during permission review. Cancellation
during a running process or live generation needs separate evidence.

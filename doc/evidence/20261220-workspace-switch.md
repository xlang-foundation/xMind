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

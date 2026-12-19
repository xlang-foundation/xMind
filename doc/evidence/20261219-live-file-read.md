# File reads during a model follow-up

## Correcting the earlier observation

In the [export check](20261219-export-inspection.md), the line about
missing declarations was saved message 9371, before the next user
message 9372. A filtered search across the entire page had included
that earlier response. It did not establish that the current activity
indicator was wrong. Inspect #turn-result directly for the active run.

## Renderer

The new renderer case initially received empty text after a completed
read. The shared UI now shows the most recent successful read with a
valid operation identifier, matching activity ID, digest, relative path
and positive line range on the selected run. This is a record of a past
read, not a guarantee the file is unchanged. No source content is copied
into the status. The test also covers foreign and replayed events,
invalid metadata, Unicode paths, run switches and terminal cleanup.

Use the [browser test environment](20261219-edge-replayed-wait.md)
and copy extensions/vscode/media/chat.js to the matching private UI
asset before starting the idle host. The served chat.js SHA-256 was
`763fe0216f3fc2b7086acae83365581350ffc263666fe9b88b5da2adbf05ade9`.
Run `node --test views/browser/tests/*.test.cjs extensions/vscode/tests/renderer.test.js`.
All 650 passed with zero skipped in 20.17 seconds. This tests the shared
renderer and browser suites. Installed editor verification remains open.

## External Edge

Use the same Mac, isolated native build, Vue workspace, session, Default
access and CantorServe configuration as the export check. Send once in
headless Microsoft Edge 159.0.4402.55.

> Read packages/shared/dist/shared.d.ts and tell me the exact exported signature of isBinaryString. Explain what the declaration alone cannot prove. No changes or commands.

Run `ed56a06cbb764c20ad5e3c8c7dd71dcc` received one POST /v1/runs.
At 09:57:09 UTC the original window displayed “Last read ·
packages/shared/dist/shared.d.ts · lines 1–101”. A fresh Edge context
selected the same session at 09:57:23 and reloaded at 09:57:25.
Both observations matched while running, with zero submissions from
that context. Event 131174 recorded offset 1, 101 lines and more
available. Independent SHA-256 and tracked diff matched the preceding
export check. Line 51 contains the requested signature.

The same label remained visible during Writing response at 09:57:53.
Completion event 131527 cleared and hid the receipt, and Send returned.
Saved message 9405 quoted line 51 verbatim, distinguishing declared types
from runtime validation. One provider request recorded 2,308 input, 387
output and zero cached tokens, first token 44,722 ms and elapsed 117,469
ms. No command or mutation operations were recorded. The Vue tracked
diff digest remained unchanged after completion. This run checks the
read-only follow-up and reconnect, not the latency of other workflows.

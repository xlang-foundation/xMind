# Root instructions across two active projects

The POSIX coding agent previously bound attached skills, but did not
read the root AGENTS.md. The new agent reads an optional root file,
includes its text in the model request and records source metadata in
the run and approval. It rechecks the file identity and SHA-256 before
model calls and through the existing tool approval precondition. An
initially missing file must still be absent. A changed file invalidates
the proposal. Root guidance adds no access rights.

## Reproduction

Use the [workspace switch procedure](20261220-workspace-switch.md) with
`guidance` in place of `switch` and `handoff-guidance` in place of
`handoff-switch`. Use the existing Vue benchmark with no root AGENTS.md,
clamp.cjs or clamp test files, and an xlang3 checkout with root instructions.
The fixture creates temporary Vue files exclusively and cleans them up
only after checking their contents. The Linux guest uses an in-memory
second root with fixture instructions. The native CLI submits the first
turn. Headless Microsoft Edge 159.0.4402.72 on the Mac handles the queue,
switches, second project prompt, decisions and follow-up through the
real UI. The controlled provider checks message content locally.

1. Leave a Vue file creation awaiting approval. Queue an edit and
   type a draft. Delay its approval GET until workspace selection starts.
2. Select xlang3 and request a separate file creation. The original
   approval must remain pending. Check that the second model request
   contains only the second project's instructions. Introduce the Vue
   root file while its original edit is pending. Deny the xlang3 edit.
3. Return to Vue. Check draft and inbox identity. Cancel the queued
   edit. Approve the stale proposal. Expect no file and a visible
   AGENTS.md change explanation. Require both diagnostic watch replay
   and session usage to report repository_guidance_changed.
4. Request a fresh edit. Check the new Vue guidance on both remaining
   provider requests, with no xlang3 instructions. Approve once.
   Verify exact contents, four total model requests, two original-root
   runs, one cancelled secondary run, matching source metadata and no
   file in the secondary workspace.

| ARM64 backend | Session | Fresh successful run |
| --- | --- | --- |
| Mac 1137 | 85500aef39c50837f1edacfa105416a7 | 8256344330bf4293a66e74ca0be0cfd3 |
| Linux 1138 | 3ee16cf12599492d992fa89ca5bc33c8 | ca3761aacbe5409cb13333e9f9ec0ccb |

The Mac Git HEAD, status, diff and root instruction hashes matched
before and after in both checkouts. The Linux guest also passed the
original workspace switch test. Both native command contracts (1135)
tested absent, malformed and oversized files, symlinks including a
dangling target, hard links, directories, cancellation and same-content
replacement with a new file identity.

## Application checks and scope

The application CLI contract passed with the Mac executable (1139) and
Linux VM (1140). Both validated emitted watch JSONL records. Observer
termination used SIGTERM on Mac and SIGKILL in Linux. Both left the
backend run intact. The idle event tests detached after 15,323 ms and
15,289 ms respectively. The two-workspace Edge tests separately compared
watch and usage diagnostics with the failed proposal's journal.

| Incremental artifact | SHA-256 |
| --- | --- |
| Mac service | `f415aaaff771d0876ac19e8c2058d3d4ea9c23f582e1babc0839bcff8811d2c7` |
| Mac loopback test executable | `31f3cf70608785359e50debebc4a4737b1dcc9821889a600da737668869e20f8` |
| Linux guest executable | `cb4b187707cb96af63d4ec9655d920ce47ab9a2b0eb846f047c709bd55576378` |

This check covers root files in separately selected workspaces. It
does not implement nested instruction inheritance within a workspace.
Linux Git checkout coverage, live provider behavior and packaged
release validation remain open.

The initial browser suite (1141) found that Metrics lacked text for
the new public stop codes. After adding labels for all four guidance
failures, the full Mac browser and editor suite passed 1,265 tests
with zero skips. The final Edge guidance repeats succeeded on Mac
(session f7ee062fe64c7f44a3b773e8c1d55d99) and Linux
(session 4f08a3a1bdf3f710464721c70dfed436). The idle Mac service was
then updated on port 56384. The binary and renderer matched the tested
copies. Edge confirmed the session, workspace, composer, Activity and
Metrics.

The post-update live Mac Vue run `51683f7643eb4a86b0c1a3fc824c861c`
recorded the absent root source and read tsconfig.json. CantorServe
request `50b7f3cb04d64e44a22a81aa2b658242` returned HTTP 503 after
38.65 seconds. The run failed with provider_http_error and zero
effect operations.

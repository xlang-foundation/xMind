# Stop a foreground command and review its effects

Use the [native handoff setup](20261220-repair-handoff.md) with mode
`stop-command` in Tools/check-mac-handoff.mjs or `handoff-stop-command`
in Tools/check-linux-web.zsh. The controlled TLS peer drives the native
agent. Edge 159.0.4402.72 runs on the Mac against both backends.

1. Approve clamp.cjs and request one run of node --test reversed.test.cjs.
   The test writes its own and its parent's PIDs to a new marker and
   waits 30 seconds. Require both PIDs alive, a running turn and one
   executing operation before clicking Stop.
2. Observe one cancellation POST for the selected run. Verify the
   cancelled turn and command in Activity immediately and after reload.
3. Request node --test clamp.test.cjs. Check both PIDs are gone,
   the marker and source contents match, and the saved receipt reports
   a retired process tree and complete capture. Require the operation
   to remain uncertain. Check the new request is blocked before approval.
4. Follow Inspect earlier operation. Check the saved output, enter an
   inspection note and verify the release button still requires explicit
   acknowledgement. Release only the test command's hold. Verify the
   reviewed notice and cancelled heading before and after reload.
5. Send a fresh request and approve it. Require five passing tests from
   the tool result, one review event and four CLI turns with 2, 1, 1
   and 2 provider requests. The original command stays cancelled.
   The reviewed operation record is marked failed in storage.

| Backend | Cancelled run | PIDs | Stop control hidden | PID check by |
| --- | --- | --- | --- | --- |
| Mac 1223 | 4414464173784719888476e25dced83b | 72358, 72359 | 819 ms | 1,108 ms |
| Linux ARM64 1224 | ef89d6dd91be407f99b3018c24b4c604 | 494, 500 | 1,825 ms | 2,473 ms |

The UI timer begins at the click. The independent check spans the
pre-click observation through the next model request, including a page
reload. These single runs do not measure precise process exit latency.
The Mac benchmark Git status and diff matched before and after.

All 1,266 browser and editor tests passed without skips (1225).
The 3,109 manifest entries and 22 additional checks matched. Edge
verified startup after an idle Mac service restart (1226). Served
chat.js SHA-256 was
ce9a3fc7ba2327762f820f4eecab37e8454c355c7ac1a54364ab3435f72ee86a.
Live generation, persistent servers and switching projects during a
running command need separate evidence.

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

## Stop while switching workspaces

Use the same two launchers above. Each stop-command scenario now opens
the xlang3 workspace while Node is running in Vue. Edge checks that
the second workspace has no Stop button or command transcript for the
original session. Returning to Vue restores the original session and
run ID with no cancellation sent.

Set `EDGE_TEST_SWITCH_STOP=command` in the Edge launcher's environment
to also hold the real cancellation POST until the user starts another
switch to xlang3. In the original Mac failure (switch1537, run
8436fa08b50b424b80dc783875a3bfd3), the switch completed first and the
native server rejected the delayed request with HTTP 409. The fixture
shut down the runtime. That run provides no evidence of a successful Stop.

The browser now retires the old controller immediately and waits for
its dispatched cancellation requests to settle before changing native
workspace selection. Requests retain the client's existing deadline.
There is no automatic replay on rejection or timeout. A failed request
can leave the command running. The controller regression covers two
different runs, a duplicate Stop and a lost response during disposal.

| Backend | Log | Scenario | Cancelled run | Parent and child PIDs |
| --- | --- | --- | --- | --- |
| Mac | switch1535 | round trip | 5d67a12c386042b4836786454c1d0ac2 | 19501, 19502 |
| Linux ARM64 | switch1536 | round trip | 04d7a71cc0e541a58b389916a2c5fbcb | 495, 502 |
| Mac | switch1538 | delayed Stop | 0a0bee0b39fb412bb6973ddac154f40c | 19852, 19853 |
| Linux ARM64 | switch1539 | delayed Stop | f55827568ad14411bd1cbed010e06914 | 492, 498 |

The round trips preceded the fix. Both delayed cases observed HTTP 202
before the workspace selection POST. Check EDGE COMMAND DELAY PASS,
EDGE COMMAND STOP PASS and COMMAND STOP JOURNAL PASS. Each run sent
one cancellation for the original ID. Both PIDs were gone by the
independent check, the command stayed cancelled across reload, and
quarantine required review before a new approved command passed five
tests. Git snapshots matched on Mac. The binaries were the same as in
[the context tests](20261220-context-retry.md#larger-context-windows).
This uses a controlled model and real local command processes.

The first broad suite launch omitted the xlang3 fixture settings
(suites1540, 21 setup failures). Using the documented [embedded
runtime](20261217-editor-auth.md) and serial execution, suites1542
passed all 1,275 tests without skips. The idle Mac service restarted
and Edge connected with Send enabled. Served browser.js SHA-256 was
`de0f1db76bda2031ca5621302f2021c7b1eb2e0496ff5ddfd5fcea3dc5e18f7f`.

## Lost Stop requests and replies

The Mac regression switch1544 dropped the cancellation request for run
5694c45427384681b87c3c50ffaba73b. The workspace switched and Edge
timed out waiting for a warning. The old controller had already retired,
so its error handler could no longer reach the visible view.

Repeat stop-command with the environment settings below. Edge uses CDP
to pause the original cancellation at the request or response stage,
starts the workspace switch and fails that browser request. The model
is a controlled TLS peer. The runtime, Node command and child are real.

| Target | EDGE_TEST_SWITCH_STOP | Log | Run | PIDs |
| --- | --- | --- | --- | --- |
| Mac | lost-stop | switch1545 | dba1f508feeb447d8ae14efea981a436 | 20648, 20649 |
| Mac | lost-ack | switch1546 | 850b27f68ba54bd2b41f2804fe81acc4 | 20717, 20718 |
| Linux ARM64 | lost-stop | switch1547 | d3ad27aa7fa641e1a912eeea4d5a5693 | 488, 494 |
| Linux ARM64 | lost-ack | switch1548 | 279176a0ee974eb098a1c6a9dd065ab0 | 494, 500 |

All four passed EDGE STOP LOSS PASS and COMMAND STOP JOURNAL PASS.
Edge showed a dismissible warning in xlang3 with the original Vue
workspace and run prefix. It gave no Stop control for Vue in xlang3.
With lost-stop, returning to Vue restored the running command. A second
explicit click sent the only request that reached the server. With
lost-ack, Edge intercepted HTTP 202 and returned to a cancelled turn
without replay. Each CLI watch contained one cancellation. Both PIDs
were gone, and the five tests passed on a newly approved command after
review. Git snapshots matched for Vue and xlang3 on Mac.

The warning lasts in the current page until dismissed or disconnected.
It reports uncertainty at switch time. Reloading the original turn
shows its recorded outcome. This check does not establish recovery
from a provider outage. Live model discovery still returned HTTP 504
after 30,444 ms in Edge (availability1543).

All 1,275 browser and editor tests passed with no skips (suites1549).
After idle Mac restart 1550 Edge connected to the Vue benchmark with
Send enabled. Served browser.js SHA-256 matched
`d604ea30b54b4ebc4688e60424afc56a2194f3507007f351cb8151b41875142f`.

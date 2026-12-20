# Keeping the selected tab through navigation

## Failure and fix

A managed Edge click reached the destination, but the next request
sometimes omitted browser_use. Mac 1343 rejected the resulting tool
call. Checks 1344 and 1345 caught the missing tool before dispatch,
1346 and 1347 passed, and 1348 confirmed the same target ID and correct
destination despite the failure. In the isolated diagnostic build
1350, Target.getTargetInfo returned the original ID, type page and a
zero-length URL. The native liveness check revoked the tab. A separate
read of the disposable browser showed the expected page. No diagnostic
logging was included in the fixed build.

The native liveness probe now checks the same endpoint and target once
more after 50 ms only for an explicitly empty URL on the same page ID.
No action is repeated. A changed ID, a non-page target, a missing URL
or a disallowed URL fails immediately. Two empty observations revoke
access. The existing check for a concurrent change of binding remains.

## Repeat on Mac

From the private Vue benchmark state directory run
`node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" browser-managed`
and repeat with `browser-existing`. Use the test-only handoff program,
the SDK bin directory and browser sources. The [driver](../../Tools/browser-handoff.mjs)
uses a controlled model and two real Edge windows running headlessly.
Playwright drives the xMind shell. The native browser MCP peer performs
the approved page actions via CDP. Each action's literal arguments
are checked before approval and again against SQLite.

Create a session, share a tab in Settings and read a pending build.
Reload, ask to click Reveal and read the result, then reload again.
Require exactly one request to the destination, a fresh marker in
the observed heading and final answer, successful operation receipts
and matching session IDs in BROWSER EDGE PASS and BROWSER JOURNAL PASS.
In existing-browser mode, keep a second test tab in front. Check its
marker never reached the model, its control was unused and both pages
survived disconnect. The driver closes its own test browser afterward.

| Mac log | Mode | Session | CLI requests by turn |
| --- | --- | --- | --- |
| switch1352 | Managed | f5f4b95e1603266e8d1c1203f4acf800 | 3, 4 |
| switch1353 | Managed | 32ea7393ff89dc8708e3101942c08d61 | 3, 4 |
| switch1354 | Managed | 3ae421bde550c4d15483ae2307ed08ce | 3, 4 |
| switch1355 | Existing | 3bee5a2d2cc587aca53b30ac851765b5 | 2, 4 |

The first existing-browser attempt 1341 timed out in tab selection.
A fresh session created with /new passed in 1342. The final sequence
above used Edge 159.0.4402.72. Both native Mac contracts
(xmind_browser_session_contract and xmind_browser_edge_contract) passed.
The test executable SHA-256 was
`83d4eb44f4521900887b760891f0f11f6e4f59926a4a34e833345d0b483a07f4`.
The updated Mac development service SHA-256 was
`6bd998af692a49f63fc06da009cf71ce06dfc846c7134611ae463e1011b8dd63`.
Edge passed the post-restart check on port 56384 (mac1360.result).

## Linux ARM64

The initial ad hoc guest 1356 failed to execute the test. A dedicated
image with loopback enabled passed in 1357. The Linux journal launcher
now includes browser_session. The focused rerun 1359 built that target
from the generated Ninja graph, booted the guest and recorded
`XMIND WAIT /browser_session status=0` and `XMIND GUEST PASS`.
This exercises a simulated CDP endpoint. A separate two-turn Git
inspection in the rebuilt Linux runtime passed through external Mac
Edge (1358, session 290cff31cb1d36f248adea95d81b7a2c).

The complete Linux journal suite, real browser processes on Linux,
live model decisions and Windows qualification remain separate checks.

After deployment the separate live Edge probe 1361 received HTTP 504
during CantorServe model discovery in 30,461 ms. Send remained enabled
and the selected model was unchanged.

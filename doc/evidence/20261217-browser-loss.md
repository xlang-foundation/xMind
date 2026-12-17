# Managed Edge loss and WebUI reconnect on macOS

Tested on 2026-12-17 in the existing vue-benchmark workspace with the
local xMind WebUI, external Microsoft Edge and CantorServe gpt-oss-120b-4080x2.
Session `1ef86f4bea0a34285dded58786050d3b` retains both attempts.

## Losing a browser before approval

1. Start an isolated visible managed Edge from Settings with login retention
   and screenshots off. Select the blank tab.
2. Send “Using only the attached browser tab, open http://127.0.0.1:5173/
   and tell me the fourth and fifth names listed on the page. Do not read
   files or run commands.”
3. Leave navigation pending. After verifying the managed child process,
   profile, start time and listening port, terminate only that test browser
   with SIGTERM. Leave the Edge window running xMind open.
4. Check the approval controls disappear and Send returns. Run
   `8f459d3b3186450a8dc72c290beb648f` recorded one model request, then
   operation `97ad7da729a9f10238dca3a38a598b30` moved from awaiting approval
   to cancelled without executing. The run failed with `browser_binding_changed`.
5. Disconnect the unavailable browser, start a fresh managed Edge and ask
   the same question ending at “page.” Omitting the final restriction
   exercised explicit navigation and snapshot before inference. This was
   a new turn with fresh approvals for those two operations.
6. Run `b9d77de149ab455483cb5f64af19ef0f` completed. Bai Jingting and
   Bai Yu (actor) matched rows four and five in the independent Edge tab.
   The UI showed one request, 4,106 input, 105 output, 0 cached, 4,211 total
   and 1m 32.9s. Close the managed browser and verify Disconnected.

After restart, Tools/check-session-usage.mjs and Tools/check-session-watch.mjs
agreed on 16 turns, 24 requests, 3 retries, 71,571 input and 3,076 output
tokens. All 24 reported zero cached tokens. Direct CLI watch of turn 15
returned the saved failure reason and exit 1. The session retained six failures.

## Background refresh

Before the change, an idle Edge tab retained “Failed to fetch” after a
restart while a fresh tab worked. Session and approval refreshes now share
a separate notice. Each clears its own failure after a successful read.

Run from the repository root with browser assets built and dependencies installed.

```sh
node --test views/browser/tests/{controller,connection,layout,classic-script}.test.cjs
```

All 254 passed using XMIND_BROWSER_TEST_ASSETS pointing at the staged UI.
The connection fixture forces both scheduled reads offline, recovers them
separately and checks the draft, action error and absence of session writes.
The controller test checks stale completions and unrelated TypeErrors.

For the live check, stop the preview in xMind, verify the runtime is idle,
load the updated UI, type an unsent draft and restart the local runtime.
Both Edge tabs recovered without a lingering error. The draft remained
and the run count stayed at 1,523. Comparing pre-restart rows against the
reopened database found no differences in runs, operations, events or
session_inbox. Clear the test draft and use the same tab to start the cinema
preview with explicit approval. Edge verified HTTP 200 and 1,593 entries.

The short restart did not establish whether both polls missed a response.
The forced outage is covered by the fixture. Closing a window while its
browser process survives and Linux and Windows behavior remain unverified.

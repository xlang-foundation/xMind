# Live updates while loading older messages

At bb094ab0 all four new pager tests failed. A busy flag suppressed refreshes
during other reads. An older page also occupied the same command queue as
Send in both clients. A failed page could leave its button disabled.

The new shared client permits a latest-page refresh during an older read,
checks the older cursor before applying it, and coalesces overlapping refresh
requests into one subsequent fetch per burst. Changing sessions invalidates
pending work. Both clients handle older-page requests outside the command
queue. A failed read offers a retry without displaying raw transport errors.

## External Edge on macOS arm64

Set XMIND_BROWSER_TEST_ASSETS to the generated UI and start
`node views/browser/tests/reconnect-edge.mjs --long-activity --late-activity --history-race`.
Open the printed URL and click Load older messages. The fixture held the
request before msg_3. Edge showed 40 messages numbered 3–42. Press Enter
in the fixture terminal. Edge displayed all 41 rows from 3–43 while the
button still read Loading older messages. Press Enter again to return
HTTP 503. Edge retained 3–43 and enabled Retry loading older messages.
One click restored 1–43 exactly once in ascending order and removed the
button. This test used simulated history and a delayed operation event.
The final reply and metrics case was tested separately at the pager level.

## Client and package checks

With the native fixture configured, run
`node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs`.
All 1,095 tests passed in 20.64 seconds with zero skips. Both host tests
accepted exactly one queued Send before the older request was released.
The manual Edge fixture above was added after this run. The local xMind
server on port 52337 served the exact client.js, chat.js and browser.js
from this change.

In the [isolated VS Code profile](20261216-installed-handoff.md#setup)
the previous 0.1.123 installation matched its pinned VSIX. We retained
that archive and installed the locally built unsigned 0.1.124 darwin-arm64
external package. Only 0.1.124 was listed. The installer emitted DEP0169
for url.parse(). Both verification passes matched all 25 files. The
extension host, client, renderer and stylesheet matched the checkout.

```sh
set -e
d="$PWD/.agentflow/macos-web-capability"
installed="$d/editor-extensions/agentflow-local.agentflow-0.1.124"
archive="$d/xmind-0.1.124-darwin-arm64.vsix"
digest=cd3697c450c60abdcd5d770b95500245b1f1717b233600861da2d2c7e91ab79d
node extensions/vscode/scripts/verify-installed-client.mjs "$archive" "$digest" "$installed"
XMIND_TEST_RENDERER_ROOT="$installed" node --test extensions/vscode/tests/history-concurrency.test.js extensions/vscode/tests/renderer.test.js
node extensions/vscode/scripts/verify-installed-client.mjs "$archive" "$digest" "$installed"
```

All 276 installed-code checks passed in 3.68 seconds. They used a test DOM
and controlled page responses. A connected desktop sidebar and a new
CantorServe coding run remain outside the scope of this evidence.

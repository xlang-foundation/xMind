# Send and Queue after undo on macOS

Before the fix, editing a prompt and restoring its exact text cleared an
unconfirmed submission ID. The connection tests reproduced Send replacing
Check run and Check queue after session expiry. During an outstanding POST,
the same edit sequence also left reload recovery empty with and without an
attached file. No duplicate model call was needed to expose the unsafe path.

The shared renderer now retains the last unresolved ID for its original
draft and selects it only for matching text. A new submission supersedes
that lookup. A changed draft stays editable. An acknowledgement still
uses the revision to avoid clearing newer work.

Run from the repository root with browser assets matching the current build.

```sh
XMIND_BROWSER_TEST_ASSETS=.agentflow/macos-web-capability/ui node --test views/browser/tests/connection.test.cjs extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
```

403 tests passed. The connection fixtures simulate dropped admissions and
authentication expiry. They check the original ID, exactly one POST, a
read-only lookup and reload with original file references. The renderer
tests also cover editing before the lost acknowledgement arrives, undo,
and typing a different draft before the lookup succeeds.

External Edge loaded the updated local service on port 52337 after an
idle restart. Served chat.js SHA-256
`c1ce4cb32c73ef5fdd8246a3f7d1f3a1708c99fedb488ae5ae0b37bc8ecc6c6c`.
Default permissions. The existing cinema session accepted one local
/server start on 5173. Run `ca6d345aeb5446e4b02387f34a53ddfe`,
operation `361c57be55e79a72c2e7904520ce5982`. Edge showed HTTP 200
and zero model requests. The served index matched cinema/index.html
byte for byte. The prior C++ session retained turn eight with four requests
and 16,338 tokens. Live Edge did not inject the dropped acknowledgement.
Installed VS Code and other operating systems remain unverified for this fix.

## Live Edge follow-up with response loss

Session `0dd4298ea08fdf213fe56bd21133d836`, vue-benchmark, Default,
CantorServe gpt-oss-120b-4080x2, native service on 52337. The earlier
renderer and connection tests were followed by a real two-turn run.

Use only a disposable benchmark WebUI asset copy. Generate the temporary
browser.js from the checkout with this command (stdout is the asset).

```sh
sed 's/^async function browserFetch(/async function normalFetch(/' views/browser/browser.js |
  sed '/^async function normalFetch(/r views/browser/tests/receipt-loss.fixture.js'
```

The [transport fixture](../../views/browser/tests/receipt-loss.fixture.js)
discards successful response bodies before decoding for the two exact
questions and their first automatic lookups. The original requests still
reach the backend. It does not issue requests or control the page.
An initial test adapter rejected relative URLs on connection. Resolving
against the page origin fixed the adapter before sending any prompt.
The corrected temporary asset SHA-256 was
`d8b647169e9f1e06b5ca5800af7d5c6582de68e4185eb13d8e014d0f63039cc0`.

1. Reload Edge, use /new, then Send the fixture's first question once.
   The alert said Send unconfirmed. Type x at the end and undo with Cmd+Z.
   Queue changed back to Check run. Click Check run once.
2. During generation queue the second question. After Queue unconfirmed,
   repeat the edit and Undo. Queue changed back to Check queue.
3. Restore the unmodified browser.js in the asset copy, load /ui/ to
   refresh the server asset cache and verify the served bytes against
   the checkout (SHA-256
   `efb277a0467924f43dda3bf3b0e96027a83d3873eb95a78f82030fcd5609d92a`).
   Reload Edge. Check queue persisted. Click it once. The composer cleared
   and the queue showed one item with a cancellation control.
4. Inspect runs, session_inbox, events and operations by session in the
   local SQLite journal. Compare the final Metrics display after reload.

The original run was `57782767ea8c4f4d967f2e2634aaae65`.
The single queued item `inbox_de99a6136218448bbed2d1a5af3854e1`
transitioned from queued to claimed by `9e939d39631c127a975c42bee9e80026`.
Edge displayed 26 for the first answer and Waiting for first token for
the follow-up. Both transitions happened without another Send.

The final journal contained exactly two completed runs, one inbox row,
two model starts, two usage records and no tool operations. Reloaded Edge
showed both correct answers. Expanded Metrics matched the journal at
display precision.

| Turn | Answer | Input | Output | Cached | First token ms | Model ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | 26 | 1,813 | 51 | 0 | 72,815 | 73,215 |
| Queued | 31 | 1,846 | 40 | 0 | 37,333 | 37,621 |

Session totals were 3,750 tokens, 1m 50.8s model time and 1m 50.9s
turn time. This demonstrates one admission per prompt. No network trace
was taken to count raw POST attempts. The fault occurred in the temporary
browser transport after response headers arrived. The native service,
renderer, provider and host network configuration were unchanged.

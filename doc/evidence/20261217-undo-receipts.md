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

## Attachment changes during receipt recovery

The editor used the current attachment list to check an older submission.
Both host cases failed when the user had staged next.cpp. A separate
client test showed an explicit mismatched lookup consumed the saved ID.
The renderer also dropped a freshly reattached keep.cpp because it had
the same path as a file from the original submission.

The editor now uses the original snapshot only for explicit receipt checks.
A new admission still uses host-selected files. An explicit lookup with
mismatched attachments preserves the ID. The shared renderer tracks which
files stayed continuously staged when the host sends a cloned list.

From the checkout, using the existing isolated Apple Silicon profile
described in [installed VS Code](20261215-installed-external-vsix.md).

```sh
d="$PWD/.agentflow/macos-web-capability"
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test extensions/vscode/tests/*.test.js views/browser/tests/{connection,layout}.test.cjs
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$d/xmind-0.1.129-darwin-arm64.vsix" 0.1.129
```

The first build 0.1.128 passed 916 checks before the same-path case.
0.1.129 passed 917 with zero skips. VSIX SHA-256
`f89930740af2d845634e35ba85b12af092b64e98444dee25b31f3d19243c4548`.
The VS Code CLI installed both upgrades. Each installation matched all
25 payload files and .vsixmanifest after excluding installer-added
package.json __metadata. The 168 extension-host tests also passed against
each installation by resolving ../ imports and extension.js to the
installed directory and plan-fixture to the original test directory.
These exercise installed code with simulated editor APIs. A live editor
interaction with changing attachments remains open.

In Edge, repeat the response-loss exercise in the same session with this
replacement first fixture prompt and attach streak.cpp via Files.

> Read the attached streak.cpp. Which system calls does its invalid-input self-test use to start and wait for the child? Answer briefly, with no edits or commands.

After Send unconfirmed, remove streak.cpp and attach it again. Check run
cleared the prompt, returned to Queue and left Remove streak.cpp visible.
Remove the new test attachment. Restore the normal browser.js as above.
The test transport asset SHA-256 was
`baf232622106f53d8db6118b31a397899db7795512887f4167fef8ff21e9b745`.

Reloaded Edge showed one additional completed turn
`c96dfc716f1f44b6aa32ac8f346a2ce6` with one model request and no
operations. The answer “fork, waitpid” matched lines 83 and 93.
Source SHA-256 remained
`101aefe372ccfa41a28f24da779e13082ebb28de4e985fe1204c152ee3c5aa10`.
Expanded usage matched 2,905 input, 55 output, zero cached, 57,141 ms
to first token and 57,830 ms model time. The correct response is
consistent with the attachment. There was no separate file-read operation.

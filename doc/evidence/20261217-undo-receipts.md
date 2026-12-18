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

## Installed VS Code and Edge on the same Mac

Use the installed external client 0.1.129 from the previous section with
[the isolated bootstrap](20261215-installed-external-vsix.md). The test
entry point [vscode-lost-receipt.cjs](../../Tools/vscode-lost-receipt.cjs)
now verifies the installed extension path and loads that installation's
client module. Use an inert driver manifest in the isolated profile as
extensionDevelopmentPath. Supply XMIND_UI_INSTALLED_PATH, the one-use
private pipe, in-memory secrets, the loopback origin, an unused ready
path and XMIND_TEST_SESSION=0dd4298ea08fdf213fe56bd21133d836.
Set XMIND_TEST_PROMPT_SHA256 to the UTF-8 digest of the first question
without a newline. Leave XMIND_TEST_QUEUE unset. Keep the session idle
until the test reports armed. Default access, CantorServe gpt-oss-120b-4080x2.

1. The installed sidebar restored the first three turns. Attach streak.cpp
   in the native file chooser. Send once.

   > Read the attached streak.cpp. Which header declares waitpid, and what invalid string does the self-test pass to the parser? No edits or commands.

2. The fault log recorded admission_reply_dropped and first_lookup_unavailable
   for `840088cb19114a2590610277a4a1a3a8`. Remove streak.cpp from the composer,
   attach bitcount.cpp and click Check run. The selected ID stayed the same,
   the text cleared and Remove bitcount.cpp remained visible. Queue once.

   > Now read bitcount.cpp. What input format does it accept, and how does it count set bits? Answer in two sentences. No edits or commands.

3. The sidebar showed one queued item with one file. The journal recorded
   `inbox_261716ea0acfe25d9924f9d510063efc` with only bitcount.cpp, claimed
   by `cc1438a8506394226c90efb7b052b533`. Both clients showed the first
   attachment on turn four and only the second attachment on turn five.
   There were five runs in total, no new tool operations and one model
   request per new turn.

| Turn | Input | Output | Cached | First token ms | Model ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4 | 1,825 | 63 | 0 | 36,088 | 39,709 |
| 5 | 1,767 | 130 | 0 | 36,082 | 44,310 |

The installed sidebar showed 10,495 session tokens. Both clients showed
4m 12.8s total turn time and the same turn counts and usage. The first
answer matched sys/wait.h and bad_input on lines 5 and 86 of streak.cpp.
The second identified unsigned decimal uint64 input, --self-test and
counting the low bit before each right shift. Verified against the parser,
main and count_bits in bitcount.cpp (SHA-256
`c7fbd0f913801c8676b5188c3a72b524be1418e757c1f931fd300025dd125465`).

This was an interactive observation. The editor's extension host logged
exit 0 on manual quit. The outer test launcher exited 1 because the
interactive test waits indefinitely. The queue acknowledgement was intact.
A fresh editor process recovering an interrupted attached prompt remains
a separate check.

## No-tools policy regression on macOS

The first two questions ended with “Answer briefly without tools.”
Both completed without operations, but their saved limits showed
1,800,000 ms, the coding budget. The parser test for those exact
questions failed at requested_source_contract.cpp line 606. The policy
now recognizes bounded answer, reply and respond directives with
briefly, concisely or directly. Tests distinguish quoted phrases,
conditional wording and questions. The POSIX agent uses answer_only to
remove tools and suppress local command routing.

Using the previous isolated Mac build with the updated source_observation.hpp
and requested_source_contract.cpp, run the following.

```sh
cmake --build "$build" --target xmind_requested_source_contract xmind -j 4
ctest --test-dir "$build" -R '^(native_(requested_source|posix_commands|chat_provider|application_cli|web_request_queue|web_stream|permission_grants)|model_request)_contract$' --output-on-failure
```

All eight passed in 54.33s. The build retained compiler and duplicate
library warnings. Deployed executable SHA-256
`6200e24286c249a8b0eee0c82b4b1d9d8b0b67ead701358b2e24a6e470446229`.
After restart, send in the same Edge session under Default permissions.

> How many set bits are in the decimal number 42? Answer briefly without tools.

Run `61d8a59d5f914a73a40f952408b14b01` answered 3 (binary 101010).
One request, 540 input, 26 output, zero cached, first token 12,143 ms,
model 12,369 ms, turn 12.39s. Edge and the journal showed a 600,000 ms
run budget and no tool operations. The contract verifies the policy flag.
The shorter budget alone does not establish policy enforcement on other OSes.

The first cinema restart `24ca2f2e648f4b19945358f222b390d1` failed
with port 5173 occupied. The old Node listener returned an empty reply
and exited. After confirming the port was free, a new reviewed operation
`c032897aaa4a73a711583cac66967769` returned HTTP 200. The served
index matched cinema/index.html byte for byte. Cleanup on backend
restart needs further investigation.

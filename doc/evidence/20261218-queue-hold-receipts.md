# R1 and R2 — queue recovery on macOS, 2026-12-18

A single receipt could omit the reason shown by the session queue. Both now
evaluate the same preceding queue metadata. A recovered CLI or editor
request can distinguish an earlier held prompt, failed turn, changed or
unverified workspace and unavailable provider key. The receipt excludes
prompt text and attachments.

## Reproduce in external Edge

On macOS arm64, open the existing Vue benchmark C++ conversation
`53571cb5d4128b4db2d7c2fb849a1ea9` with Default access and CantorServe
`gpt-oss-120b-4080x2`. Start a no-tools question about why the mixed-sign
tests require exit 2. While it runs, queue a comment edit to intervals.mk,
then a no-tools question asking for an example of another shell exit status.
Switch to the preview conversation, verify no queue appears there, return,
cancel only the edit and reload. Only the second question remained.

| Submission | Journal outcome |
| --- | --- |
| Initial question | ecb7c543d4f44f8f91aa94308bc53aee completed |
| inbox_2f43343d2e4a4a0b8f3abe146deb01ab | Cancelled without a run ID |
| inbox_272b2b25387346149d7fc62edf08a5a8 | Claimed once by 1195cbac184eddb1c4d354d63c8d64e1, completed |

Messages 9051–9054 contain two question and answer pairs. The follow-up
used exit 1. Neither turn executed an operation. The SHA-256 of intervals.mk
remained `58504488e958092b9ae77c79c1e9e42d26af7bdb873f187a564a9269cb35431c`.

On an isolated journal snapshot, query each ID with
`xmind inbox SESSION ID --json`. Both matched the journal without content.
The session usage schema and Tools/check-session-usage.mjs --outcomes
checks passed for six turns and twelve requests. Eleven reported totals.
The two new turns used one request each and reported 2,689 and 2,899 tokens.

## Scope

All four native contracts passed in 42.82 s using
`ctest -R '^native_(session_inbox|application_cli|http_cli|web_request_queue)_contract$' --output-on-failure`.
The shared UI and editor suites passed 908 checks. Fixtures covered held
and malformed receipts and lost responses. The real Edge run exercised
normal queue recovery and cancellation. Linux, Windows and a live VS Code
host remain outside this check.

## Disconnect after confirmed cancellation

In the browser controller and VS Code host tests, queue two held prompts.
Confirm cancellation of the first by ID, then disconnect the queue list
read. Both tests failed before the fix. The browser retained the cancelled
row and the editor omitted the text recovery action. Both now remove only
the confirmed row and deliver the original text once before refreshing.
A legacy DELETE body cannot provide this confirmation. Without verified
receipts the client still requires a list refresh.

Run from the repository root with Node 26 and the existing web assets.

```sh
XMIND_BROWSER_TEST_ASSETS=.agentflow/macos-web-capability/ui node --test \
  Native/tests/application_session_usage.test.mjs \
  extensions/vscode/tests/{client,extension-host,renderer}.test.js \
  views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

911 passed. A fresh embedded xlang3 ASGI fixture served client.js and
browser.js byte-for-byte from the updated assets. The initial fixture
invocation omitted the owner field and exited before serving. The rerun
used an ephemeral fixture token. The existing UI process retained the
previous assets in memory. This disconnect was simulated in the tests,
not performed against the live Edge or editor sessions.

# Installed Mac sidebar and Edge across Send and Stop

Use the same native host build and session as the [CLI comparison](20261219-cli-read-retry.md).
Use external headless Edge 159.0.4402.55, Default permissions and CantorServe
gpt-oss-120b-4080x2 in the existing Vue workspace. No project files were
edited by the tests. The test versions below were passed explicitly to
the external packager. The checked-in version and normal profile were
unchanged.

## Reproduction

Use the [isolated Mac installation procedure](20261215-installed-external-vsix.md).
Build with `node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" "$version"`.
Install in editor-extensions with the existing editor-profile. Run
`node extensions/vscode/scripts/verify-installed-client.mjs "$vsix" "$sha256" "$installed"`.
Both installations matched all 25 payload files.

| Test version | VSIX SHA-256 |
| --- | --- |
| 0.1.143 | ef8691085a4d616d2cadf1c34984a7ffc89ec2afa4c7e6b7d279b6237afad118 |
| 0.1.144 | b89781e88885a3958de399b588bc7958772f1d92356c64d495b00247cff2fd02 |

Run the installed sidebar with [the observer](../../Tools/vscode-observe-selection.cjs)
as extensionTestsPath, a separate inert development extension, in-memory
secret storage and a one-use private FIFO. Bind debugging to loopback on
a dynamic port for this isolated host. Attach Playwright to the editor
and select the actual webview frame containing #sessions. Wait for the
frame to attach after connecting. An initial probe looked too early.
Select session `0e1d8473576691509d51d2573006e0a0`. Expand the request
details for user messages 9406 and 9407 in #history. The sidebar matched
Edge on cancellation, unconfirmed timing, retry and partial totals.
The two disclosures measured 225 px wide without transcript overflow.

## Live cross-client check

Send once in Edge.

> Read packages/shared/src/escapeHtml.ts and explain how the HTML escaping function handles quotes. No changes or commands.

Run `bb386aba538041e5b6e939efeee79b15` was selected automatically
in the installed sidebar. Wait for #cancel to carry this run ID and
verify the last read of lines 1–69. Click Stop there. The click took
70 ms and cancelled status arrived after 440 ms including automation.
Edge showed cancelled and Send after 3.9 s from initial admission and
again after reload. Events 131768–131778 contain one read, one started
request and one cancellation. The first automation check for the next
turn looked for the browser-only access selector and timed out before
typing. Use the editor's #access-mode selected option instead.

> Read packages/shared/src/escapeHtml.ts again. Give only the exact HTML entities returned by escapeHtml for double quote, apostrophe and ampersand in one code block, in that order. No changes or commands.

Send from VS Code. Admission took 86 ms. Edge joined and reloaded with
the same read label and no submissions. Run `9c2a6e8848554d15a1210d41590a3b69`
completed at 131812. First token 109,585 ms, model time 112,758 ms,
2,303 input, 92 output and zero cached. The reply matched the production
import of escapeHtml from @vue/shared under Node --conditions=production
on character codes 34, 39 and 38. Session metrics in both clients showed
32 turns, 108 attempts, 28 retries, 18 failures, 5 cancellations and
at least 224,575 tokens. A truncated output pipe interrupted one console
capture. The full repeat agreed.

## Visible progress

The 0.1.143 webview contained progress text but its top was at y=1425
in a 799 px viewport with the metrics panel closed. A new regression
expected scrollTop 1500 and got 250. Follow a new accepted foreground
Send when its ticket, conversation, draft revision and scroll position
still match. Preserve deliberate navigation, receipt checks, queueing
and approval review.

Reopen the same earlier disclosures in 0.1.144. The bottom of #scroll
was 1,000 px away. Send from VS Code.

> Read packages/shared/src/escapeHtml.ts and give the literal return values for less-than and greater-than. Put them in one code block. No changes or commands.

Admission took 250 ms for `0610d75100274bc6a2334d7e363dc696`.
Measure each bounding rectangle and hit-test eight pixels inside its
left edge at mid-height. At 4 and 18 seconds #turn-progress, #turn-result,
#turn-clock and #model-call-clock each contained the element hit.
At 18 s their top edges were 422, 453, 502 and 541 px. The first token
had been pending for 17 s. Edge independently joined and reloaded,
showing the same read with no additional submission. The served chat.js
SHA-256 was `f9282f6be9b287e28f47a279987605d7aa5de983340d93cd02f332bf8c6daf46`.

The run completed at event 131838 after 46,658 ms of model time,
45,371 ms to first token, 2,339 input, 61 output and zero cached.
The visible final code block contained `&lt;` and `&gt;` on separate
lines, matching the production import on codes 60 and 62. The body
was hit-tested between y=352 and y=438. Both clients then displayed
33 turns, 109 requests and lower bounds of 216,056 input, 10,919
output and 226,975 total tokens. All three runs together recorded zero
mutation or command operations. The tracked Vue diff digest remained
unchanged. The isolated test hosts were stopped after inspection.

With the [browser fixture environment](20261219-edge-replayed-wait.md)
run `node --test views/browser/tests/*.test.cjs extensions/vscode/tests/*.test.js`.
All 1,179 passed with zero skips in 20.68 s. These are individual Mac
measurements, not the release-wide latency sample. Installed Linux
and Windows clients remain unverified here.

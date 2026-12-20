# Authenticated MCP write with a lost reply

Edge 159.0.4402.72 ran on the Mac. Both native runtimes kept a single
server-side write across a peer restart, a runtime restart, a page reload
and a new session. The Linux guest ran 6.12.115-0-virt on ARM64.

| Runtime | Local evidence stem | Original request shown in Activity and recorded by the server |
| --- | --- | --- |
| macOS | switch1259 | `xmind-b3b262152a9246cf01fe54ba6e59f7e2-4` |
| Linux | switch1260.handoff-http-write | `xmind-b91e2c02633e91e574801e2657a50a04-4` |
| Linux repeat | switch1265.handoff-http-write | `xmind-d2ed360d173f23136e95b7a9515146c2-4` |

## Reproduction

Use the private benchmark state directory and the handoff test binary.
Run `node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" http-write`
with the SDK bin directory and views/browser as the web root. For Linux,
use the handoff-http-write scenario of [check-linux-web.zsh](../../Tools/check-linux-web.zsh)
with its journal image and --contracts. This run isolated that scenario
using the previously verified image and updated runtime and UI overlays.
Compare HTTP WRITE EDGE PASS in the result with HTTP WRITE JOURNAL PASS
in the console. Each pair must agree on the request ID.

1. Deny the draft. Reload and check denial history and zero writes.
2. Allow the release note. The [HTTPS peer](../../Tools/http-write-handoff.mjs)
   validates the bearer, appends the ID and note to a separate file and
   drops the connection before replying. Check Activity for the ID and
   absence of the button for resolving an explicit tool error.
3. Restart both processes. Reload and verify the original run and ID.
   Send the same note in a fresh session and approve. The runtime blocks
   dispatch. The approval is still offered before this check.
4. Check three model calls, operation states denied, uncertain and
   cancelled, one tools/call and exactly one matching record in the file.
   Check the database and any WAL for the test bearer. The Mac benchmark
   and nested xlang3 Git status and diff hashes were unchanged.

Earlier Mac attempts 1254–1257 exposed a cleartext URL rejection, a UI
restart race and an incorrect expectation that approval would be hidden.
1258 verified the actual approval path. 1259 added the visible ID check.
The shared browser and editor suite passed 1,267 tests with zero skips.
Edge also opened the updated running Mac UI on port 56384.

## Scope

The model used scripted replies. The authenticated MCP endpoint used
loopback TLS. This leaves external infrastructure, desktop automation
and live generation unverified. A separate Edge model discovery check
returned HTTP 504 after 30.458 seconds with Send enabled and the selected
model unchanged. Whole-script zsh -n returned 1 without diagnostics on
both the baseline and revised Linux launcher. The extracted scenario
passed syntax checking and both guest executions.

| Input | SHA-256 |
| --- | --- |
| Mac handoff executable | `23dad051701c4f40e0c3a52d572d9b95546518021321e9aebc99de80aa9a02d2` |
| Linux executable | `25c2911c0ae528f21751b692f2c6b5d54bbdf2518442d8065536dc0aee19ea2f` |
| chat.js | `e4d82441d5fbaa4455835d1fce43bb1968bf8cec331d4d3b36535ce87a998421` |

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

## Follow-up · block before approval

The step 3 approval above describes the earlier build. With the new
repository check, send the same note in a fresh session and wait for
**blocked before approval**. There should be no button to click. The
claim check remains in place for operations approved before a conflicting
write became uncertain.

| Runtime | Evidence stem | Request ID after restart |
| --- | --- | --- |
| macOS | switch1268 | `xmind-06706722ee265108aa07880dbf9c18e2-4` |
| Linux ARM64 | switch1269.handoff-http-write | `xmind-e6492591d8af9ecb0910aa4dadc801f4-4` |

Both Edge tests passed. The third operation had no decision actor and
the journal contained no approval, ready or execution event for that run.
The receipt contained only the reason, with no cross-session identifiers.
The original write remained the only tools/call. The benchmark Git
snapshots matched. This test uses controlled responses throughout.

The Mac repository test initially tried to claim the old blocked request
after reconciliation (test1266). The updated test1267 passed with a new
request and approval. It also verifies rejection of the old request,
a claim racing another operation and a shared server after migration.
Mac stdio dispatch passed 23 cases (mcp1266). The shared browser and
editor suite passed 1,267 tests with zero skips (suites1270).

Run Native/tests/mcp_recovery_cli_contract.mjs against the matching
dispatch fixture and runtime. On Mac, recovery1272 adjusted only the
fixture executable and import paths for the private build. For Linux use
the mcp_recovery scenario with both the guest init and VM launcher built
with that scenario enabled. The older launcher failed twice before the
test ran (mcp1271 and mcp1273). With the matching launcher mcp1275 passed.
The 15 direct, chat and editor client results matched byte for byte after
normalizing line endings. Each surface acknowledged one explicit peer
error and one process result, and kept disconnect, inherited write and
lost form replies quarantined. This exercises the editor client library.
Installed editor and Windows integration remain open.

After verifying 3,109 inputs including the revised tests and rebuilt
fixture, the idle Mac service was replaced with the development binary.
Edge checked session, workspace, composer, Activity and Metrics (mac1276).

| Updated input | SHA-256 |
| --- | --- |
| Mac service | `268c98e2f3a1e4f832dc8e36bf0daa05f202d90de6fe47cdadc13a7208a7b7ec` |
| Mac handoff executable | `2d4c367dfc9cfc6d8241135b888eadc143d2f5c66e83b90405680c189e409334` |
| Linux executable | `05668b234d6e7220949cc0b0e7f9ff6ebc4cadcea451dc48740c479403d5095d` |
| chat.js | `ab60b1d0479d84c880e91f4c76ebe88bf78310f3074394d131dc9a107a154c1f` |

Live discovery in Edge returned HTTP 504 after 30.513 seconds (availability1277). Send stayed enabled and the model selection was unchanged.

## Inspecting a lost write in the same session

The latest [four-turn scenario](../../Tools/http-write-handoff.mjs)
supersedes the three-turn procedure above. Use the same launchers.
Deny the draft, then approve a write whose reply the peer drops.
Restart the runtime and the authenticated loopback peer. Reload Edge.
Request the same write in the same session, then again in a new session.
Both attempts must stop before approval. In the original conversation,
follow **Inspect earlier operation**, check the request ID, then use
**Back to blocked action**. The new conversation must show neither a
link nor the original request ID in its operations panel.

| Runtime | Evidence | Original request |
| --- | --- | --- |
| Mac ARM64 | switch1490 | `xmind-461b2822e43171229703208a00047e13-4` |
| Linux ARM64 VM | switch1491.handoff-http-write | `xmind-3ba8fc83b946933f59b1e3aeb5b421c6-4` |

On both, the Edge 159.0.4402.72 request ID matched the peer record and
SQLite receipt. The two run IDs in HTTP WRITE REVIEW PASS matched the
second and third runs in HTTP WRITE JOURNAL PASS. Four controlled model
requests produced one tools/call and one independent file record per
platform. Operation states were denied, uncertain, cancelled and cancelled.
Neither blocked attempt had an approval, ready or execution event.
The bearer was absent from the database and WAL. The original effect
remained uncertain. These checks do not establish reconciliation with
an external production service.

The [Mac handoff and Linux binaries](20261220-browser-command.md#controlled-results)
were unchanged. Scenario SHA-256 was
`797f3a0d9fcd78247c53a19f1a721953e6405acaf5ff91e19ff058a5cfea4892`.
Both focused runs verified input hashes. Linux ran the extracted
handoff-http-write case. The full launcher still exits 1 under zsh -n.

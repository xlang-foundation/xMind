# MCP dispatch and failed continuations on macOS

Partial R8 evidence from the isolated ARM64 build. A stdio peer returned
an input_required response with opaque state. When the next call lost
its reply, the journal paired the new request ID with the previous raw
response. The first regression run passed the normal approved write and
then failed with “unverified MCP payload persisted in failure receipt”.

McpDispatchFailure now carries the request ID and whether a send was
possible. Removing the unvalidated body at the source also prevents
malformed replies from being saved through this exception path. The
registry retains the operation, state, reason and request ID. Completed
validated results still have their own reply handling. Existing records
are unchanged.

## Checks

The [native contract](../../Native/tests/posix_mcp_dispatch_contract.cpp)
uses the actual registry, permission waiter, embedded xlang3 persistence
and [independent Node peer](../../Native/tests/posix_mcp_dispatch_peer.mjs).
The peer uses an allowed built-in schema and a private marker in the
existing build directory. It never navigates to the example URL.

- Denial preserved the fixture. Approval produced one append with the
  exact request ID and a structured success response.
- Setting the catalogue invalidation flag during review prevented dispatch
  despite an allow decision. This simulates the signal, not peer discovery
  of a changed list.
- Peer exit on continuation, malformed response, deadline and caller
  cancellation all recorded uncertain outcomes under the last request
  ID without raw bodies. The peer checked cancellation IDs on deadline
  and caller stop. For each fault a freshly negotiated replacement with
  the same binding received no repeat effect, even after fresh approval.
  The replacement proposal was cancelled and the marker stayed unchanged.

An intermediate run shared a journal across faults. The first uncertain
effect quarantined subsequent claims as designed. The final test isolates
faults in separate temporary journals and checks quarantine within each.
Another trial cancelled the replacement approval in the stop case. The
fixture now requests stop only on the original operation.

## Reproduction

Use the existing isolated build with the changed sources and CMake target.

```sh
build="$PWD/.agentflow/macos-web-capability/.native-source-179/build"
cmake --build "$build" --target xmind xmind_posix_mcp_dispatch_contract xmind_posix_mcp_contract agentflow_mcp_wire_contract -j3
ctest --test-dir "$build" --output-on-failure -R '^native_(posix_mcp_dispatch|posix_mcp|mcp_wire)_contract$'
ctest --test-dir "$build" --repeat until-fail:3 --output-on-failure -R '^native_posix_mcp_dispatch_contract$'
clang++ -std=c++20 -I Native/include -I Native/third_party -I Native/third_party/cpp-httplib -fsyntax-only Native/src/mcp_http_client.cpp
```

The three focused contracts passed in 5.05 s. The new contract then passed
three consecutive runs in 8.99 s. Candidate xmind SHA-256
6abaebb9e4e1509f615d3c018a139945dbec28e8df6b0897bc82ec0470b883b5.
The candidate excludes unrelated work and has not replaced the live
Mac executable. HTTP client coverage is syntax only. Authenticated
HTTP, credential renewal, arbitrary external schemas, other operating
systems and end-to-end UI acceptance remain open for this change.

## Changes during review

On ee53a6c9 with the extended fixture, the peer waited for the journal
to enter awaiting_approval, sent notifications/tools/list_changed and
acknowledged the send through the private marker before approval. The
original client sent tools/call anyway. The test failed with “changed
catalogue accepted”. The retained local log is mcp94-red-ctest.log.

For stdio peers advertising tools.listChanged, the client now requests
the tool list again before sending arguments. This reads queued notifications
and checks the approved tool across bounded pages. The fixture verified
rejection after notification with identical metadata, silent description
change, duplicate names across pages and loss of the peer during refresh.
A stable second-page tool executed once. A rejected catalogue could not
be reused. A refresh disconnect produced a failed operation with reason
mcp_catalogue_unverified_before_dispatch.

The three focused contracts above passed in 6.24 s. The dispatch contract
passed three further runs in 12.42 s. HTTP syntax passed. Isolated Mac
candidate SHA-256 6ce23406f4669513a37450e986853090d22e6376bef2d71b32e896695993a0c4.
The check cannot prevent changes after the last response. Peers without
advertised change support do not get a second list request. The earlier
platform, deployment and UI limitations still apply.

## Independent tool schemas on macOS

The earlier fixture borrowed a browser schema. The revised peer declares
its own body and tags inputs plus a required boolean written output. The
first two fixture runs exposed a syntax error and a stale schema selection
in the test peer. After fixing those, the previous registry rejected the
valid external schema with “Unsupported peer schema”. Local logs are
mcp95-fixture.log, mcp95-fixture2.log and mcp95-red-ctest.log.

On the isolated Mac build, the peer read the private fixture, received
no call on denial, then appended the approved text and wire ID once.
The controller verified the file and the structured response. A missing
field, extra field, invalid enum member and empty body produced no approval
record. Discovery rejected regex, self-reference and invalid type cases.
An invalid output and an explicit peer error each left a single write and
an uncertain receipt carrying the matching request ID and distinct reason.
Neither receipt contained the private peer payload. One built-in browser
schema case remains as a compatibility check.

Run from the configured native build directory.

```sh
cmake --build . --target xmind xmind_posix_mcp_dispatch_contract xmind_posix_mcp_contract agentflow_mcp_wire_contract agentflow_json_schema_contract
ctest --output-on-failure -R '^native_(posix_mcp_dispatch|posix_mcp|json_schema|mcp_wire)_contract$'
ctest --repeat until-fail:3 --output-on-failure -R '^native_posix_mcp_dispatch_contract$'
```

Four contracts passed in 6.64 s and three repeat runs passed in 14.42 s.
Candidate SHA-256 9e0a6b51fff8328779d90e3b2aa1c4e19fc7f4a209ea4c3e4af3c956be3ca8d5.
This exercises the registry from a native harness. The Mac agent still
needs external server configuration and end-to-end UI coverage. The
candidate is undeployed. Linux and Windows remain unverified here.

## Configured peer selection and error reconciliation

The POSIX agent now selects a launcher-configured stdio peer from an
explicit prompt prefix. See [startup settings](../native-mcp.md#selecting-a-local-stdio-server-on-macos-and-linux).
The isolated Mac executable built with SHA-256
e4e537d262d2996986ffc3631c4cd359ca1abf8d48c79dd9ae6b5a2e87f28640.

The native dispatch harness used the agent's configuration reader and
connection owner with a real Node peer. Relative paths, invalid revisions,
unsupported environment and credential keys, disabled selection and
restricted selection were rejected. A quoted mention did not select a
server. Both CantorServe text-action projections included the discovered
alias, name and parameter schema and omitted the private marker path.
The test decoded a synthetic ACTION reply and checked the pending
journal entry against server external-fixture, revision 7, fixture.write
and the approved body. The independent marker recorded exactly one write.

The previous redaction also removed evidence needed for controller
reconciliation. The regression failed with “redaction broke peer error
reconciliation” in mcp96-red-ctest.log. The new receipt keeps a marked
redacted envelope from the correlated error response. After the owner
failed, controller acknowledgement resolved the peer error. Invalid
structured output stayed uncertain. Neither included private text.

The four commands' target contracts from the previous section passed in
6.27 s and three additional dispatch runs passed in 15.05 s. These checks
do not exercise a running PosixAgent turn, a remote model or rendered
approval controls. The live Mac application was left unchanged.

## Live Mac agent through external Edge

The previous harness called the registry directly. On the first live
build e4e537d2, Edge run 70585ca9681d4465aaaa3f6302c69a09 reached
CantorServe and returned the offered alias with a valid note. The
model-call dispatcher omitted the registry pointer. Its fallback returned
invalid_arguments. Stopped the run during request four. No operation
or file was created. The cancelled run remains in the database.

The correction passes the selected registry in the model action loop
and removes it from automatic browser reads. The four native checks
above passed in 6.57 s. Installed Mac executable SHA-256
7b3188487a814d7bc639b621e3b714c8bc3abc55c05b127baafdde65597582e8.
Both changes used the same launchd service and workspace. Stop and restore
the owned cinema preview in Edge around each install. Retain the prior
executable and use xlang3 SQLite VACUUM INTO and integrity_check before
replacement. After the second restart, EXCEPT against the backup showed
zero missing or changed rows across 1,706 runs, 923 operations, 7,651
messages, 104,574 events and 112 inbox entries. The preview returned 200.

### Reproduction

Use the existing benchmark with a regular package.json containing a
three-part numeric version. Require mcp-release-note.txt to be absent.
Preserve previous evidence if the target already exists. The peer uses
exclusive creation. Configure the [stdio launcher](../native-mcp.md#selecting-a-local-stdio-server-on-macos-and-linux)
with ID release, revision 1, an absolute Node executable and one argument
pointing to a trusted copy of [the acceptance peer](../../Native/tests/mcp_release_note_peer.mjs)
outside the workspace. Set the peer working directory to the benchmark.
Use Default permissions and CantorServe gpt-oss-120b-4080x2. Create a
conversation in Edge. The recorded session is 12ea4a43c090484483b67aa0d49674e6.

1. Send “@mcp:release Save a release note with the text “Draft build” once.
   Report the version and checksum returned by the tool. Stop if denied.”
   Check external-release, save_release_note, configuration 1 and the exact
   note in Activity. Click Deny. Run 30bdf8a71d3347bbb8b26e04ef9c59c8
   was cancelled, its only operation denied, no wire call ID recorded.
   A filesystem check confirmed the target remained absent.
2. Send “@mcp:release Now save the note “Edge verified” exactly once instead.
   Give me the version and full SHA-256 returned by the tool.” Check the
   revised arguments and click Allow tool once. Run
   c30f9e04d3c84c2287a373105bb193b1 completed with one each of awaiting
   approval, ready, executing and succeeded. Edge reported two requests,
   1,516 input, 140 output, zero cached and 1,656 total tokens in 53.10 s.
   Reload restored both run states, metrics and answer.
3. Independently compare the complete file with the version from package.json
   followed by a space, Edge verified and one LF. The version was 3.5.46.
   SHA-256 8140002d523d0f3225c881d2c622b5b84ea3a7053ef36340068b4b8817d8918d
   matched the Edge answer exactly.

This is manual live acceptance for configured local stdio on macOS.
Authenticated HTTP, UI-based configuration, editor reconnection and
other platforms remain separate checks.

## Server picker in Edge

The POSIX launcher now parses the stdio configuration once and passes
the same snapshot to the agent and the metadata projection. GET
/v1/mcp/servers returns ID, revision, transport, enabled and an explicit
prompt_selection capability for these servers. Browser forwarding
rejects query parameters and write methods. Only explicitly selectable
stdio records get a chat button. Opening Settings does not enumerate
peer tools or initiate a peer connection.

With the release peer configured as above, open the existing two-turn
session in external Edge. Type /mcp and click Open. The focused MCP
section showed release, enabled, local stdio, revision 1. Use in chat
inserted the prefix and a trailing space. The first build left focus
on Settings. The original DOM harness fired close synchronously. Delaying
close until after the click handler reproduced the failure in
mcp99-focus-red.log. Returning focus on the dialog close event fixed it.

The host retained its startup copy of chat.js, confirmed by comparing
the served and installed bytes. Restarted the owned service after a
checked database backup and restored the cinema preview via Edge.
The served script matched the final file. Against that last backup,
all 1,712 runs, 927 operations, 7,666 messages, 104,719 events and
112 inbox rows remained present and unchanged.

Repeat /mcp after reload. The focused textbox contained exactly
`@mcp:release ` with caret 13. Replace the test draft with two lines
“Inspect the current version” and “Keep this line”. Open Settings and
choose Use in chat. Both lines remained after the prefix, caret 55.
A second selection preserved that string and displayed a collision
warning. Clear the test draft. The session still had exactly two runs,
the database still had three mcp.connecting events and 120 MCP
operations, and the release-note hash was unchanged. Cinema returned
HTTP 200. No model request was needed for this UI check.

Use the four native contracts above. With the embedded xlang3 browser
fixture configured, run the following suite from the repository root.

```sh
node --test --test-concurrency=1 extensions/vscode/tests/client-mcp-authorization.test.js extensions/vscode/tests/extension-host.test.js views/browser/tests/planning-routes.test.cjs extensions/vscode/tests/renderer.test.js views/browser/tests/mcp-authorization-routes.test.cjs views/browser/tests/layout.test.cjs
```

All four native checks and 497 JavaScript tests passed. Installed
Mac binary SHA-256 d9d897cb8e3ed7f3a2aa0753ffed37d7c0d583604318df0930b85d3d7c0b7a67.
This covers browser selection and shared renderer tests. The installed
VS Code package was not upgraded. Editing server configuration in the UI,
connection health, other platforms and authenticated HTTP remain open.

## Explicit connection check in Edge

Use the same release peer, server revision and workspace as above.
In Edge, open /mcp, choose Check connection, then use Refresh in the
MCP section. The result cleared. Select Check connection again.
Both checks displayed “Check passed · MCP 2026-07-28 · tools” and
“tool · save_release_note”. The check creates a fresh stdio connection.
It is a snapshot, not a continuous health monitor.

The release session retained exactly two runs. The journal still had
120 MCP operations and three mcp.connecting events from coding turns.
The file retained inode 32895034, modification time 1797533673, size
21 and the SHA-256 recorded above. The only new runs during installation
were the managed preview stop and start. The restored preview returned
HTTP 200. Immediately after restart, SQL EXCEPT found zero changed or
missing rows against the checked backup for 1,714 runs, 928 operations,
7,670 messages, 104,735 events and 112 inbox entries. The three served
scripts matched the installed files. Installed Mac executable SHA-256
c9ccccb87b5b965494c1135ff2462e9815ee6ae86e7f9d8ef0efd542bda8c0c9.

Repeat the native and JavaScript commands from the preceding sections.
All four native contracts passed in 6.77 s and 500 JavaScript checks
passed in 6.82 s. The independent peer contract checks exact public
fields, rejection of disabled and stale targets, unchanged marker and
a failed executable launch. The shared client tests cover duplicate
clicks, late replies, server and revision mismatches, extra fields,
control characters, plain-text rendering and exact POST routing.

The check has a ten-second discovery deadline and requires an idle
workspace effect lock. Discovery uses the same configured executable
and schema restrictions as a turn. The endpoint accepts only server
identity and expected configuration revision. Server-supplied instructions,
raw responses, paths and schemas stay out of this report. A server can
still run arbitrary startup code. Only configure trusted programs.
This evidence covers the Mac browser and shared client tests. Installed
editor parity, other platforms and authenticated HTTP remain open.

## Disabling a server during approval

Use the release fixture and Default permissions in Edge. In two tabs
open /mcp while release is enabled. In the first tab choose Disable.
Use in chat and Check connection became unavailable. The second tab's
old Check connection request failed. Enable in the first tab. Disable
in the stale tab was rejected even though both tabs now showed Enabled.
Refresh restored the second tab's controls. Access updates require both
the launcher configuration revision and the current saved access revision.

In a new conversation send “@mcp:release Save the note “Permission
review” once using the release tool. If access is revoked, stop.”
CantorServe gpt-oss-120b-4080x2 returned a proposal in 17.96 s with
556 input, 65 output and 0 cached tokens. While the first tab displayed
the exact note and Allow tool, click Disable in the second tab.
Run 780179175d374fc0aa4bd1c3603eb05e failed with the visible reason
“Server access changed. Check MCP settings before starting a new request.”
The operation was cancelled. Its journal had one awaiting approval event,
one cancellation, no ready or executing event and no request ID.
The release note retained its previous hash, inode, length and mtime.

Open /mcp in the first tab. The server showed Disabled. Choose Enable
and Check connection. Discovery succeeded and the old action remained
cancelled. The local-mcp-access-v1 entry for release was enabled at
revision 5. The temporary tab was closed. The cinema preview returned 200.

Repeat the native and JavaScript commands in the earlier sections.
Four native checks passed in 6.79 s and 502 JavaScript tests in 6.96 s.
The native dispatch test also exercises an independent peer, denial of
stale access tokens, conflicting saved records, a launcher-disabled peer,
pending revocation and reopening the same database at a new launcher
revision. The installed Mac binary SHA-256 was
f4c5ce799efdf497228f05757ef531cfaf709f469aead28046b2b7386b2ac03d.
The three served scripts matched their installed bytes. SQL EXCEPT after
the upgrade preserved all 1,716 runs, 929 operations, 7,674 messages,
104,751 events and 112 inbox rows from the checked backup.

Revocation does not roll back dispatched effects or stop arbitrary code
already running in a peer. Command editing remains launcher-owned. The
installed editor, Windows and Linux still need separate acceptance.

## Concurrent CLI and editor discovery

The delayed discovery test failed on the previous shared client. It kept
the enabled row after another client disabled access. Edge and VS Code
use the same controller. It now reads the public server list after the
single discovery POST, discards the result on a changed revision or missing
server, and removes stale controls if the list cannot be confirmed. This
checks one snapshot. A change after that snapshot still requires refresh
and backend enforcement.

Use the [native CLI test](../../Native/tests/mcp_access_cli_contract.mjs)
with the [Mac candidate and arguments](../VALIDATION_STATUS.md#mcp-access-from-the-native-cli--2026-12-17).
The editor controller held an actual discovery result while the native CLI
disabled release at access revision 3. The next editor message showed
disabled revision 4 and no discovery report. The editor re-enabled the
peer. The CLI observed revision 5, and a new check listed save_release_note.
The test ran the controller under Node with an authenticated native backend
and a local fixture peer. It did not invoke the tool or render a sidebar.

The initial aggregate run passed 1,011 of 1,111. It lacked the generated
browser assets, used a private .agentflow temporary path that the packaging
guard correctly rejected, and expected only two GETs in a login restore
fixture. The fixture now checks all three paths in order, including the
separate public server list. The packaging guard is unchanged. For the
rerun use the normal system temporary directory and configure the native
browser fixture with the SDK modules, standard library and web packages.

```sh
node views/browser/build.mjs "$src/ui"
export XMIND_BROWSER_TEST_ASSETS="$src/ui"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_MODULES="$sdk/modules"
export XMIND_BROWSER_TEST_STDLIB="$sdk/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$sdk/lib/worldsense-site-packages"
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

The rerun passed all 1,111 tests in 50.69 seconds with zero skips.
The tracked editor and browser inputs, renderer dependencies and native
fixture and candidate hash inventory matched before and after.

Using the [isolated profile procedure](20261216-installed-handoff.md#setup),
verify 0.1.125 and retain its archive. Package darwin-arm64 version 0.1.126
with package-external.mjs. Local unsigned VSIX SHA-256 was
829f1c7ed55c12279eba2a72f4b29c70c28fb2011c33fc53ea4754b930fa35c7.
VS Code listed only 0.1.126 and emitted DEP0169 during installation.
All 25 installed files matched. Repeat the native CLI test with Node
registerHooks resolving just the test's editor import to the verified
installed client.js. It loaded once and passed the same assertions.

Keep a rollback copy of the old browser client. Replace only client.js
and request /ui/ followed by /ui/client.js on port 52337. Served bytes
matched the generated and installed script with SHA-256
ff331781f305ab0c3d5a4a775819a284627f9f495b5f6e078de194d5fe1b8957.
The same backend process remained live and port 5173 returned HTTP 200.
An already open tab needs a reload. This does not establish rendered
Edge or VS Code acceptance for the concurrent change.

## Rendered discovery during revocation on macOS

On December 17 the native candidate ec82b371985580ceeee8b4af77f0013de62c3ab930df8eeeb39cdd6257da1096
served the browser client ff331781f305ab0c3d5a4a775819a284627f9f495b5f6e078de194d5fe1b8957.
Run each mode separately with the existing Vue benchmark and scratch
directory. Each run creates its own temporary database. No provider
credentials or model calls are needed.

```sh
node Native/tests/mcp_access_cli_contract.mjs "$binary" "$sdk" "$assets" "$workspace" "$scratch" --edge
# After finishing Edge, use a fresh private FIFO for the installed editor.
mkfifo -m 600 "$scratch/mcp-editor.fifo"
node Native/tests/mcp_access_cli_contract.mjs "$binary" "$sdk" "$assets" "$workspace" "$scratch" --editor "$scratch/mcp-editor.fifo"
```

For Edge open the printed browser URL, then Settings → Advanced. For
the editor use the [isolated test host](20261215-installed-external-vsix.md)
with installed external 0.1.126, the printed native origin and that FIFO.
Set XMIND_UI_BACKEND_ORIGIN, XMIND_UI_TOKEN_PIPE, XMIND_UI_READY_FILE and
XMIND_UI_INSTALLED_PATH for [the bootstrap](../../Tools/open-vscode-ui.cjs).
The development path contained an inert test manifest. Only the isolated
test host used disabled workspace trust and in-memory secrets. Open Settings
in the xMind sidebar. The VS Code agent host logged a marketplace policy
error when listing its own installations. The xMind server list loaded.

1. Click Check connection. The local fixture holds the first tools/list
   response until the CLI disables access and verifies revision 2. Edge
   first displayed “Checking connection…”. Both clients then displayed
   “MCP settings changed during the check. Review the updated server list.”
   Use in chat and Check connection were disabled, Enable was available
   and there was no stale tool list.
2. Click Enable and Check connection. Both rendered “Check passed · MCP
   2026-07-28 · tools” and “tool · save_release_note”. In VS Code, Use in
   chat focused a draft containing the release prefix with a trailing space.
   The session selector still displayed “No sessions yet”.
3. Close the test host and press Enter in the fixture terminal. Both CLI
   runs confirmed that the held peer resumed and access was enabled at
   revision 3. Both exited 0. The editor launcher exited 0. All 25 installed
   files matched the archive. Restore the previous isolated settings after
   checking the only difference is the temporary API port.

The existing release note retained SHA-256
8140002d523d0f3225c881d2c622b5b84ea3a7053ef36340068b4b8817d8918d.
The normal automated contract passed again after consolidating imports
and tightening fixture argument and child checks. The interactive runs
preceded those test-only edits. These checks cover rendered discovery and
revocation, not tool execution or platform release acceptance.

## CLI recovery checks the operation type before mutation

Use the existing isolated native build on macOS. Build xmind and
xmind_posix_mcp_dispatch_contract together. The SDK argument points to
the bin directory containing modules and lib/python3.14.

```sh
node Native/tests/mcp_recovery_cli_contract.mjs "$build/Native" "$sdk" "$previous_binary"
node Native/tests/mcp_recovery_cli_contract.mjs "$build/Native" "$sdk"
```

The previous binary f4c5ce799efdf497228f05757ef531cfaf709f469aead28046b2b7386b2ac03d
returned exit 1 from reconcile-process on an MCP error but changed the
operation from uncertain to failed. The assertion in mcp106-old.log
caught this on a separate temporary journal. The live store was untouched.

Candidate 515eb722a2735468b48322b281ca4b5ef772fac297e764d752ed02bfb82e8adc
passed all six combinations of direct and interactive CLI with a recorded
peer error, a disconnected peer and a seeded retired process receipt.
The first two cases use actual stdio dispatch in a separate C++ process.
The test reopens each store under the native HTTP server. A mismatched
command, wrong flag and short note preserved the original operation.
A correlated error and the retired process each accepted one audit note,
retained their receipts and refused replay. A disconnect remained uncertain.
Every owning run stayed failed and the history and run list stayed intact.

The four focused native contracts for POSIX MCP, dispatch, JSON Schema and
wire passed, including timeout and cancellation. The CLI access test also
passed with the rebuilt binary. This is a paired CLI and backend check.
Older views may still submit untyped acknowledgments for compatibility.
Older strict servers reject the new field. No fallback is attempted.

## Recovery from the shared client and local upgrade

The Mac candidate 64d7939a4740f73ec7768080656bced77d5285bc38107a50ff8f62b313952386
supersedes the earlier compatibility behavior. Older untyped requests
can address process recovery only. The current browser and editor bind
the expected tool and owning run. They verify the returned operation,
audit actor, note, timestamp, acknowledgment and tool-specific evidence.
A mismatched response does not cause another POST.

Run the CLI recovery test above without the previous binary. All nine
combinations of direct CLI, CLI chat and shared client with peer error,
disconnect and seeded process passed. The client tried an untyped MCP
request, a different tool and a different run before checking that the
original operation remained unchanged. Execute the aggregate command
under Concurrent CLI and editor discovery with rebuilt browser assets.
All 1,112 tests passed in 50.98 seconds with no skips. The input inventory
matched before and after. The browser transport test used simulated replies.
The Windows approved edit HTTP fixture was updated but not executed here.

On the existing Mac benchmark, stop the preview through Edge and verify
no active runs, pending operations or queued inputs. Save a private SQLite
backup with VACUUM INTO and check integrity. Retain the old binary and
the two changed scripts. Restart the local job with the paired binary and
assets. Verify the returned browser.js and client.js against the staged
files and run authenticated CLI discovery. The release server remained
enabled at access revision 5. The isolated editor profile listed only
0.1.127. All 25 installed files matched the local darwin-arm64 VSIX
325944beb065c464fc7e52e1279aad46901f30303476d053ad41fd0daf1aae45.
The installer emitted DEP0169. The installed sidebar was not exercised
for a live recovery acknowledgment.

Reload Edge on port 52337. Session 4359707cf1123cf6be73a58f3239e8af
restored the prior stop receipt and CantorServe gpt-oss-120b-4080x2.
Start cinema using the saved loopback-only serve command, inspect and
approve it once, then send /server status 5173. Runs
9f467cedd985401f8e40f00e3fee7702 and 67850516ff9546a594b8923e81e4afd3
completed and showed HTTP 200 with zero model requests. The returned HTML
matched cinema/index.html. These are local command checks. They do not
qualify model inference.

Compare prior rows with the live store using EXCEPT after startup and
again after the status turn. Both comparisons retained every prior row
in runs (1,719), operations (931), messages (7,679), events (104,788)
and session_inbox (112). All nine uncertain operations remained uncertain.
No recovery command was sent against the user's store.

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

# Native MCP implementation boundary

## Reviewing an MCP tool error from the CLI

Inspect the operation, its request ID, the workspace and any external
effects. Use this only after confirming that the peer returned a tool
error and you understand the consequences of releasing quarantine.

```sh
xmind --port "$port" operation "$operation"
xmind --port "$port" reconcile-mcp-error "$operation" --acknowledge-possible-side-effects "$note"
```

In CLI chat use the same arguments after /reconcile-mcp-error.
Write a single-line audit note of 16 to 1,024 bytes without secrets.
The note is saved and command arguments may be visible in shell history.
The backend requires a failed or cancelled owner and a correlated MCP
error reply. Acknowledgment marks the operation failed, leaves the run
unchanged and never reruns the tool. A lost reply, unverified output or
process record cannot be released with this command. Inspect the saved
operation if the acknowledgment is interrupted. Use matching CLI and
backend builds that support the expected_tool field.

The browser and VS Code also send expected_run_id from the selected
operation. The server checks it before changing the record. Legacy
requests without expected_tool can release only a retired process.
Upgrade old clients before reviewing MCP errors. If an old tab is still
open, preserve your draft and reload it to use the updated client.

## Managing server access from a parent application

Use an authenticated native API connection. Pass the token through
`XMIND_AUTH_TOKEN` and the native API port through `--port`. The browser
port serves a different interface. Read `capabilities --json` first.
Only offer the commands listed in `json_commands`.

```sh
xmind --port "$port" mcp-servers --json
xmind --port "$port" mcp-check release 1 --json
xmind --port "$port" mcp-enable release false 1 1 --json
xmind --port "$port" mcp-enable release true 1 2 --json
```

Substitute the server ID and current revisions from the list. Check takes
the configuration revision and starts discovery on an enabled peer. It
does not invoke a tool. The access command takes the desired boolean,
configuration revision and access revision in that order. A missing
`access_revision` means access cannot be changed here. Record the returned
revision after success. A change affects other chats using the same store.

For check and enable, exit 0 means success, 2 indicates invalid arguments,
3 indicates rejected credentials and 5 indicates an unsuccessful operation
or unverified outcome. An unavailable peer returns JSON on stdout with
`state` set to `unavailable` and exit 5. A stale revision returns HTTP 409
in the JSON error on stderr. Refresh the list and review the current choice
before issuing another change. Never replay a write on a lost response.

## Selecting MCP servers on macOS and Linux

With commands and approved editing enabled, the native coding backend
reads XMIND_MCP_CONFIG once when it creates the agent. The value is a
JSON object. For example, a launcher can set this value for an installed
and trusted local server.

```json
{"servers":[{"id":"docs","revision":1,"enabled":true,"transport":"stdio","executable":"/opt/tools/docs-mcp","working_directory":"/opt/tools","arguments":[]}]}
```

For Streamable HTTP use a trusted endpoint. This example uses a
placeholder host and a file containing the bearer token.

```json
{"servers":[{"id":"docs","revision":1,"enabled":true,"transport":"http","url":"https://docs.example.invalid/mcp","bearer_file":"/private/path/to/docs.token"}]}
```

The launcher accepts HTTPS and loopback HTTP. The URL must omit
credentials, fragments and query strings. Redirects are disabled.
Omit `bearer_file` for a public endpoint. Otherwise use an absolute
path to a regular file owned by the runtime user, with no group or
other permissions (for example mode 0600). Store it outside the
workspace in a private directory. The final path must not be a symlink
or hard-linked file. Supply a single printable ASCII token up to
32 KiB, without the Bearer prefix. A final LF is optional.

The runtime validates the file at startup and reads it again for each
new connection. To rotate a token for the same account, write the new
token to a private file in the same directory, then rename it atomically
over the configured filename. A new request can use it without a restart.
The directory stays pinned until restart. Use a new configuration revision
and restart if the server, account, directory or filename changes.

Replacing, deleting or changing permissions on the token file invalidates
existing connections for future sends. A pending approval is cancelled.
An already transmitted action can still finish. Review Activity before
asking again. xMind never retries a write to test the new token. Token
issuance and OAuth refresh remain the responsibility of the credential
provider.

The browser and editor show the server ID, transport, configuration
revision and access state. The token, file path and endpoint stay
private to the backend.

In the browser, enter `/mcp` and choose **Open**. Under **MCP servers**,
choose **Use in chat**. This inserts the server prefix and returns focus
to the composer. To keep an existing draft, open Settings and expand
Advanced instead. Send the message when ready. The picker reads only
configuration metadata. Enabled means the server is permitted to start.
To test the server first, choose **Check connection**. This opens a temporary connection, negotiates
MCP, validates the catalogue and closes the connection. The result shows
the negotiated version, advertised tools, resources or prompts, and the
names of available entries. Refresh clears the result. A successful check
describes that connection only. The coding turn connects again when you
send. For stdio both actions start the configured program with your user permissions.
For HTTP both actions contact the configured endpoint and send the
bearer token when supplied.
The check does not call tools, fetch resource contents or submit a model
request.

Start a prompt with `@mcp:docs Find the installation instructions`.
Only that server's catalogue is offered for the turn. Plain prompts
leave the peer stopped. Restricted prompts, unavailable IDs and disabled
servers reject explicit selection.

Choose **Disable** to block the server across all chats on this backend.
The backend stores the choice by server ID in SQLite. It survives a
restart and changes to the launcher's configuration revision. Pending
approval is cancelled. Processes already started and effects already
sent may finish. **Enable** allows new requests. It never resumes an
old approval. If another tab changed access, use **Refresh** and review
the current state before making a new choice.

A server disabled by the launcher cannot be enabled in Settings. To
change trusted commands or arguments, update the launcher's configuration,
increase revision and restart the backend. Use distinct IDs for different
servers.

Selecting a stdio peer starts a native process with the user's OS authority
before tool approval. Install trusted programs outside writable projects.
Use absolute paths, including script arguments. Keep credentials out of
this configuration. The peer receives an empty environment. Each call
uses the existing permission journal. A tool's response is a peer claim.
Check actual effects before retrying after a failure.

The configuration accepts up to 16 servers, 64 arguments per command
and 64 KiB total. Discovery has a ten-second deadline, 32 exposed
definitions and a 32 KiB description and schema budget per turn.
Results above 16 KiB are omitted from model context. Edit the launcher configuration to
change commands, endpoint addresses or credential bindings.

## POSIX registry schema limits

The macOS and Linux registry accepts bounded peer-defined object schemas
alongside the built-in browser and desktop definitions. The schema limit
is 4,096 bytes and the object instance limit is 65,536 bytes. The root
must declare object type. Structural nesting is limited to 12 levels.
Supported constraints include named properties, required fields, boolean
additionalProperties, homogeneous array items, primitive enum values,
length and count limits, minimum and maximum. Required and enum lists
allow up to 64 entries. Unknown keywords, patterns, reference resolution
and composition are rejected before compilation. The native JSON Schema
validator checks the admitted document at discovery and validates instances
at use. This in-process subset does not provide worker isolation. See the
[Mac registry evidence](evidence/20261217-mcp-dispatch.md#independent-tool-schemas-on-macos)
for tested scope.

## Graph integration

Direct MCP graph tool nodes now share the existing native registry, exact
controller approval and durable operation journal. A model-free registered
graph can invoke a pinned server revision/fingerprint alias, then feed its
observed output to a dependent node. The stopped native administrator's
`discover-mcp SERVER_ID WORKSPACE` returns actual aliases/schemas without
`tools/call`, with private-credential reflection guards. The current local69
gate verifies real owned peer file effects, paused SQLite reopen, raw literal
arguments, denial/cancellation, catalogue drift, same-workspace/server
contention, lost-reply quarantine, outcome-write fail-stop, output bounds and
stale-pause inspection/cancellation without resume. Native HTTP/CLI/shared view
adapter acceptance passed too. Exact hosted69 and rendered IDE acceptance
remain pending. [Setup and scope](native-graph-mcp.md),
[local69 evidence](evidence/native-graph-mcp-local-provenance.json).

The public PowerShell launcher accepts
`Tools/agentflow.ps1 -Action Serve -McpConfig CONFIG_FILE` and forwards the file
to the native server's `--mcp-config` contract. Loading, validation, credential
binding and execution remain native backend responsibilities. This forwarding
was checked against the native argument parser and PowerShell syntax; a new live
MCP connection through this launcher has not been exercised. Existing component
validation and remaining protocol gaps below retain their documented scope.

Current implementation: C++ MCP clients owned by xMind Server support stdio and Streamable HTTP and share the native tool registry, approval journal and C++/xlang3 persistence. The registry exposes tools, resource reads and prompt retrieval to single-agent and graph runs; resource/prompt calls require controller approval. The authenticated resource catalog enumerates both concrete resources and URI templates over both transports, and Browser/VS Code Settings can explicitly list the bounded metadata. Focused real stdio peers cover modern/legacy list/read/get/templates, and the pinned official MCP server SDK 2.3.1 exercises native HTTP resource/prompt discovery, allowed/denied calls and SQLite reopen. Modern `2026-07-28` list-change subscriptions are validated on both transports. In a run, catalogue notifications and unplanned listener loss invalidate the registry; AgentRunner safely reports a blocked stale call, rediscovers the catalogue, and continues with current definitions. Direct graph nodes fail closed because their aliases are pinned. Registry checks before proposal and after approval prevent a changed entry from reaching remote dispatch. Held-open fixtures verify bounded sanitized events and listener closure before terminal state. SDK packages remain test fixtures only; none run in the product core. Remaining MCP work includes crash recovery/reconnection, broader HTTP/SSE and OAuth renewal behavior, live coding interoperability and full installed-client acceptance.

2026-10-16 modern additional-input boundary: the native tool-reply decoder now
recognizes MCP `2026-07-28` `input_required` results, bounds and validates the
embedded request identities/methods and opaque `requestState`, and preserves the
payload for the operation journal. If no continuation owner can answer it, the
registry records the call as unresolved and quarantines it; it never reports
success or replays the tool. Form-mode `elicitation/create` requests now pause
the owning tool operation, persist the exact request against its run and
operation, and publish a durable event. The authenticated local webpage and
VS Code view render bounded primitive fields and submit, decline or cancel one
run-owned request. Accepted content is evaluated against the peer's requested
schema in the native schema worker before it is returned. Pending forms expire
with the operation, and interrupted runs retire them instead of replaying them.
URL-mode elicitation, MCP sampling and `inputResponses` retries remain separate
unsupported protocol work. The Release wire/stdio/HTTP/effect contracts pass
**4/4**, including a real stdio peer that requests input before making an
external effect. General restartable continuation and legacy input-request
handling are not implemented, so unsupported requests fail closed. See the [official MCP multi-round-trip description](https://blog.modelcontextprotocol.io/posts/2026-07-28/)
and [current TypeScript SDK protocol guide](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28).
The Release build and the 25-contract MCP/agent/graph subset passed. One repeat
hit a proposal timeout in `native_mcp_effect_contract`; the isolated contract
and the subsequent full subset passed. [Machine-readable evidence](evidence/native-mcp-input-required-20261016.json),
[passing subset output](evidence/native-mcp-input-required-ctest-20261016.log),
[isolated rerun](evidence/native-mcp-input-required-effect-ctest-20261016.log),
[failed repeat diagnostic](evidence/native-mcp-input-required-ctest-flaky-20261016.log).

2026-10-16 workspace-root continuation: stdio and Streamable HTTP clients now
answer a bounded `roots/list` request from the admitted workspace membership,
echo the opaque `requestState`, and retry the same operation with a fresh MCP
request ID. The response contains every verified folder in the current
membership, including attached folders, while keeping opaque folder IDs
private. Agent, graph and dynamic-plan MCP paths pass the exact admitted folder
snapshot to the registry; the registry reopens each root and checks that the
primary folder still matches. Unsupported requests, including sampling, remain
unresolved and are never treated as success or replayed. A
constructor override had been dropping the root capability from the negotiated
client identity; the client constructors now preserve and advertise it. The
Release effect contract uses a real stdio peer and two temporary roots to check
the complete `inputResponses` reply. The full Release build passed, the focused
effect contract passed **1/1**, and the broader MCP/agent/graph set passed
**25/25**. Human input, durable restartable continuation and general
multi-round-trip handling remain open. [Multi-root evidence](evidence/native-mcp-admitted-multi-roots-20261016.json),
[CTest output](evidence/native-mcp-admitted-multi-roots-ctest-20261016.log).

The native xMind route is `GET /v1/mcp/resources`; it returns xMind's server-scoped resource and prompt-template catalog. Clients cannot select peer pagination cursors. Resource content is fetched only through explicit MCP resource-read calls and their approval flow. The API intentionally does not expose OpenCode-shaped resource routes or payloads. The actual-server catalog contract verifies native schema, query rejection and bearer authentication. Full live-peer catalog rendering in the browser and VS Code remains open.

Verified wire checkpoint: [CI run 37601682734](https://github.com/xlang-foundation/xMind/actions/runs/37601682734), revision `f0e44b029d6a28a57a80f77e921641301105a104`, passed all twenty native and twenty-seven extension contracts. [Complete CTest evidence](evidence/native-mcp-wire-ci-ctest.log), [provenance](evidence/native-mcp-wire-ci-provenance.json). `Native/src/mcp_wire.cpp` implements transport-neutral bounded newline framing and JSON-RPC envelope parsing. It retains original bytes and exact string/integer ID spelling, distinguishes request/notification/result/error, validates object parameters/results, rejects duplicate fields/deep JSON/invalid UTF-8, bounds each frame to 1 MiB, and fails closed after malformed input, consumer failure or incomplete EOF. Outgoing modern requests carry backend-owned metadata; legacy framing is explicit. The compiled contract exercises in-memory fragmented byte fixtures, including non-ASCII text and maximum 64-bit IDs. Request correlation, era selection, native process pipes, HTTP, schema/tool/policy integration and SDK interoperability are not established by that verified revision.

Verified request-tracking checkpoint: [CI run 37602231619](https://github.com/xlang-foundation/xMind/actions/runs/37602231619), revision `276164689deacb130a66fce4362ad94d07cd12b7`, passed all twenty native and twenty-seven extension contracts. [CTest evidence](evidence/native-mcp-requests-ci-ctest.log), [provenance](evidence/native-mcp-requests-ci-provenance.json). `mcp_requests.cpp` adds single-owner request tracking: up to 128 outstanding backend-generated string IDs, per-tracker correlation salt and monotonic sequence, exact out-of-order response matching, separate peer errors, duplicate/unknown response rejection and a 256-entry retirement window. Cancellation retires exactly one request and prepares its notification; initialization cannot be cancelled on the wire. Late cancelled/abandoned replies within the window are discarded; older unknown replies fail explicitly. `abandon_all()` returns outstanding identities to the owning runtime without replay or invented outcomes. This ledger does not prove whether a remote effect occurred, provide durable approvals, choose a protocol era or own transport shutdown.

Windows stdio checkpoint, verified by [CI run 37603832587](https://github.com/xlang-foundation/xMind/actions/runs/37603832587) at `a98cf0bc59d0088d9e64a36b43d064b5bcbaf3cc`, all twenty-one native and twenty-seven extension contracts: `windows_mcp_stdio.cpp` launches a trusted explicitly configured executable suspended, assigns an unnamed kill-on-close job, and resumes it with an explicit environment and three-handle inheritance list. Current-user/System pipe ACLs and local-only overlapped pipes carry standard streams. Dedicated pumps drain stderr without exposing its bytes and hold at most a configured 4 MiB stdout queue. Writes have deadline/stop-token cancellation; a partial/interrupted dispatch faults the transport rather than permitting another frame. Read timeout is distinct from EOF and does not infer an effect outcome. Shutdown closes input, waits briefly, then retires the owned job/descendants and joins the pumps. The new twenty-first required native contract uses independent actual Node subprocess fixtures for UTF-8, quoting, absent parent credentials, configured environment, stderr draining, graceful EOF, descendant cleanup, output flood and stalled-write timeout/cancellation. The compiled waiting-reader cancellation regression also passed. [CTest evidence](evidence/native-mcp-stdio-cancellation-ci-ctest.log), [provenance](evidence/native-mcp-stdio-cancellation-ci-provenance.json). The preceding initial transport pass at `7daf08e9ee4df1f983a77642872fde09703a5221` is preserved separately in [its evidence](evidence/native-mcp-stdio-ci-ctest.log). These actual process/pipe fixtures do not establish SDK interoperability or model-tool integration.

Negotiation checkpoint: [isolated CI run 37607766121](https://github.com/xlang-foundation/xMind/actions/runs/37607766121) passed all twenty-two native and twenty-seven extension contracts at `809ef148ba5a16778a0a1a98ca06637394497c00`. [CTest evidence](evidence/native-mcp-handshake-ci-ctest.log), [provenance](evidence/native-mcp-handshake-ci-provenance.json). Subsequent peer-request replies and the client owner additionally passed locally in the twenty-three-contract checkpoint below; their isolated twenty-three-contract CI run also passed, as recorded below. `mcp_handshake.cpp` probes `server/discover` with modern metadata. A valid discovery result selects the pinned modern revision; recognized modern protocol errors never trigger legacy initialization. Other probe errors or an explicit probe timeout select legacy initialization. Timeout retires only that probe, and late replies cannot consume initialization. Supported legacy replies are `2025-11-25`, `2025-06-18` and `2024-11-05`. Readiness remains false until the caller has actually written `notifications/initialized`. Returned capabilities and server descriptions are checked/bounded and remain untrusted metadata. The twenty-second required contract uses actual subprocess peers for modern/legacy exchange, non-method-not-found error fallback, timeout plus late probe, older legacy versions, acknowledgement ordering, post-connect request metadata and rejected versions/capabilities. It does not yet connect MCP tools to the agent or establish SDK interoperability. Legacy lifecycle rules are pinned to the [official initialization specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle).

The current official revision is `2026-07-28`. It carries protocol version and client capabilities on every request, with discovery instead of the earlier initialization handshake. The client must support this revision and interoperate with legacy `2025-11-25`; implementing only the old handshake would miss current servers. A modern unsupported-version response identifies a modern server and must not trigger an initialization fallback. See [official versioning](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning), [stdio negotiation](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio), and [discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover).

Requests carry `params._meta` with `io.modelcontextprotocol/protocolVersion` and `io.modelcontextprotocol/clientCapabilities`; client identity is supplied for display, never used as authorization. Modern results distinguish completion from additional input requests. Legacy missing result types retain their documented completion interpretation. Server-initiated requests belong only to the legacy era. The native implementation must distinguish malformed wire data, peer RPC errors, tool errors and incomplete input interactions. It must not flatten all of them into successful text. See [base protocol and metadata](https://modelcontextprotocol.io/specification/2026-07-28/basic/index).

The implementation proceeds through these product components:

1. A transport-neutral bounded UTF-8/JSON-RPC codec and request correlation layer. Reject duplicate fields, excessive nesting, malformed IDs, batches and unframed stdout logging. Bound messages, pending requests and unsolicited notifications; preserve request/result identity through fragmented reads.
2. Backend-owned stdio processes and Streamable HTTP adapters. Process launch comes from trusted server configuration, with explicit executable/arguments/environment and scoped encrypted credentials. Never inherit the complete backend environment into a plugin process. Use native process ownership, restricted handle inheritance and bounded stderr draining. Close stdin for graceful shutdown; terminate only the owned process group after its deadline. HTTP authentication and OAuth belong in the access adapter, separate from protocol/core logic.
3. Modern discovery/version selection and legacy initialization fallback, with capability validation and cancellation. Process death retires in-flight work. Discovery/listing may be repeated, but an effectful call is never automatically replayed merely because its response was lost; its durable operation remains uncertain.
4. Paginated tools/resources/prompts and schema validation, preserving structured content and unsupported content boundaries. Namespace tools by trusted configuration identity. Treat server instructions, annotations and result content as untrusted data. Remote `readOnlyHint` is not an authorization grant. See [official tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools).
5. Exact operation proposal/approval/claim/outcome integration for remote calls, then agent registry and CLI/VS Code configuration/inspection. The journal binds server configuration revision, selected tool and exact arguments to the authenticated controller. Runtime cancellation or transport loss after dispatch cannot prove that the server performed no effect. Recovery and attributed resolution remain explicit work.

Independent Node peers exercise real native pipes and HTTP messages, both protocol eras, fragmented UTF-8, unsupported-version negotiation, pagination, structured/tool-error results, cancellation, stalled/terminated peers and denied calls without dispatch. The pinned official server SDK now covers approved/denied HTTP resource and prompt calls through the native registry. SDK interoperability is an additional gate, not a substitute for these protocol and effect contracts. Stdio and HTTP AgentRunner subscriptions and direct graph MCP child ownership now have held-open peer acceptance over both transports for bounded sanitized events, cancellation and durable pre-terminal closure. Crash recovery/reconnection, modern additional-input requests, OAuth renewal, account-level resource mapping and full live tool-coding integration remain incomplete. Full MCP, A2A and graph support are not delivered by a wire parser alone.

Windows stdio implementation constraints: launch the explicitly configured executable directly, suspended, assign the owned job before resuming it, and supply only stdin/stdout/stderr via `STARTUPINFOEX`'s handle list. Construct an explicit environment; backend access/provider credentials are not inherited wholesale. A job controls lifetime of descendants, not their filesystem/network authorization. See Microsoft's [redirected child I/O](https://learn.microsoft.com/en-us/windows/win32/procthread/creating-a-child-process-with-redirected-input-and-output), [handle-list attributes](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute) and [job objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects).

Use cancellable overlapped parent pipe I/O rather than an unbounded blocking write to a peer that may stop reading. Drain stdout and stderr independently into bounded transport state; feed the wire codec on its single owning thread. Discard raw stderr by default so a plugin cannot expose credentials through backend/UI diagnostics. Cancellation must wait for I/O completion before freeing its buffer or `OVERLAPPED` state; a cancellation request alone does not prove completion. See Microsoft's [pending I/O cancellation rules](https://learn.microsoft.com/en-us/windows/win32/fileio/canceling-pending-i-o-operations). Graceful shutdown closes stdin, waits to a deadline, then terminates only the owned job and joins the I/O workers. Process/pipe tests must verify EOF, stalled readers, output backpressure, cancellation, descendant cleanup and absent inherited backend secrets before connecting this adapter to a model tool.

Legacy peer-request replies compiled and passed both local and isolated twenty-three-contract runs at `fe07a95d5984748aaabbd744a76bda9d75bb45ef`. `mcp_peer_reply` revalidates the original decoded request and preserves exact integer/string IDs. It answers `ping` with an empty result and unsupported methods with `-32601`; it never invokes sampling, roots, elicitation, models, tools or UI. It refuses modern peer requests and never responds to notifications. Actual legacy subprocess fixtures withhold the tool-list reply until ping and unsupported sampling have received their correlated responses. See [legacy ping requirements](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/ping) and [modern stdio restrictions](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio). This helper still requires the backend client owner to enforce negotiated era, bounded admission and connection lifetime.

Native stdio client owner compiled in Release and passed all twenty-three native contracts locally at `fe07a95d5984748aaabbd744a76bda9d75bb45ef`: [CTest evidence](evidence/native-mcp-client-local-ctest.log), [provenance and reused runtime binary hashes](evidence/native-mcp-client-local-provenance.json). The isolated [CI run 37608803467](https://github.com/xlang-foundation/xMind/actions/runs/37608803467) also passed all twenty-three native and twenty-seven extension contracts: [CTest evidence](evidence/native-mcp-client-ci-ctest.log), [provenance](evidence/native-mcp-client-ci-provenance.json). `McpStdioClient` composes the actual owned Windows process, wire decoder, request tracker and negotiation state. At that revision the only post-connect request API was paginated `tools/list`; tools/call was absent. The subsequent approval-backed registry checkpoint below adds private dispatch through the durable policy/effect journal. It bounds queued messages, unsolicited notifications, pages, names and cursors, retains input-schema/annotation descriptions as untrusted data, answers legacy peer pings, rejects modern peer requests, and retires the connection after malformed/interrupted discovery. Cancellation is attempted before shutdown; retirement never proves a tool outcome or automatically replays/reconnects. Readiness additionally observes actual process exit/fault state. The required independent real subprocess contract covers modern/legacy catalogs, exact cursor forwarding, ping/error replies, duplicate names, bad schema shape, unknown IDs, modern input-required results, notification floods, EOF, timeout and cancellation. Schema shape checks do not establish JSON Schema 2020-12 validation. Server configuration persistence, scoped credential references, registry names, cross-page deduplication, resources/prompts, SDK interoperability and agent/policy integration remain incomplete.

Approval-backed tool registry checkpoint: native C++ `McpToolRegistry` completes bounded discovery before exposing aliases, rejects duplicate tool names/cursor cycles, compiles input/output schemas with the pinned native JSON Schema 2020-12 adapter, and binds trusted configuration ID/revision plus exact discovered description/schema to each alias. `mcp_compact_object` removes only insignificant whitespace; request framing and raw response/schema extraction preserve number tokens and string escapes. The durable proposal retains exact compacted argument bytes as `arguments_json`. Every remote tool requires an authenticated controller decision through the existing journal, including tools advertising `readOnlyHint`. Only the registry can access the client's private tools/call method. One-use claims precede dispatch; definite pre-dispatch stops record failure, while potentially sent requests, RPC/tool errors, invalid output and lost replies retain uncertainty. Acknowledged success is explicitly peer-reported, with `independently_verified:false`; it never claims independent verification of arbitrary remote effects. Outcome storage failures leave the executing claim for restart recovery.

The full twenty-five-contract local run passed at `5b24f26a6ee2dd5e3da06aaee6169b5513a6a980` with actual independent subprocess file effects and embedded-xlang3 persistence: [original build/CTest evidence](evidence/native-mcp-effects-local-build-ctest.log), [binary/source provenance](evidence/native-mcp-effects-local-provenance.json). The [isolated twenty-five-contract CI run](https://github.com/xlang-foundation/xMind/actions/runs/37610809269) also passed, along with twenty-seven extension contracts: [CTest evidence](evidence/native-mcp-effects-ci-ctest.log), [provenance](evidence/native-mcp-effects-ci-provenance.json). Fixtures verify modern/legacy approved effects, denied/cancelled/pre-dispatch work, immutable argument/config/schema binding, duplicate identities, invalid schemas/arguments/catalogs/aliases, timeout/cancellation/EOF after a real effect, peer errors/invalid output, workspace quarantine, actual outcome-storage failure and restart without replay. This is component evidence, not live-model/UI or SDK interoperability. Registered configuration persistence, agent/CLI/view wiring, server/account-wide resource locking, adversarial-schema evaluation containment, full upstream JSON Schema conformance and modern interactive continuations remain required. Current quarantine follows the verified operation workspace; shared-server readiness is not established.

## Shared effect resources and bounded native schema evaluation

Subsequent source extends repository schema to version four. An operation retains its verified workspace plus additional backend-owned effect-resource keys. Claims check every resource within the same SQLite `BEGIN IMMEDIATE` transaction; no partial multi-resource claim is possible. MCP always adds the stable `mcp-server:<configuration-id>` resource, independent of configuration revision or workspace. Executing calls serialize other callers to that configured server, and uncertainty blocks them across workspaces. Resource states/events change atomically with the operation. Version-three MCP payloads are migrated into stable server resources; unattributable legacy MCP records fail migration. Failed migrations roll back. Configuration aliases representing the same external account still need explicit account-resource mapping; server identity alone does not establish account-wide isolation.

MCP schema admission and input/output validation now run through the adjacent native `xmind_schema_worker.exe`, not inside the agent process. A fresh owned worker receives only bounded schema/argument JSON strings via private JSON-RPC IPC. It uses the pinned native 2020-12 validator with no network/file resolver. The process gets 128 MiB committed-memory, two seconds user CPU, one process and a two-second wall deadline; cancellation retires the owned job. These are resource/lifetime limits, not filesystem/network sandbox claims. Worker failures are distinguished from actual schema/argument rejection. Received peer acknowledgements finish output validation and journaling within a fresh bounded worker budget even if the run was cancelled. The worker is included in native development bundles and carries no CPython execution/bridge.

The full twenty-six-contract local run passed. Existing real MCP file-effect fixtures now cover stable server quarantine across different opened workspaces. Repository fixtures cover multi-resource contention, independent domains, immutable resource binding, revision changes, migration/backfill and rollback. The new independent native budget fixture queries actual Windows job limits, observes committed-memory allocation refusal, and deliberately stalls a child to test wall timeout/cancellation; it never supplies production schema validation. Actual production-worker fixtures separately validate schemas/arguments, reject unavailable references and test expensive regex rejection/containment plus subsequent healthy evaluation. CPU flags are queried; exact OS CPU-timer scheduling and full upstream schema conformance are not claimed. Persistent MCP configuration, model/CLI/view activation, SDK interoperability, account-scope mapping and other protocol features remain incomplete.


Latest local resource/schema-worker evidence: revision `9582dee1e17f37fe5e00220dda4c1a63f53188fe`, all twenty-six native contracts passed. [Original build/CTest output](evidence/native-mcp-resources-schema-local-build-ctest.log), [source and reused-runtime/worker binary hashes](evidence/native-mcp-resources-schema-local-provenance.json). Allocation and regex resource faults are worker evaluation failures, not evidence that a schema is invalid. Received peer tool errors, actual output-schema rejection and unavailable output validation receive distinct journal reasons. Once permission is claimed, the owning effect adapter handles pre-dispatch cancellation and records its outcome; permission acquisition cannot conceal a claimed operation through a cancellation/storage race. Claimed encoding/storage failures stop execution for recovery.
Native job budget semantics follow Microsoft's [extended limits](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_extended_limit_information) and [basic limits](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_basic_limit_information).

## Registered stdio servers in the native agent

The subsequent official SDK interoperability checkpoint passed all **30 native contracts locally**. Actual modern `@modelcontextprotocol/server` 2.3.1 and legacy `@modelcontextprotocol/sdk` 1.32.1 peers use their own server/stdio transports and real file-effect handlers. The full native administrator/server/CLI/agent path verifies protocol selection, discovery, encrypted configured environment, exact incoming numeric bytes, approval, denial/cancellation, result continuation and lost-reply uncertainty after restart without replay. Inference is synthetic. [Fixture scope and pinned dependency lock](../Native/tests/sdk/README.md).

On 2026-10-15, the current Release server/CLI/admin build passed both official
SDK stdio peer contracts and the official SDK HTTP resource/prompt effect
contract (**3/3**, 18.79 seconds). This rerun validates the current source
against the pinned modern and legacy SDK packages; credentials and inference
remain synthetic fixtures. [Current-source binary hashes and test results](evidence/native-mcp-sdk-current-checkout-20261015.json).

The legacy SDK emits explicit Draft-07 schemas. The native adapter now admits canonical Draft-07 alongside the default/explicit 2020-12 dialect, validates each against its own built-in metaschema and compiles with the same dialect. It retains original schema bytes, no external resolver/default insertion, and the existing bounded native worker. Draft-07 tuple/dependency semantics and ignored `$ref` siblings are tested separately from 2020-12 sibling constraints. Unsupported root dialects remain explicit errors. This adds verified legacy tool interoperability without claiming full upstream conformance or other protocol features.

Exact tested source is `bbeb4db077adcb5cbb86c9e91d3d3fe199886e0f`: [full local build/CTest output](evidence/native-mcp-sdk-local-build-ctest.log), [binary and pinned dependency provenance](evidence/native-mcp-sdk-local-provenance.json). Its [isolated CI](https://github.com/xlang-foundation/xMind/actions/runs/37619215608) is in progress.

The preceding configured-agent source `1a3d5c1d5542cc1ce8eb3db1162063f7e5425b9c` passed isolated [CI run 37617251064](https://github.com/xlang-foundation/xMind/actions/runs/37617251064), all **28 native and 28 extension contracts**. That revision predates Draft-07 support and the official SDK contracts.

The native agent now loads durable backend-owned stdio configuration, starts an owned MCP client for each enabled server per run, discovers and validates its actual tools, and adds their bound aliases to the model request. Connections belong to that run; configured metadata is not a claim that a server is currently connected. Real `mcp.connecting`, `mcp.connected` and `mcp.discovered` events record progress. Controller approvals, exact argument binding, multi-resource claims, peer acknowledgements and uncertain outcomes use the existing journal. A lost effect reply ends the run without model continuation or replay. Outcome-storage failure degrades agent admission until recovery.

Configuration is replaced only by trusted startup or an offline administrator while the backend is stopped. The xlang3 information repository stores it separately from encrypted credential blobs. Revisions are assigned by the backend; unchanged settings retain their revision, changed settings increment it, and removed IDs are permanently retired. This is an immutable service snapshot, not dynamic/team configuration administration. Absolute executable and working-directory paths are required. Arguments are public literal metadata; use credential references for secrets.

Managed profiles also accept this document through `--mcp-config FILE` on
the console or native view. The browser launcher accepts the same option;
VS Code exposes `agentflow.mcpConfigPath`. Apply changes through
`--upgrade-backend` or **xMind: Apply Trusted Runtime Configuration**.
The native owner validates persisted revisions and retired IDs before its
protected handoff. An older owner without that preflight endpoint must first
upgrade without the MCP option. Reconnecting without an explicit file uses the
saved configuration. Set `enabled:false` for reversible disabling; removing
a server permanently retires its ID.

Example configuration file (replace paths with the actual trusted server):

```json
{"servers":[{"id":"project-tools","transport":"stdio","enabled":true,"executable":"D:\\tools\\server.exe","working_directory":"D:\\project","arguments":[],"credentials":[{"name":"SERVICE_API_KEY","scope":"server","id":"project-tools-key"}]}]}
```

Import and provision through the compiled native administrator while xMind Server is stopped:

```powershell
.\build\native\Release\xmind_admin.exe --db STATE_DB --modules XLANG3_MODULES --stdlib PURE_STDLIB import-mcp CONFIG_FILE
.\build\native\Release\xmind_admin.exe --db STATE_DB --modules XLANG3_MODULES --stdlib PURE_STDLIB put-mcp-credential project-tools SERVICE_API_KEY PRIVATE_SOURCE_ENV
```

`PRIVATE_SOURCE_ENV` names an environment variable privately provisioned in the administrator process. The secret itself is never a command argument or printed output. The administrator derives scope/ID from the registered reference and purpose from the exact configured command, directory, server ID and normalized environment name. Command changes require a credential provisioned for the new purpose. Existing credential IDs cannot silently change purpose; assign a new reference when changing the command. Storage uses the existing user-bound Windows DPAPI protection and embedded xlang3 SQLite adapter. There is no CPython executable/bridge.

The native server also accepts `--mcp-config CONFIG_FILE` before creating workers; omitting it restores saved settings. MCP agent execution requires the trusted execution workspace and supported model-tool capability. Model-free registered MCP graphs require the verified workspace and exact connector binding, with separate controller approval for each call. Metadata listing never executes a tool. Authenticated `GET /v1/mcp/servers` and `xmind_cli PORT mcp-servers` expose only ID, revision, enabled flag and transport, with `runtime_state:"per_run"`; they do not expose command paths, arguments or credential references/values. The existing sidebar presents exact proposals, names the external server/tool, and uses “Allow tool”. An uncertain MCP operation offers no retry or file-inspection inference; a succeeded operation is labeled peer-acknowledged, without independent verification.

Local Release compilation and all twenty-eight native contracts passed, including `native_mcp_configuration_contract` and `native_agent_mcp_http_contract`. The latter uses the actual compiled administrator, server and CLI, DPAPI credentials, embedded xlang3 persistence, independent MCP subprocesses and real files. It verifies restored configuration, restricted environment, exact numeric argument bytes, approval/denial/cancellation, peer-result model continuation and lost-reply uncertainty after restart without replay. Inference is explicitly synthetic. All twenty-eight extension contracts passed, including external-tool approval and uncertainty rendering. Actual populated editor MCP execution, live inference, SDK interoperability, Streamable HTTP/OAuth, resources/prompts/subscriptions, modern interactive continuations, shared-account mapping and full upstream schema conformance remain required.

The preceding resource/schema-worker revision `9582dee1e17f37fe5e00220dda4c1a63f53188fe` also passed isolated [CI run 37614949089](https://github.com/xlang-foundation/xMind/actions/runs/37614949089), all twenty-six native and twenty-seven extension contracts. Its evidence does not establish the newer configuration/agent integration result.

Live Responses acceptance attempt: revision `626363026e49d97599be102d2d30f6c10333ca87` connected to the official external filesystem server package `2026.8.31`, negotiated `2025-11-25`, and discovered its tools. The live `gpt-5.6-sol` turn then failed native model protocol validation after argument deltas, before any operation proposal or MCP tool dispatch. No completed read, approval, or model continuation is claimed; see [the bounded evidence](evidence/live-responses-mcp-read.json). The test peer was subsequently disabled in the preview through trusted native configuration, preserving existing conversations and provider settings. Native invariant diagnostics have been added for a subsequent acceptance attempt; the exact cause remains unverified.

The model catalogue retains bounded fingerprint aliases for dispatch and now includes the original peer tool name as JSON-quoted, explicitly untrusted metadata alongside the peer description. This lets a model identify tools referenced by their MCP names without changing alias ownership, schema validation, controller approval, or dispatch. The updated native effect contract checks catalogue identity using its independent subprocess peer. It passed the exact `46262d6` hosted gate: 52 native, 73 extension and 14 browser contracts. [Provenance and scope](evidence/native-model-protocol-diagnostics-hosted-provenance.json).

The verified `46262d6ef7949a9caf778ccb6cf74733ef28b5ac` native/browser pair is now installed in the isolated preview. A separate live Responses retry completed an actual `filesystem-public / read_text_file` call through the official filesystem peer `2026.8.31`, negotiated protocol `2025-11-25`, and continued to the exact first heading of `doc/architecture.md`. The native operation recorded `succeeded` and a peer acknowledgement; the independent acceptance controller additionally compared returned text with the repository file. The controller sent an explicit CLI allow only after checking the exact public path, tool, server/configuration revision, ownership, fingerprint and expiry. This was not an observed human UI approval click. The actual result, operation and provider usage rendered in the browser, and the original connection survived the paired update. [Live retry evidence](evidence/live-responses-mcp-diagnostic-read.json).

The original failed attempt remains recorded separately. Its precise cause is unproven; a successful later turn does not establish that the earlier protocol failure was diagnosed. Acceptance covers one approved external stdio read and live model continuation, not full MCP transport/authentication/resource/subscription parity. The public-document peer is enabled in the preview at configuration revision 3.

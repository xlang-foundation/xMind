# xMind / AgentFlow architecture proposal

The [single-server specification](single-server.md) defines the process
model, client interfaces, workspace ownership and crash recovery. The
[Windows acceptance record](evidence/single-server-acceptance-windows-20261231.md)
distinguishes tested portable behavior from remaining installed-service and
cross-platform checks.

## Native process IPC contract

xMind follows Cantor's root/service registration in CantorAPISet.h and direct
worker method calls in src/Tasks/WorkerProcess.cpp. Register the xmind root at
startup, expose service classes/subobjects through APISET, and invoke their
methods through the standard xlang3 SDK. xlang3 owns IPC serialization, remote
references and transport. Cantor's network-task DataFrame path is a separate
mechanism and is not part of this IPC contract.

The registered hierarchy is defined by RootApi in
[Native/src/xmind_ipc_api.cpp](../Native/src/xmind_ipc_api.cpp). Each process binds
the services and capabilities it owns. The root organizes service classes;
execution remains on their bound subobjects.

| Registered service | Methods / role | Admission |
| --- | --- | --- |
| Host() | ApiVersion, Transport | Public transport metadata |
| Sessions(ownerToken) | Open, Create | Existing local backend owner token |
| Runs(ownerToken) | Open, Start, Cancel | Existing local backend owner token and backend admission |
| Workers().Open(ticket) | Model, Journal, Reads, Files, Processes, Remotes, Callables | Captured worker lease and capability |
| Executions().Open(ticket) | Execute, Status, Cancel, Close | Exact child PID/scope and one-shot execution capability |
| Planning().Open(ticket) | Identity, Healthy, Invoke, Resume; operation Status/Result/Cancel | Captured planning owner and original budget |
| WorkerLinks().Open(ticket) | Deliver, Close | Private inherited startup/lifetime rendezvous |
| PythonTools().Open(capability) | Identity, Invoke | Private trusted callable worker capability |
| Schemas().Open(capability) | Identity, Validate | Private schema child capability and one-time evaluation |

Clients use the supported xlang3 SDK remote-object API, as in Cantor. SDK values,
remote references and method arguments use xlang3 IPC serialization. Schema JSON
and tool argument text remain domain inputs. The packet peer and callback binders
used for crash/cancellation fixtures live under Native/tests and BUILD_TESTING;
production executable link inputs exclude that fixture library. Client adapters
still contain string-method fixture fallbacks, which remain cleanup work.

The current private worker services beneath xmind.Workers().Open(ticket) are
Model(), Journal(), Reads(), Files(), Processes(), Remotes() and Callables().
Requests, events and results use SDK values.
Long work returns an operation object exposing Status, Events, Result and
Cancel. The backend keeps lease admission, credentials, budgets, permissions and
durable effects. Third-party callers use the registered public service API;
private worker tickets remain scoped to their admitted worker.
The native Executions().Open(ticket) service exposes one-shot Execute,
Status, Cancel and Close. Product supervisors use these SDK methods with exact
endpoint PID and scope checks; legacy execution/cancellation packet fallbacks
are removed. Private inherited rendezvous/liveness and obsolete RPC scaffolding
remain migration work. The product child now owns a captured native SDK worker
context without constructing an RPC peer; runner adapters accept that context.
The product supervisor also owns native execution control directly, with no
packet reader or dispatch handler; native retirement retains physical identity
and durable lease checks.
Private startup/liveness now opens WorkerLinks().Open(ticket) beneath the same
xmind root. Its Deliver(operation,payload) and Close methods use SDK arguments;
the old JSON/HMAC frame codec and separate worker remote root are deleted.
Private inherited OS bootstrap and higher-level legacy fixtures remain.
Planning().Open(ticket) now has a native SDK boundary with Identity, Healthy,
Invoke and Resume; long calls return Status/Result/Cancel operation objects.
Only captured attempt/call identifiers cross the boundary. The old planning
packet adapter is deleted. Native acceptance and rejection now settle worker
claims atomically with their canonical native records. Journal now exposes
ReservePlanningContinuation(call,attempt), limited to a signed native turn,
exact live lease/generation and original active segment. It consumes one held
charge and records generation-bound funding; start/finish retain that authority.
Context-managed journals refuse the plain path. Initial, rejected and inspection
admission, typed context funding, shared production scheduling, and clean
pause/resume handoff are implemented for eligible main process roots. Both read
and coding roots can plan and delegate through the same SDK services and root
budget; built-in workspace profiles enable this composition. Focused contracts
cover plain and counted context, selected tools, approvals, denial, cancellation
and service reopen without replay. Nested planning inside dynamic process
children, broader restart-policy binding and full delivery acceptance remain
open. See [current validation](VALIDATION_STATUS.md).


The October 9 product decision defines three native components: **Agent
Runtime + Coding Agent / Harness + AI Model Gateway**. One `xmind` executable
provides backend and console modes; public authoring uses **Agent + Tool +
Graph**, YAML/Markdown with optional xlang3 Python or a programming API.
Planning is optional. Shared backend HTTP/SSE and durable browser/CLI history
are implemented and have installed live validation. Internal workers run the
same xmind executable and expose native C++ remote objects and methods through
the xlang3 SDK's shared-memory IPC. Read and coding process placement and native
tool-worker delivery are implemented. Current candidate browser and explicit-port
CLI coding checks cover actual reads, reviewed edits and Node verification with
scripted providers. The candidate has not replaced the installed runtime; current
rendered VS Code and managed-profile delivery acceptance remain separate.
See [the agreed product design and implementation boundaries](runtime-product-design.md).

The installed 0.1.38 checkpoint validates the unified executable with a fresh
local profile: real browser coding, an xlang3-hosted application, persistent
server start/stop and CLI execution against the same backend. The browser
restores the CLI's exact 36-message conversation and supplied usage records.
Actual VS Code pane activation and complete current native qualification remain
separate. See [installed browser lifecycle evidence](evidence/coding-package-0.1.38-20261019.json)
and [shared CLI/browser evidence](evidence/shared-cli-browser-coding-0.1.38-20261019.json).

The initial `3fc4204` planning source also passed its [exact hosted gate](https://github.com/xlang-foundation/xMind/actions/runs/37808089507): **77 native / 119 extension / 26 browser** tests, all 16 successful steps, model-free integration and 18 verified VSIX assets. Downloaded archives and original logs match their recorded digests. Installation, rendered/live planning and editor acceptance remain separate. [Hosted source and scope evidence](evidence/native-dynamic-plan-hosted-provenance.json).

![Architecture](architecture.svg)

The platform combines xMind's general-agent and graph concepts with selected coding-workflow ideas from OpenCode and provider-coverage research from LiteLLM. Those projects are references only: xMind has its own native engine, provider adapters, APIs, commands and user experience. Compatibility and feature parity with them are not requirements. We implement the shared core in C++. xlang3 runs scripts, skills and compatible pure-Python libraries. The CLI and IDE use the same backend. This is the proposed design; it does not claim that the native implementation is complete.

Coding has three OSS clients: native console CLI, HTML/browser UI and the VS Code extension. They use the same local xMind Server API and durable session/event contracts. Views render backend state; execution, tools, permissions, model routing and persistence remain in C++ with embedded xlang3.

Browser and computer control follows the user's 2026-10-28 scope decision:
xMind connects to external automation tools through its native MCP client.
The MCP server owns the browser or desktop driver; xMind retains tool admission,
permissions, workspace/session ownership and Activity reporting. Skills describe
the workflow but do not provide the executable driver. This decision does not
claim that a browser or desktop MCP server is already configured or validated.
Nexus may add its own controller later; that private implementation is outside
the current xMind work. xMind's FastAPI UI continues to run inside xmind.exe
through embedded xlang3, independently of an automation MCP server's runtime.

The installed 0.1.4 checkpoint completed an authenticated native owner upgrade
in the existing TestProj profile, preserving all 22 messages and seven runs.
The launcher retains the profile database and explicitly rejects unknown owner
outcomes. [Installed evidence](native-file-patch.md) and the
[runtime handoff contract](native-runtime-handoff.md) record the verified scope.
The unified executable's fresh-profile installed validation is recorded above.
It uses one current package format and requires no legacy-profile migration;
the older 0.1.4 installation is historical evidence for its own source only.

## xMind OSS specification — revised 2026-10-07

xMind is an open-source general-purpose agent platform with a native coding
engine. A single agent and graph agent nodes share execution, tools, permissions,
models and persistence. Coding is a first-class use of that engine. The repository
remains xMind; AgentFlow describes its single-agent and graph capability.

| Required OSS capability | Completion boundary |
| --- | --- |
| Native C++ core with embedded xlang3 | Actual execution through supported native SDK ownership rules; no CPython runtime or native-extension fallback |
| Local xMind Server and SQLite | Durable sessions/history/events, encrypted credentials, recovery and concurrent client inspection; database I/O through xlang3 |
| Single and graph agents | Shared real model/tool engine, dynamic delegation/replanning, dependencies, branching, human input, cancellation and checkpoints |
| Coding engine and CLI | xMind-owned coding workflows with real workspace/Git/process tools, approvals, context management, reviewable changes and interactive console workflows; OpenCode is a source of selected ideas, not a contract |
| Browser and VS Code | Right-side agent UI, resizable layout, bottom model chooser, Settings, durable connection, rendered history/code and actual response metrics |
| Native providers | Broad frontier-model support guided by ecosystem research, including LiteLLM's provider inventory; xMind-owned provider protocols, authentication, account model discovery and encrypted keys, with per-model capability and live acceptance evidence |
| MCP and A2A | Native interoperability over in-scope transports, shared permissions/execution, independent peers and actual protocol acceptance |

Team-server features (organizations, shared company sessions, multi-user/tenant
authorization and distributed workers), PostgreSQL, WebRTC/signaling and a
standalone Electron IDE are **excluded from xMind OSS**, reserved for CantorAI's
closed-source **Nexus** project. They are not deferred OSS milestones or
OSS completion blockers. Backend/view separation and repository/API contracts
remain extensible; private product modules are not bundled into OSS. Local
authentication, credential protection, workspace boundaries and tool approval
remain required. Browser UI and VS Code remain OSS deliverables.

### Local and Nexus connection profiles

The [connection-profile contract](connection-profiles.md) specifies the selector,
authentication and execution distinction, shared binding and acceptance sequence.
Its [diagram](connection-profiles.svg) shows the public/private boundary.

xMind supports both single-user local execution and an optional connection to a
Nexus team server. A **Local profile** uses the local agent runtime, authorized
workspace and SQLite state. A **Nexus profile** binds the local xMind agent and
workspace to an authenticated Nexus server over the same versioned command/event
protocol. CLI, browser and VS Code select that connection profile. Selecting Nexus
does not move the workspace or require remote SQL access.

| Boundary | Local profile | Nexus profile |
| --- | --- | --- |
| Runtime/workspace | Local xMind core | Local xMind core with an authenticated connection client; no network-assigned workers |
| Sessions and coordination | Local backend and SQLite | Nexus owns shared sessions, team policies, scheduling and durable shared events in PostgreSQL |
| Local persistence | Sessions, configuration, encrypted credentials and execution journal | Connection/authentication metadata and local effect receipts; shared records stay server-owned |
| Model-provider keys | Local backend resolves its own encrypted keys | Server-owned provider routes keep team keys on Nexus; worker access requires an authorized model-service contract |
| Capabilities | Verified local features | Explicit authenticated server/worker capability negotiation; no inference from a URL or profile name |
| Later cluster integration | None required | Cantor Cluster adapter belongs behind Nexus's scheduler/worker boundary |

Connection profiles are separate from provider profiles (for example OpenAI or
Claude). Model configuration does not select a storage server, and a connection
profile is not a provider credential. Session/run/model choices and credentials
must be scoped to the selected connection so two servers' identities cannot mix.
Nexus connections require authenticated encrypted transport and validated protocol
versions. Disconnect or server failure must not silently re-submit a Nexus task
as local work. Local execution continues independently when Local is selected.

Nexus remains the private team-server implementation. Scope correction, 2026-10-25: xMind workers are local processes using standard xlang3 IPC. Cross-node worker enrollment, assignment, leases and fencing belong to later Cantor Cluster work and are not xMind delivery requirements. Generic authenticated connection clients remain separate from network worker execution.

The backend owns connection profiles; views receive public labels and connection
status only. A profile has a stable local ID, kind (`local` or `nexus`), display
name and configuration revision. Nexus profiles additionally bind a validated
HTTPS origin, negotiated protocol version, authenticated server identity and an
encrypted authentication reference. Server-issued organization/project/workspace
IDs are resolved after authentication; entering those IDs in a client grants no
authority. Selecting a profile changes the view and admission context, while
already admitted runs retain their original connection identity. It does not
cancel, transfer or replay those runs. Event cursors are scoped to the connection
and session, so changing servers cannot reuse another server's event history.

Local process workers retain native ownership, cancellation and tool approval checks. xMind does not enroll local workspaces for network-assigned execution.

OpenCode informs selected coding, CLI and editor design choices. Its API and feature
inventory is reference material only: xMind does not target API compatibility,
feature parity, or a completion score against another product. xMind defines and
validates its own workflows and contracts. Historical checkpoints prove only their
recorded scope.

## How the three inputs combine

| Input | Contribution | Implementation boundary |
| --- | --- | --- |
| Existing xMind | Callables, agents, graph connections, sessions and planning | Audit retained C++ behavior and port useful concepts; replace old xlang package bindings with the supported xlang3 SDK |
| OpenCode 2 | Coding tasks, workspace tools, permissions, context handling, sessions, CLI and IDE interaction | Feature and acceptance reference only; our C++ engine and tools implement the behavior |
| LiteLLM | Provider/model inventory, authentication patterns, capability differences and normalized model interaction | Reference only; native adapters implement each provider's wire protocol and map it to our common contract |

A coding agent is a configured general agent: repository instructions, coding tools and a selected model. A graph agent node invokes the same engine. Coding and general-agent execution do not develop separate session stores, permission systems or model integrations.

Normal coding defaults to the dynamic agent/tool loop. Registered graphs are optional orchestration around the same engine. The native dynamic planner supports model-selected agent, human and deterministic tool dependencies, protected revisions, durable pauses and separately approved coding effects under shared budgets. Deterministic nodes include workspace/process operations and registered MCP tools, resources and prompts; outbound A2A calls use the same policy and result-recording path. Nested plans are bounded by depth and root budget. Native contracts cover parsing, authorization, execution, MCP/process/A2A results, nested pauses and restart recovery. Live OpenAI planning has completed in the webpage and VS Code, and focused code-edit/process plans have passed through each client. Exact implementation and scoped evidence are in [dynamic-agent-execution.md](dynamic-agent-execution.md) and [current validation](VALIDATION_STATUS.md).

The current local webpage and VS Code Development Host have completed focused coding acceptance, including live provider selection, reviewed edits, xlang3 process execution, restore, and dependent plan nodes. These results establish bounded local workflows, not broad coding reliability or installed-package release acceptance. Wider external MCP/A2A interoperability, provider-specific behavior, recursive plan limits under load, full context-compaction behavior, and release installation/upgrade acceptance remain open. Nexus team coordination and private deployment features remain outside OSS.

## Runtime components and ownership

The service owns configuration, credentials, workspace registrations, sessions and execution. Clients submit requests and display committed state. A disconnected editor does not own or stop an agent. Client reconnection uses durable event cursors.

The C++ scheduler owns root runs and graph-node executions. A session permits one active root run, including a paused run. Parallel graph nodes are child executions within that root run, not competing root runs on the same session. Each has its own model conversation and checkpoint; results join into the graph's state. A2A delegation records the remote task and peer identities under the calling execution.

The native engine owns the model/tool loop. It consumes a provider stream and produces normalized events, requests tool actions through the tool registry, and records resulting conversation parts. Providers, tools and script callbacks do not directly transition root runs or publish durable completion events.

The C++ repository owns contracts, transactions and durable sequence numbers. xMind OSS uses local SQLite, with database I/O through embedded xlang3. PostgreSQL belongs to the separate Nexus project. See [database-backends.md](database-backends.md) for adapter and ownership rules. State changes and their corresponding events commit together. An event publisher exposes committed events only. A dedicated persistence runtime/thread owns database handles and performs parameterized operations. Scheduler and HTTP threads submit owned requests; they do not share runtime values. The service must obtain a backend-appropriate ownership lease before startup recovery; opening another API/CLI process must not mark live runs interrupted.

SQLite stores sessions, conversations, events, agent/graph definitions, model/provider configuration, workspace/tool settings, approvals, checkpoints and other backend information. Credentials use a separate encrypted-blob table with public metadata and credential references. On Windows, C++ protects credential blobs with DPAPI before passing them to xlang3 for insertion, and decrypts them only for the provider/connector that needs the secret. Native contracts cover protection, encrypted storage, metadata and revision binding, and reopen behavior; see [credential storage](credential-storage.md). Secret values never enter public model/configuration discovery, events or conversation context.

The policy service evaluates every effectful tool action using its actual arguments, workspace and run identity. Approval grants apply to the recorded operation; changed arguments require a new decision. A remote MCP tool and a script-exposed tool use the same policy path. Approval expiry, denial and cancellation never imply permission to execute.

## Principal contracts

| Contract | Required information |
| --- | --- |
| ExecutionContext | Root run, node/activity identity, workspace, agent configuration, deadline, cancellation and policy context |
| ModelRequest | Provider-qualified model/deployment, typed conversation parts, tool schemas, requested capabilities and provider options |
| ModelEvent | Text/reasoning fragments, tool fragments, usage, finish information and classified errors; retain provider-specific continuation data |
| ToolDescriptor / ToolInvocation | Versioned name/schema, declared effects, arguments, invocation ID and execution context |
| ToolResult | Typed output, artifacts, change references and failure information; distinguish uncertain effects from definite failure |
| RunEvent | Durable sequence, root run/activity identity, kind, version and typed payload; replayable by every client |
| NodeCheckpoint | Definition/version, inputs, output references, execution state and effect records needed for recovery |

Attachments and tool output are typed parts or artifact references, rather than flattened strings. Model capability metadata distinguishes supported, unsupported and unknown. Unsupported requested tools, reasoning controls or input types produce explicit errors. The catalogue can be extended with user-defined deployments; a new model ID does not require a new engine.

## Typical coding run

1. A client supplies a session, workspace, prompt, file references and model selection. The service validates configuration and atomically creates the root run and queued event.
2. The engine assembles scoped instructions, conversation and tool definitions, then calls the native provider adapter.
3. Provider output becomes shared events. Complete tool-call arguments are validated before the tool registry is invoked.
4. Policy evaluates the actual operation. When approval is needed, the run exposes an approval request to all clients and waits for an explicit decision.
5. The tool executes, records its result and any change/artifact references, and returns a typed conversation part. The model continues through the same engine.
6. Completion, failure or cancellation is persisted with its final events. The CLI and editor read the same results and reviewable diff.

Graph execution wraps this lifecycle with scheduling, state passing and checkpoints. Human-input nodes pause durably. Tool nodes invoke the same registry; local agent nodes invoke the same engine; remote nodes use the native A2A client. Bounded loops and joins are graph semantics, not a second model loop.

## xlang3 integration

Internal worker communication uses the SDK's C++ RegisterPackage,
RegisterRemoteObject, LrpcListen and ImportRemote APIs. Keep one native worker
implementation without a duplicate named-pipe transport or script-only RPC
wrapper. Backend-owned permissions, approvals, model credentials and SQLite
remain authoritative. Private inherited handles bootstrap worker capabilities;
browser/API and external MCP/A2A/process interfaces retain their required
protocols. [Current worker scope and qualification](VALIDATION_STATUS.md).

The inspected SDK provides `X::Runtime`, `EvalFile`, `AddImportRoot`, `RegisterPackage`, `X::Value` and the C ABI. Package registration borrows its native service: that service must outlive the runtime and its package values. Value retain/release and borrowed-buffer lifetimes are explicit obligations of the bridge.

Propose one owning execution thread per embedded runtime until threading behavior is verified. Do not share runtime values across scheduler threads. Convert callback arguments/results to owned contract values at the boundary; use length-aware string/byte APIs and copy borrowed data before later runtime calls. The native package exposes approved operations through the tool registry, not unrestricted pointers to engine state.

Initially, embedded scripts are trusted extensions. Embedding does not by itself sandbox arbitrary filesystem, process or network access. Tool-registry checks govern registered platform operations; they do not establish containment of arbitrary imported script code. A future isolated xlang3 worker can support stronger containment without changing the engine/tool contracts, but worker isolation must be implemented and tested before it is advertised.

Pure-Python packages may be installed using pip executed on xlang3. No CPython interpreter or CPython native binary is used. Confirmed missing xlang3 native APIs are discussed with the user before runtime changes or workarounds. Core networking and protocols use native C++ libraries. Persistence uses embedded xlang3's SQLite interface, so its behavior must pass the repository contracts. External Python MCP/LiteLLM SDK imports do not gate native protocol/provider implementations.

## Recovery and provider behavior

Cancellation propagates from the root run to children, provider requests, local processes, script execution and remote tasks. Each integration must distinguish confirmed stop from requested stop. Runtime interruption and hard process termination need their own validated contracts; neither can be inferred from the current SDK's file-evaluation API.

Retry transient provider failures only within explicit limits and before externally visible continuation makes replay ambiguous. A partially streamed reply cannot silently restart as a fresh successful reply. Retrying tools or remote tasks requires proven idempotency. After a crash, incomplete effects remain uncertain and need reconciliation; checkpoints alone do not prove exactly-once execution.

## Native build boundaries

The legacy `ThirdParty/xlang` build, Core/services/plugins and Python/FastAPI prototype were removed at the user's request. Root CMake delegates to `Native/` and uses the supported xlang3 SDK. Native infrastructure dependencies and licenses remain pinned. Useful xMind behaviors require native acceptance tests; the old package ABI does not establish compatibility. Git history preserves the removed material, which is not production implementation evidence. Generic xlang3 dependency and native-runtime probes remain separate from the agent backend.

First establish native persistence and event contracts, then the service/CLI, engine/provider/tools, protocol interoperability, graph execution and editor workflows. OpenCode and LiteLLM inform design research; xMind's user requirements define the implementation and acceptance scope. The platform remains incomplete until its native behavior, live peers/providers and actual IDE interaction have been validated.

The superseded direct-SQLite store implementation and its optional build were removed. Shared session/run/event records live in `Native/include/agentflow/records.hpp`; production persistence uses the embedded-xlang3 SQLite repository. Its transaction/recovery behavior is covered by the current native contracts. PostgreSQL is excluded from OSS. Later native backend/agent checkpoints are recorded in milestones.md; full in-scope coding/provider/protocol acceptance remains required. The backend lease source is independent of SQLite access and remains applicable to the SQLite deployment.

# xMind single-server specification

**Status** — Implementation is underway. Windows validation covers the
[workspace catalogue](evidence/single-server-workspaces-windows-20261231.md),
[storage relocation](evidence/single-server-storage-windows-20261231.md),
[parallel goals](evidence/single-server-parallel-goals-windows-20261231.md) and
[portable owner recovery](evidence/single-server-windows-service-20261231.md).
The [shared client check](evidence/single-server-shared-clients-windows-20261231.md)
also exercises live updates and goal review in Edge. The
[startup checks](evidence/single-server-faulted-startup-windows-20261231.md)
cover silent, conflicting, incompatible and disappearing endpoints.
The [interrupted command checks](evidence/single-server-interrupted-command-windows-20261231.md)
cover owner death after a file change and cross-client review.
The [worker crash checks](evidence/single-server-worker-crash-windows-20261231.md)
cover a worker exiting during a command, continued service for a second
session and review in Edge.
The [queue checks](evidence/single-server-queue-windows-20261231.md)
cover a change of goal, restart with multiple queued prompts and
cross-client cancellation.
The [dispatch checks](evidence/single-server-dispatch-windows-20261231.md)
cover restart after a prompt has a run ID and before the worker starts.
The [goal context checks](evidence/single-server-goal-context-windows-20261231.md)
record which revision reaches the model interface during ordinary chat.
The [Windows rebuild and POSIX handoff](evidence/single-server-ipc-windows-20261231.md)
record the native client generation check and the remaining platform tests.
The [approval restart checks](evidence/single-server-approval-windows-20261231.md)
cover offline expiry, preserved pauses, and a command interrupted before approval.
The [local app checks](evidence/single-server-app-grants-windows-20261231.md)
cover CLI issuance over IPC, session isolation and revocation over loopback HTTP.
The [Windows observer checks](evidence/single-server-observers-windows-20261231.md)
cover read recovery with a native SDK fixture and service restart policy.
The [lost reply checks](evidence/single-server-receipts-windows-20261231.md)
cover one-shot admission recovery, including a database reopen.
The [Windows browser checks](evidence/single-server-browser-scope-windows-20261231.md)
cover desktop policy and local browser process identity.
The [Windows acceptance record](evidence/single-server-acceptance-windows-20261231.md)
maps each gate to the available evidence and documents service stop handling.
The [full Windows run](evidence/single-server-graph-origins-windows-20270101.md)
covers all 197 registered tests and the packaged single-server startup check.
The acceptance table below describes the full target. This specification
supersedes earlier designs that start a backend per workspace or require a
local xMind profile.

## Operating model

Ship one xMind product executable, `xmind.exe` on Windows and `xmind` on Linux
and macOS. At most one process on a machine may own xMind Server. Workspaces,
OS login sessions, installation paths, versions and command-line options must
all observe the same ownership rule. Clients and task workers may run concurrently
as other processes of the same executable.

```text
Interactive CLI, one-shot CLI, VS Code via xmind
                    │
              xlang3 IPC                 Browser, local applications
                    │                              │
                    │                       HTTP REST + SSE
                    └──────────────┬───────────────┘
                             xmind serve
                      shared C++ application services
                 ┌─────────────────┼──────────────────┐
          workspace registry   sessions and goals   scheduler
                 │                 │                  │
                 └── SQLite via embedded xlang3       ├── in-process tasks
                                                      └── xlang3 IPC
                                                           └── xmind workers
```

The server owns execution, scheduling, permissions, model access, credentials,
the operation journal and all database writes. Clients display state and submit
commands. Closing a client detaches it. Only an explicit cancellation or a
backend policy decision stops work.

### Command surface

| Invocation | Required behavior |
| --- | --- |
| `xmind` or `xmind serve` | Start the server or verify the existing owner and exit silently. Double-clicking the executable has the same behavior. |
| `xmind cli` or `xmind chat` | Attach an interactive terminal to the selected workspace. |
| `xmind tray` | Show one companion icon on an interactive desktop when the server cannot own it there. Exit if the icon already exists. |
| `xmind -p "…"` | Submit one prompt, report the outcome and exit. Support redirected input and machine-readable output for automation. |
| `xmind --workspace DIR` | Select a workspace explicitly. The same option applies to chat and one-shot commands. |
| `xmind workspaces` | List accessible workspaces through the server. |
| `xmind --continue` or `xmind --resume ID` | Continue the conversation with the latest saved user turn in the selected workspace or attach to the specified session after authorization. |
| `xmind web` | Connect to the same server and open the browser UI. |
| Private worker modes | Accept only backend-issued capabilities for assigned work. Workers never start a server. |

For `--continue`, the backend reads the newest top-level user message across
accessible conversations in the selected workspace. A delayed assistant
reply, child task prompt, rename or empty draft cannot redirect the terminal.
If there are no saved user turns, use the newest accessible conversation.
If none exists, report that condition without creating one. The order of
the session catalogue stays unchanged. Use `--resume ID` to select a
specific conversation, including with an older server that cannot resolve
the latest turn. The [Windows continuation check](evidence/single-server-continue-windows-20270101.md)
compares the two selection modes.

These are target commands. Preserve the current interactive console and supported
automation protocols during the transition. The REPL must expose session
selection, activity, goals, tasks, model selection, approvals, cancellation and
detach. Test executables and runtime dependencies such as xlang3 libraries are
outside the one-product-executable rule.

The interactive server owns its tray icon. A service can use the same
executable as a companion in the user's desktop session. The menu shows
server status and **Open Web UI**. The Web UI lists all authorized
workspaces and updates when other clients create workspaces or sessions.
Keep workspace selection in the Web UI. Exiting a companion leaves the
server running. Stopping a portable server requires explicit confirmation.

## Discovery and singleton ownership

Use the well-known local xlang3 IPC endpoint `lrpc:17642` for machine
discovery. The endpoint, workspace directory and HTTP port confer no authority.

All launch paths share the same discovery and readiness checks. `xmind serve`
must enforce ownership itself, even when invoked directly.

1. The server candidate acquires a machine-wide OS lock before opening state
   for writing, starting workers or binding listeners. Use a protected global
   named mutex on Windows and an OS-held lock on a protected local file on
   Linux and macOS. Hold the lock through shutdown. Children must not inherit it.
2. When the lock is held, probe the existing owner's xlang3 host service.
   Verify identity and protocol compatibility. A second `serve` exits zero
   for a compatible ready owner. A client attaches to that owner.
3. During startup or recovery, wait with a bounded deadline and backoff.
   If ownership disappears, retry discovery and acquisition. A silent,
   incompatible or unauthorized owner returns a diagnostic and a nonzero
   result. Never kill it, choose a second port or create another database.
4. The lock holder establishes a new server generation, binds the endpoint,
   opens storage and reconciles prior work. Publish readiness only when
   the server can safely admit requests. A conflicting endpoint or failed
   initialization must fail closed and release owned resources.
5. On orderly shutdown, stop admissions, persist outstanding state, retire
   listeners and release the lock last. An abandoned lock requires recovery.
   A stale PID or a leftover lock file alone cannot establish ownership.

Host discovery must report lifecycle state, service contract version, supported
capabilities and server generation. Provide process identity for authorized
diagnostics. Keep credentials and workspace data out of public health replies.

On Windows, concurrent portable launchers can observe an offline machine
before a server child exists. A lock inside a data folder cannot coordinate
launchers using different folders. After an offline probe, each launcher
waits up to 30 seconds for `Global\xMind.Server.Startup` and repeats discovery
while holding it. This includes recovery after an abandoned startup.
Only a launcher that still sees no owner may proceed with cold preparation.
It holds the mutex through readiness. A waiting desktop launcher exits when
it finds the owner, before creating a landing folder. A workspace client
uses the discovered store and verifies the same PID and generation after
acquiring its store locks. A change requires a new connection.

The startup mutex grants no ownership and is never inherited by a child.
The server acquires its own `Global\xMind.Server` mutex for its lifetime.
Clients that initially see a ready server skip the startup mutex.

The native client gives each discovery exchange up to five seconds, including
import and metadata reads. It checks the endpoint PID and generation around
the exchange and verifies the owner lock before accepting a remote response.
For a starting or stopping owner it backs off from 25 to 300 milliseconds
within a 30-second startup budget. These limits use the calling thread's
xlang3 LRPC deadline. They do not set time limits on models or tools.

## Interfaces and ABI

Native clients and workers use the supported **xlang3 native SDK and ABI**.
Register the `xmind` root and service objects through the SDK's APISET mechanism.
Use SDK values, remote references and method calls. Preserve private,
capability-bound worker channels where required. Do not introduce a custom
wire protocol or silently switch the managed CLI to HTTP.

Version the xMind service contract independently of the xlang3 binary ABI.
Check SDK/runtime compatibility at load time and service compatibility at
connection time. An incompatible client must report the mismatch before
submitting work. Release tests must exercise the packaged SDK and runtime.

Expose host, workspace, session, goal, task, run, model, tool, settings and
event operations through shared C++ services. The browser and external local
applications use an authenticated, loopback-only versioned REST API. Document
the [supported subset in OpenAPI](xmind-local.openapi.json), including errors, authorization, request IDs,
pagination and event cursors. Stream activity through server-sent events (SSE).
Local applications receive scoped access, never the server's owner credentials.

Both adapters enforce the same workspace boundaries, admission rules and
approval checks. A CLI submission must appear in an already open Web UI without
refreshing. A user can inspect or cancel it from any authorized client.

### Local application access

On Windows the owner can pipe a credential for an existing session directly
to a trusted local application. Use a private pipe to the recipient's stdin.
Keep its contents out of transcripts, files and shell history.

```text
xmind --workspace DIR app-grant SESSION observe 300 | TRUSTED_APP
xmind --workspace DIR app-revoke GRANT_ID
```

The managed CLI verifies the workspace over xlang3 IPC. The recipient gets
one JSON object with the loopback origin, token, public grant ID, scope,
session ID, workspace ID, membership revision and expiration time. It sends
`Authorization: Bearer <token>` only to that origin. The CLI rejects direct
terminal and regular-file output for issuance. Keep the public ID for early
revocation. Only the owner can issue or revoke grants.

| Scope | Allowed operations in the bound session |
| --- | --- |
| `observe` | Read session metadata, the current goal and summary, inbox, run status, events and live event streams |
| `submit` | Observe and enqueue text using a caller-supplied stable `id` and `content` |
| `cancel` | Observe, withdraw a queued input and request cancellation of a run |
| `submit-cancel` | Observe, submit and cancel |

Only delegate submission to apps trusted to direct this session's agent.
Submitted work uses the session's existing tool permissions, which can
include Full access. Grants cannot approve tools, change permissions, read
settings, attach files or enumerate sessions. A grant lasts 1 to 3,600
seconds. Each dedicated listener holds up to 128 grants in memory and
keeps a digest of each token. Restart, workspace authority or membership
change, session deletion, expiry or revocation ends access. Open streams
check authorization before sending more events. Revoking access leaves
previously admitted work intact. Embedded workspaces without their own API
listener reject grant creation.

## Workspaces and security

The user selects a workspace. There is no separate local xMind profile selector.
Model profiles and connection configurations remain available. Each OS user has
private settings, credentials and defaults shared across their own workspaces.
Workspace overrides cannot broaden permissions without authorization.

For a managed Windows server, workspaces without an existing provider
registry share the owner's saved models, active default and encrypted
provider keys. Keep an existing workspace registry or pending legacy
import private to that workspace. Never promote its credentials implicitly.
The owner registry moves with the data folder and has no workspace entry.
Each workspace validates the saved endpoint, protocol, credential purpose
and local model policy before using a revision. An active run keeps its
admitted key and model. Reject stale admissions and pick up a changed
default when idle. Session model choices, tool permissions, MCP credentials
and folder access stay local to the workspace.

The owner revision covers the whole registry. Show only profiles whose
routes are configured for this workspace. An empty list can therefore have
a positive revision. If the active route is absent, show no selection.
Preserve hidden entries during writes and reject conflicting IDs. A known
route whose stored binding no longer matches still fails validation.

Use the persistent [workspace registry](native-multi-folder-workspaces.md).
Resolve the current directory by registered folder identity when no workspace
is specified. If ambiguous, require explicit selection. Never silently attach
to another workspace. Record the workspace ID and folder membership revision
when admitting a run. A client's later selection cannot redirect that run.

One machine service does not grant cross-user access. Authenticate the caller,
bind every session and request to its authorized owner and workspace, and run
tools with the user's granted rights. Never lend service-account privileges to
commands. Browser and desktop actions require the correct interactive user
session. If unavailable, pause the action and explain how to reconnect.
Clients and workers never open the server's SQLite database directly.

### Windows browser access

Browser tabs share a session cookie. Once an embedded Web UI tab has
selected a workspace, it must send its own `X-XMind-Workspace` header on
workspace API requests, including event subscriptions. Require this even
when the catalogue initially has one workspace, since another tab can
create a second one. Compare the header with the server's authenticated
session binding before dispatch. A mismatch returns HTTP 409. Never route
by this header or retry a write against the other tab's workspace.

Initial health and workspace metadata, catalogue controls and browser
session management can operate before a tab has a selection. A supplied
workspace header must still match. When switching, verify the destination's
workspace ID before retiring the current browser session. A switch affects
future requests. Already admitted work retains its workspace and revision.

One tab lists all accessible workspaces. If another tab changes the
browser session, select the intended workspace in the sidebar again.
Clicking an already highlighted name checks the server's current binding.
A matching selection keeps the active controller and drafts. A mismatch
starts a new connection to the requested workspace and reloads its saved
state. Ignore late checks after another selection or disconnect. Never
resend the interrupted action. Verify the restored task before entering
a new decision.

The built-in browser tool requires an active Windows login and a visible
window station. A service in Session 0 cannot launch a managed browser or
attach to a user's existing browser. The Browser panel explains how to
reconnect. Running the tray companion alone does not transfer browser
access to the service.

Run the portable server and browser in the same interactive Windows login
to share a tab. Open the Browser panel, find the tabs and select the tab
to share. If the browser restarts, disconnect the old selection and repeat
discovery. xMind checks the listener's login and process identity before
opening a WebSocket and verifies the connected peer before issuing browser
commands. When it detects an inactive desktop, xMind withdraws the tab
selection and clears staged uploads and captured images. Reconnect to the
desktop and select a tab again. Check Activity for any unconfirmed action
before requesting more work.

## Storage and upgrades

Keep durable data outside the executable directory. Resolve the OS application
data folder for the authorized user at first startup. Use the platform API
or convention so redirected folders and sandbox containers work correctly.

| Platform | Default for a new installation |
| --- | --- |
| Windows | [LocalAppData](https://learn.microsoft.com/en-us/windows/win32/shell/knownfolderid) under `XLangFoundation\xMind` |
| macOS | [Application Support](https://developer.apple.com/library/archive/documentation/FileManagement/Conceptual/FileSystemProgrammingGuide/FileSystemOverview/FileSystemOverview.html) in the user domain under `XLangFoundation/xMind` |
| Linux | [XDG data home](https://specifications.freedesktop.org/basedir/latest/) under `xlang-foundation/xmind`, normally `~/.local/share/xlang-foundation/xmind` |

The server resolves a single effective location for the owner's workspaces,
sessions, goals, settings and encrypted secrets. Keep project files at their
registered paths. Keep executable files out of the data store. Store logs and caches separately.
An upgrade replaces binaries and retains the chosen data location. A service
must use its configured owner and preserve that owner's access boundaries.

Allow an owner to select another local folder. Keep a small location record
in the OS configuration directory so future launches can discover the choice.
An explicit server startup override takes precedence over the saved location
for that launch. Clients discover the running owner and cannot change its
storage by specifying another path. The machine lock stays independent of
any data directory.

Preserve the existing store on upgrade. **Settings → Storage** shows the
active database folder. A change is an explicit owner action. Show the
destination and affected workspaces before applying it. xMind handles the
move and reconnection automatically. Users should never have to copy SQLite
files or restart the app to apply this setting.

On Windows, **Review move** asks the server for the databases at the
current location. List each affected workspace by name and primary folder,
and show shared models separately. The preview creates no destination.
The browser sends the reviewed source, destination and confirmation back
on **Move data**. The server checks the signed-in owner's access on each
request and recomputes the confirmation under the startup lock. If the
inventory or location changed, require a fresh review before copying.
The confirmation identifies a selection and grants no authority.

On Windows, run the server, tray and workers from the same installation
as the launcher. Keep xlang3, runtime DLLs, modules, libraries and browser
assets beside the program in that installation. Verify the package manifest
and pin its files before launch. A running server holds its files open.
Stop it before replacing a build in place, or perform a verified handoff
to a second installation. Never stage an executable in the data directory.

The protected startup folder holds OS access records, the workspace index
and the encrypted location record. A location change moves the per-workspace
databases, including sessions, history, model profiles and encrypted
provider credentials, and the owner's shared model database. Preserve
the runtime identity and browser connection. Record each database when
first bound, including databases created after a move. A missing or empty
recorded database requires recovery. Never initialize it as a new store
or omit it from the next move.

When a stopped primary server is upgraded, a previously mounted workspace
can follow the new runtime on its next connection. Verify the prior
process has exited, the saved mount was ready or had consumed its startup
ticket, and the new server has the same protected primary workspace.
Issue a fresh mount ticket. Verify the installed package against
the live server's manifest before updating
the mount. A different runtime owner, pending mount ticket or unresolved
upgrade requires separate recovery. Keep the existing workspace identity,
policies, encrypted credentials and database.

Serialize a move against workspace startup. Pause database writes between
operations on each persistence thread, stage consistent SQLite copies,
check integrity and acquire the destination leases. Publish one durable
location record only after all copies are ready. Release queued work against
the selected databases. If any preparation fails, release queued work
against the originals. Keep the previous data for recovery. Project folders
must never include either store. Report an unavailable configured folder
clearly. Never silently start an empty store when the selected drive is missing.

Before copying any database, record the private destination in a protected
storage guard. Project creation and folder attachment must exclude the
destination and its descendants even if the server exits before publishing
the move. Retain this protection for interrupted copies across later moves.
Only the committed location record selects the active databases. If the
guard exists and the location record is unavailable, require recovery
instead of falling back to the old data.

## One goal, parallel tasks

A session can retain a goal across turns. Store the user instructions, goal
revision, acceptance criteria, task dependencies, results and evidence.
The model interprets changes in intent and proposes task decomposition.
Never select context or infer changes to goals using keyword matching.

Use the existing [graph runner](native-graph-runner.md) for independent
branches. Each task carries its own ID, goal revision, execution context,
permissions, budget and result. The server bounds concurrency, serializes
conflicting effects and propagates cancellation. Lightweight tasks may use
threads. Isolated agent tasks may run as separate `xmind` processes.

When the goal changes, reevaluate affected pending work. Keep prior results
and mark obsolete work explicitly. A worker from an older revision cannot
declare the current goal complete. The parent checks the combined evidence
against the current criteria and reports unresolved items.

Committing a new goal revision closes the prior graph to new work, even
while its cancellation request is pending. Check the owning revision
inside the transaction that authorizes a task start, approval, dispatch or
model call. Nested graphs use the outermost goal owner. A previously granted
approval cannot start an operation after that revision changes.

Changing a session to **Full access** applies to eligible pending requests
and future work. Skip requests from superseded goals when applying the
change. They remain available for denial or cleanup. A nested graph
reports the same superseded state as the outer goal that admitted it.

Preserve results from operations that started before the change. Their
receipts remain with the old task. Allow denials, cancellation, cleanup
and accounting to finish. Record a reserved call that never started as
undispatched. Do not retry it or carry its result into the new revision.

### Explicit goal operations

The native console and the [local API](xmind-local.openapi.json) share
session goal revisions. The console uses the selected workspace's IPC
connection. Use `xmind --workspace DIR goal SESSION` to read the current
revision or append a positive revision number to inspect history. Revision
zero means the session has no goal. A new goal is opt-in.

Each write reads one JSON object from standard input. In the interactive
console, select a session and put the same object after the slash command.

| One-shot command | Interactive command | Example input |
| --- | --- | --- |
| `goal-set SESSION --stdin` | `/goal set` | `{"expected_revision":0,"objective":"Compare two builds","criteria":["Check both reports","Explain differences"]}` |
| `goal-run SESSION --stdin` | `/goal run` | `{"id":"compare_1","expected_goal_revision":1,"graph_id":"compare","graph_revision":1}` |
| `goal-accept SESSION --stdin` | `/goal accept` | `{"expected_revision":1,"run_id":"compare_1","evidence":["check","join"]}` |

The example assumes an administrator has registered a graph named
`compare` with tasks `check` and `join`. The client supplies the observed
workspace identity, authority and membership revision. A direct HTTP client
must include these fields as specified in the API contract. The server takes
the objective and criteria from the saved revision. Callers cannot replace
them with a separate prompt during graph admission.

Use `/goal`, `/goal 1` and `/tasks` to inspect the current goal, an earlier
revision and the latest graph. A successful graph enters `review` until a
reviewer confirms a completed node for each criterion in order. The server
verifies ownership and task completion. The reviewer judges whether the
results satisfy the criteria. A later revision preserves all previous
reviews, supersedes the old graph and requests cancellation. If cancellation
is unconfirmed, inspect the previous run and allow it to drain before
starting another. Never resubmit a write just because its reply was lost.

In the Web UI, open **Activity**. The top status describes the selected
run. **Session goal** shows the latest objective and revision, even if an
older run is selected. A completed graph can leave the goal at **Needs
review**. Inspect the join outputs, choose the completed task that supports
each criterion and select **Accept goal**. Expand an accepted goal to see
the recorded evidence. An origin-bound browser view can read the summary
and submit this review. Goal creation and revision use the CLI or an
authorized API caller.

### Ordinary chat with a saved goal

At admission the server records the current revision alongside the original
user message. An open goal includes its objective, criteria and the latest
attempt ID and state, if any. A completed attempt still needs review. An
accepted goal supplies only its revision and accepted status. A later edit
does not rewrite an earlier turn.

The native runner and worker present this snapshot once on the latest user
message in the history window, before provider token counting and replay
checks. Attached files remain separate untrusted data. Without a saved goal,
the request keeps its normal format.

The [turn instructions](../prompts/goals/turn_goal.md) ask the model to
interpret the new message, propose task dependencies when useful and identify
missing evidence. A proposal in a reply does not grant permissions, change the
saved revision or accept a result. Those changes require explicit operations.
The [Windows model check](evidence/single-server-model-review-windows-20261231.md)
records an unintended dispatch, the corrected proposal-only run and a
separate evidence review. That review attributed work described in a report
to the graph that read it.

For new completed graphs, the final conversation message identifies the
run and graph revision. Each completed node carries an `origin` derived
from its admitted definition. Tool results name the tool. Agent and human
results identify the source type. A nested graph includes its identity,
revision and the origins of completed children by node ID. A skipped node
has no result origin. Reading a report establishes what it contained.
Verifying the actions it describes requires separate evidence.

The [Windows review check](evidence/single-server-graph-origins-windows-20270101.md)
covers the history entry and the request received at the model boundary.
Child outputs, graph checkpoints and historical messages stay unchanged.

### Queued prompts and goal revisions

Queue a prompt with `xmind --workspace DIR enqueue SESSION --stdin --json`.
Supply a JSON object with a stable `request_id`, the observed `workspace_id`
and `workspace_revision`, and the `prompt`. Read a receipt with
`xmind --workspace DIR inbox SESSION REQUEST_ID --json`. Omit the request
ID to see the queue. Use `cancel-input SESSION REQUEST_ID --json` to cancel a
pending input. Check the returned state. An input that already has a run ID
requires separate run cancellation. The [REST API](xmind-local.openapi.json)
exposes the same inbox and uses `id` and `content` for the request ID and prompt.

The server records the session's explicit goal revision when it accepts a
prompt and checks the revision again in the transaction that creates a run.
Revision zero means there was no explicit goal. A change to the objective or
criteria holds the original prompt with `goal_changed`. Creating the first
goal also changes the revision. The server does not infer whether the prompt
still applies. Review the new goal and cancel the held input before submitting
a revised prompt with a fresh request ID. Reusing the old ID preserves the
original binding. An earlier failure still takes precedence.

The server restores pending inputs by session when it starts. A held input
blocks later inputs in that session only. Schema 38 treats older inputs as
having no recorded goal, so they remain held if a goal exists. This does
not grant a new budget or run an already claimed input a second time.
Back up a store before upgrading. Older runtimes reject the newer schema.

### Recovery between admission and worker dispatch

A claimed inbox item may have a run ID while its worker is still waiting
for a slot. xMind saves a private dispatch record in the transaction that
creates that run. The worker consumes the record before it can enter the
thread runner or process executor.

On startup the server can retain a claimed root when the record proves
dispatch has not started. The root must still be queued with just its
original queue event, an unused budget and no child, operation, budget
segment or model reservation. The scheduler gives it priority over later
messages in that session. It reacquires capacity using the original run
ID and compares the prompt and attached file contents, workspace membership,
goal revision, access revision, execution policy, agent and provider
configuration against the admission. The worker checks the goal and access
revision again when it gets a slot. A changed binding fails the run and
holds dependent prompts. Cancel a pending recovery using its existing run ID.

Recovery preserves the original user message, run, budget and event
history. A root with no proof of an unused dispatch follows interrupted
execution recovery. This includes a crash immediately after the dispatch
record was consumed, even if the worker had no time to report progress.

## Crash recovery

**The OS restarts the process. xMind restores the work.**

| Environment | Lifecycle owner |
| --- | --- |
| Windows installation | Windows Service Control Manager with recovery actions |
| Linux installation | System-wide systemd unit with restart on failure |
| macOS installation | System-wide launchd daemon with failure-based restart |
| Portable or development | Direct `xmind serve` or on-demand startup through shared discovery |

Installed clients use the service manager for startup and recovery. Respect
intentional stops and disabled services. Use bounded restart rates and report
repeated failures. Never race a managed service with a portable replacement.
Portable mode has no unattended restart guarantee while no client is present.
No dedicated watchdog executable is required.

### Windows service registration

The Windows entry point is `xmind.exe service`. The service name is
`XMindServer`. Registration is an explicit installation step. Running
`xmind.exe` from Explorer never installs a service or changes recovery policy.

* Initialize the default landing workspace by starting the verified package
  once as the data owner, then stop its portable server. Register the
  **quoted absolute path** to that installation's `xmind.exe` followed by
  ` service`, using the Windows own-process service type. The deployment
  selects automatic startup. Service startup uses the same default landing
  workspace as desktop startup and verifies its protected package binding.
  It accepts no token, folder or profile path on its command line.
* Use the same non-administrative Windows account that owns the data and
  can decrypt the protected record. Do not run an owner-writable image as
  LocalSystem or grant it extra privileges. Use an SDK with owner-only global IPC objects.
  The tested [SDK revision](https://github.com/CantorAI/xlang3/commit/f9c86f710cabf0279a617590ea12644af128a5c1)
  includes both Windows owner access control and scoped LRPC deadlines.
  A different user or a second interactive session has not been qualified.
* With permission to configure the registered service, the installer can run
  `xmind.exe service set-recovery` from that exact image. This explicitly
  sets restart delays of 5, 30 and 120 seconds, then stops retrying. The
  failure count resets after an hour without failures. Verify both Windows
  settings if configuration returns an error. See Microsoft's
  [failure actions](https://learn.microsoft.com/en-us/windows/win32/api/winsvc/ns-winsvc-service_failure_actionsw)
  and [non-crash failure flag](https://learn.microsoft.com/en-us/windows/win32/api/winsvc/ns-winsvc-service_failure_actions_flag).
* Start, stop and disable the service through Windows Services. Start
  `xmind tray` separately in the owner's interactive session when desired.
  While registered, a stopped or inaccessible service prevents ordinary
  clients from starting a competing portable owner. Clients check the
  running service PID before and after reading the ready xlang3 listener.
  Both checks must match the listener PID. Workspace clients retain that
  generation and verify it again under the store locks. In-place portable
  upgrades are disabled for a registered service. Changing the registered
  runtime requires an installer-controlled change while stopped.

Before acquiring machine ownership, the service checks its own primary
token. It rejects LocalSystem, LocalService, NetworkService and tokens
with usable membership in the local Administrators group. It removes
all token privileges except directory traversal (`SeChangeNotifyPrivilege`)
and verifies the result before starting the server. A failed check stops
startup and attempts to record event 2 in the Windows Application log.
See [Windows privilege removal](https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-adjusttokenprivileges).

This check applies only to the service process. It leaves the account,
portable launches, CLI and tray unchanged. Token privilege removal does
not remove group memberships or file permissions. The installer must
avoid granting extra access to the service identity or its groups.

On Windows, `xmind server-status`, `xmind web` and the tray companion
share the same service check. If an IPC read fails, recheck the service
before deciding whether an observer can wait for recovery. Preserve the
error if the same process is still running. A stop or replacement
invalidates the entire observation, including its Web UI address.

The companion polls for availability without blocking the desktop menu.
Choosing **Open Web UI** requires a fresh check that starts after the
click. Never use an address cached by a previous poll or replay a failed
click on a later reconnect.

If Windows reports the service stopped, the companion distinguishes a
clean stop from a reported failure. A failed service may still have a
restart pending. Keep polling without claiming a restart is scheduled.
Disable **Open Web UI** until discovery verifies a ready owner with a
published Web UI port.

For a registered service without a usable endpoint, `xmind server-status`
keeps the offline state and exit code 1. The additional `service_state`
field reports `starting`, `stopping`, `stopped`, `failed`, `changing` or
`unavailable`. A failed stop includes `win32_exit_code` from Windows.
Portable offline replies stay unchanged. An ownership mismatch remains an
error. A reported failure does not authorize starting a portable server.

During startup the service reports progress after acquiring machine
ownership, preparing the workspace, opening persistence and binding the
API. A pending checkpoint advances only when work finishes. The service
accepts stop and shutdown controls after readiness. The control handler
acknowledges the request and wakes a separate thread. That thread withdraws
discovery readiness and requests shutdown of the server and inbox.

An accepted stop suppresses automatic recovery even if cleanup fails.
In that case xMind returns a failing process code and attempts to record
the cleanup error in the Windows Application log. Review interrupted work
before resuming. Unexpected exits, including a server returning success
without an accepted stop, still request failure recovery.

The Windows service path still needs an installed-system acceptance run.
Policy tests alone cannot establish Session 0 access, boot startup, crash
recovery, or interactive reconnection.

The server journals intent before effects and records outcomes durably before
reporting success. On restart, invalidate stale worker authority and reconcile
each interrupted operation before admitting conflicting work.

| Durable state or operation | Recovery rule |
| --- | --- |
| Completed, cancelled or denied | Retain history. Never replay. |
| Queued task | Resume when dependencies, goal revision, permissions and remaining budget permit. |
| Read or model request | Retry only within policy and budget. Preserve prior usage and possible billing uncertainty. |
| Write, build or deployment | Verify the target, original process identity and recorded outcome. Reattach only when ownership is proven. |
| Missing outcome or ambiguous effect | Block dependent effects and request review. Never assume failure or repeat the action automatically. |
| Pending approval | Restore the exact proposal and revalidate its preconditions before execution. |

Clients reconnect automatically, authenticate again and resume from their last
confirmed event cursor. If the cursor has expired, fetch a fresh snapshot.
Reconcile unacknowledged submissions by stable request ID. Losing a reply must
never create another run. A reconnect must not reset execution budgets.

The managed Windows CLI can repeat an interrupted observation at its
current cursor. It first verifies that the captured process has exited.
It reconnects only to the existing protected store, checks the original
credential and workspace identity, and verifies the new workspace authority.
It retries the read once. This path never retries a submission, cancellation
or tool decision.

An active JSONL watch can also receive `cursor_unavailable` after a
previously successful read. It reports the gap and requests the current
run state and retained events from zero. It keeps the previous output
sequence and the run, session and request IDs. A stale or conflicting
snapshot cannot rewind output. When watching for input, check for an
outstanding approval even if its event has fallen outside the retained
history. An unconfirmed initial cursor still requires explicit review.
See [JSONL terminal results](native-interactive-cli.md#terminal-results).

### Recovering a lost one-shot submission reply

Both `xmind -p` and [`xmind exec`](native-interactive-cli.md#submit-a-turn-from-an-application)
send a request ID with their single submission. If the connection drops
before an admission reply arrives, the CLI asks the owner for the receipt
using the read-only `/v1/application-runs/receipts/{request_id}` operation.
The managed CLI uses xlang3 IPC. The operation requires the local owner.
Browser views and scoped application grants cannot inspect these bindings.

The server checks for a committed root in the recorded session. A reserved
ID without a run cannot establish admission. The CLI checks the request ID,
derived run ID, workspace ID, membership revision, session selection and
digest of the original input. A match attaches the observer at sequence
zero. No lookup creates a session, resends the prompt or changes a budget.
An unconfirmed submission still exits with code 7 and reports the request
ID. Use `exec` with an application-supplied stable ID when recovery must
also survive the client process exiting before it can report that ID.

### Checking a proposal after restart

Open Activity or use `xmind --workspace DIR operations RUN_ID`. For a
recoverable paused run, the server keeps the proposal ID, original arguments,
resource bindings and deadline. Review it again from the connected client.
Approval alone cannot execute a paused action. The owner must resume, the
proposal must still match and its permission and resource checks must pass.
An expired proposal or unused expired grant is no longer actionable.

If a running worker was interrupted before claiming the operation, its
waiting approval or unused grant cannot transfer to a new run. The operation
keeps the proposal and decision history. The receipt records
`server_restart_before_dispatch`, `dispatched: false`, the previous state
and the recovery time. Activity distinguishes a missing decision from an
approved action that never started. A new attempt needs a fresh permission
check. This receipt covers only that operation. Check other operations in
the same turn separately. An action already claimed may have taken effect
and requires reconciliation.

### Reviewing a command interrupted by a restart

For a nonpersistent process lost during a server restart, inspect Activity
or use `xmind --workspace DIR operations RUN_ID`. For a graph, first use
`children ROOT_ID` to find the child run that owns the command. Inspect the
original executable, arguments, working directory and recorded effects.
Independently verify that the process and all descendants have stopped.
Check the workspace and any other targets the command could have changed.
If the outcome is still unsafe to release, leave the operation blocked.

When the local owner accepts the missing output and possible side effects,
use the restart review in Activity or record the same review from the CLI.

```text
xmind --workspace DIR review-lost-process OPERATION_ID RUN_ID --confirm-stopped-and-accept-lost-output --acknowledge-possible-side-effects "Describe the checks and remaining changes"
```

In interactive chat use `/review-lost-process` with the same fields and
an unquoted note. The note must be one line of 16 to 1,024 UTF-8 bytes.
The server requires the exact failed run and uncertain operation, a restart
record and an incomplete output capture. The command remains failed. A
review releases that operation's block without executing it again or
inventing an exit status. A lost review reply can be checked with
`operation OPERATION_ID`. The authorized local request is described in
[OpenAPI](xmind-local.openapi.json). A review in another client appears in
Activity on the next successful refresh of that operation.

## Delivery and acceptance

The Windows [local controller](local-profiles.md) uses a protected record per
workspace under one server. Native workspace commands bind the authenticated
`xmind.Workspaces` SDK service. Its version 1 methods are `List`, `Info`,
`Resolve` and `AddFolder`. A protected locator lets other processes under the
same OS owner find a live custom data folder. Validate the process birth,
image and profile binding before using it. [ConsoleTransport](../Native/src/console_transport.cpp)
uses the SDK for managed commands. Explicit HTTP connections remain available.
Preserve existing installations and histories. Automatic consolidation of old
databases is outside this change. Detect existing owners and report conflicts
before switching ownership.

Windows builds publish one application in `out/build/<target>-<configuration>/bin`,
for example `out/build/x64-Release/bin/xmind.exe`. Use the target compiler's
architecture when cross-compiling. Keep the build cache and test fixtures
outside this directory. Use this executable for server, CLI, worker, admin,
schema validation, tray and service modes in tests and deployment. Store
the workspace index and a separate SQLite database per workspace under
the data root. Sessions share the workspace database.

On a new Windows installation, the default registry is
`%LOCALAPPDATA%\XLangFoundation\xMind\p\workspaces.sqlite`. Each workspace
has a `state.sqlite` file under its own directory in `p`. Creating a session
adds records to that workspace database. CLI and Web UI clients use the
running server to read them. A custom data location can change these paths.

In the Windows x64 release, keep `xmind.exe`, `xlang3.exe`,
`xlang3_runtime.dll`, `msvcp140.dll`, `msvcp140_atomic_wait.dll`,
`vcruntime140.dll` and `vcruntime140_1.dll` together. Keep xlang3 packages
in `modules/` so the module loader can resolve them. Distribute the complete
release directory, including its manifest, assets and libraries. Windows
supplies its own system DLLs and API sets.

Building the xMind target stages DLLs from the selected SDK and Visual C++
redistributable directory on every build. New packages include the full set.
Older manifests that used the machine's CRT remain readable. Reject a partial
CRT set or an unlisted DLL.

Verify the complete manifest and compare the package with the build inputs.
The [PowerShell 7 check](../Tools/verify-windows-sdk.ps1) compares the SDK
and redistributable hashes and checks x64 imports, including delay loads,
without loading the binaries. From the repository root run

```powershell
./Tools/verify-windows-sdk.ps1 -BuildDirectory out/build/x64-Release -PackageDirectory out/build/x64-Release/bin
```

Keep the build cache and pinned xlang3 SDK inputs in the same target and
configuration tree. Match the SDK headers, import library and runtime to the
revision recorded in the package provenance. Only `bin` contains the runnable
Windows distribution. Neither the repository's old staging folders nor a
second copy in AppData is required.

Validate these gates on Windows, Linux and macOS before claiming support.

| Gate | Observable result |
| --- | --- |
| Packaging and ABI | All product roles run from one executable. A packaged native client reaches the matching SDK service and rejects an incompatible version without submitting a run. |
| Startup race | Launch concurrent clients and two direct `serve` calls from different workspaces. Exactly one owner, generation and primary endpoint become ready. |
| Faulted startup | Exercise a slow owner, an occupied endpoint, an unresponsive owner and a crash during initialization. No split ownership or hidden fallback occurs. |
| Shared activity | Start a CLI task, observe it live in the Web UI, detach the CLI and resume from another client. REST and IPC return matching run IDs and outcomes. |
| Isolation | Switch workspaces during execution and connect as a second OS user. Verify correct folder bindings, credential isolation and denied unauthorized operations. |
| Parallel goal | Run two independent branches and a dependent join. Revise the goal, cancel a branch and verify that stale results cannot satisfy the revision. |
| Recovery | Crash a worker and then the server during separate controlled tests, including after an effect but before acknowledgement. Verify one recovered owner, no duplicate effects and visible review for uncertainty. |
| Service lifecycle | Verify boot startup, failure restart, restart throttling, intentional stop and automatic client reconnection. Test portable startup separately. |

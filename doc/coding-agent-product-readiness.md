# xMind coding agent release specification

Version 1 · 2026-12-15 · Active goal · Release qualification open

The [Windows build trial and coding agent gap review](coding-agent-gap-review-20261224.md) identifies missing capabilities, remaining qualification work and proposed regression cases.

A developer opens a repository, describes a change in ordinary language, reviews the effects, and gets working code with evidence. They can interrupt the agent, inspect what happened, resume safely and request a follow-up without repeating context. A release must demonstrate this on macOS, Linux and Windows.

This specification governs the next OSS release. It builds on the [working v1 milestone](WORKING_V1_GOAL.md), [CantorServe target](cantorserve-coding-target.md) and [multi-project benchmark](cantorserve-multiproject-benchmark.md). Earlier receipts apply only to their recorded builds and environments.

## Product boundary

The local C++ backend owns sessions, model calls, context, tool policy, execution and recovery. Use embedded xlang3 for SQLite and Python execution, and xlang3 IPC for local workers. The browser, CLI and VS Code share these contracts. Keep the [OSS architecture](architecture.md) and [permission model](PERMISSIONS.md). The private team server and Electron IDE remain outside this release.

CantorServe at https://serve.cantorai.com/ is the project default on every OS. Show provider and model names, discover authorized capabilities, and preserve existing choices. Never silently switch providers, models, workspaces or access modes. Keep credentials encrypted in the backend and out of prompts, browser storage, logs, screenshots and exports. A normal restart must reconnect without repeated credential prompts.

Use examples to reproduce defects. Fix the underlying capability, policy, execution or reporting behavior across tasks. Keep benchmark identifiers, host names, expected answers and task-specific command sequences out of production logic and model instructions. Demonstrate the fix with a changed input and a case where the action must remain unavailable.

## Required workflows and acceptance gates

The [Mac and Linux evidence index](evidence/20261220-platform-gates.md) lists focused results and the missing release checks for each gate.

Each ID below is release blocking. Record a pass, failure or untested result for every supported platform. Targets below are proposed qualification criteria, not measurements of the current build.

| ID | Developer outcome | Required evidence |
| --- | --- | --- |
| R1 | Open, clone or resume a repository. Switch sessions or folders without mixing work. | Verify repository URL, branch, revision, working directory, dirty files and applicable instructions before edits. Reopen two sessions and prove isolation, including queued prompts. |
| R2 | Send, queue, cancel, retry and reconnect reliably. | Each submission gets one durable ID. A double click or reconnect cannot duplicate it. A rejected submission retains its draft. Show queued, running, awaiting approval, cancelling and terminal states. A cancelled turn cannot trigger a queued mutation in a different workspace. See [CLI denial during Edge recovery](evidence/20261220-cross-client-denial.md), [recovery after a dropped approval](evidence/20261220-approval-recovery.md), [live receipt recovery and cross-client Stop](evidence/20261215-live-receipt-recovery.md), [queue cancellation after a provider failure](evidence/20261219-held-cancellation.md) and [queued file review after receipt loss](evidence/20261220-queued-file-review.md). |
| R3 | Understand and change existing code. | Locate symbols and references, search ignored and large trees within policy, page relevant files, inspect Git diffs and plan multi-file changes. Validate expected file versions before writing. See [concurrent edit checks](evidence/20261215-edit-conflict.md). Test concurrent user edits, path traversal, symlinks, Unicode, spaces and line endings. |
| R4 | Build, debug, run and test. | Capture working directory, literal arguments, stdout, stderr, exit code and test counts. Diagnose a failing test, repair the cause and rerun it with the wider suite. Verify a real server URL and stop only the owned process tree. A successful tool dispatch with a failing process is a failed command. See the [macOS and Linux repair and rerun check](evidence/20261220-repair-handoff.md). |
| R5 | Review and undo safely. | Show an exact diff and command scope under Default access. Exercise approve, deny, cancel, scoped grants and revocation. Explicit Full Access stays visible. Undo only agent changes, preserving unrelated edits. Require explicit authorization for destructive actions, pushes and external communications. See [undo, redo and conflict checks](evidence/20261220-repair-handoff.md#undo-and-redo-on-macos-and-linux), [file deletion and recreation](evidence/20261220-file-lifecycle.md) and [changes during approval](evidence/20261220-review-conflicts.md). |
| R6 | Continue long tasks. | Maintain a visible plan, update it from observations, preserve instructions, file provenance and pending work through context compaction. Bound repeated reads and identical failed commands. Resume from the last confirmed outcome after interruption. Recover worker failures without orphan processes. See [restart after an approved write](evidence/20261220-crash-after-write.md). |
| R7 | Observe performance and troubleshoot failures. | Expand a turn into requests showing model, status, elapsed time, first token latency, input, output and cached input. Session metrics show turns, requests, failures, retries, duration and token totals. Reconcile with provider receipts after reload. Cache is a subset of input. Distinguish zero, unknown and partial totals. See [Edge and application CLI evidence](evidence/20261215-cache-accounting.md) and [failure notices and manual retry](evidence/20261220-failure-notice.md). |
| R8 | Extend the agent via MCP. | Pass the MCP lifecycle and fault tests below. Exercise an independent peer as well as xMind's browser and desktop tools. |
| R9 | Research, operate and verify real web pages. | Pass managed and attached browser scenarios below. A fetched HTML document or an HTTP 200 alone cannot establish interactive success. |
| R10 | Operate native applications when needed. | Pass the desktop scenario below with native controls and independent verification on each OS. |
| R11 | Install, update and recover. | Test clean installation, upgrade with existing sessions, offline startup, reconnect, rollback and uninstall. Preserve user files and encrypted state. Verify CLI, browser and VS Code against the same backend version and policy. See [installed Mac extension and CLI recovery](evidence/20261215-installed-editor-selection.md) and [Mac launcher and credential rollback](evidence/20261215-macos-upgrade.md). |

## Activity tab · see what is changing

The developer must be able to answer three questions at a glance. What is running? What is it touching? Can I intervene before it changes something? The Activity tab owns the animations. Keep chat, the tab label and finished history free of animated activity indicators.

Place **Current** above the existing rows. Show one compact live row per concurrent operation, keyed by run and operation ID. Keep ordering stable. Show the number running, allow scrolling for overflow and preserve the user's position in history. Do not replace several operations with one rotating status. For example, a compiler can run while a browser reads a page.

| Example visible row | Motion while active | Expand for |
| --- | --- | --- |
| Reading `src/auth/login.cpp` · lines 80–142 | Highlight travels down lines of a page | Relative path, range and source revision |
| Preparing edit · `src/auth/login.cpp` | Pencil traces a dashed outline | Proposed diff and permission scope |
| Writing `src/auth/login.cpp` | Lines settle onto the page | Authorized destination, diff and confirmed outcome |
| Downloading `assets/poster.webp` from `example.org` | Arrow enters a tray as data arrives | Origin, destination and measured bytes if available |
| Opening `docs.example.org/api` in Edge | Browser frame with moving loading line | Tab, safe URL, navigation and observed title |
| Clicking “Run tests” in Edge | Pointer approaches the named control once | Target origin, accessible label and observed result |
| Typing in Editor · `settings.json` | Caret advances | Application, window and field name, with typed values omitted |
| Running `ctest` · `build/debug` | Terminal cursor moves with output | Sanitized command, elapsed time, exit code and log |
| Calling MCP · `docs / search` | Two endpoints exchange a pulse | Server identity, tool, scope and result |
| Thinking · request 2 · 12s | Slow pulse only while activity is observed | Current task and last confirmed step |

Use the action verb and target as text. Keep the filename visible, shorten the middle of long paths, expose the full safe path on focus and include the workspace when names collide. For renames show both paths. Distinguish downloads from uploads and reads from writes. Render labels as text, remove control characters and redact credentials, URL queries, private field values and command secrets. Do not guess a filename, byte count, percentage, plan or model thought from partial tokens. Use a generic label when verified metadata is absent.

**Event contract.** Correlate the backend run, child, request, tool call and operation IDs. Derive the action and safe target from validated metadata. A model proposal may show “Preparing edit”. Only a confirmed execution event may show “Writing”. Require a successful effect receipt before showing “Saved”. Do not treat a tool transport success as a passing build. Ignore duplicate sequence numbers and stale events. Group dependent events for one operation into a single row. Restore active operations from the backend after reload without replaying effects.

**Intervention.** Show a fixed warning for a new origin, unexpected workspace, permission change, overwrite, deletion or uncertain result. Include the target and reason. Offer Inspect, approval or denial where required, and Stop with an explicit operation or run scope. A warning cannot grant permission. Show cancelling until confirmed. Explain any completed effects. Never imply that stopping reverses a write.

**Motion and history.** Animate only operations with recent activity. During approval, pause, disconnect or stalled progress, stop motion and show the reason, elapsed time and last update. On settlement remove the live instance and retain exactly one static history row with target, outcome, duration and expandable evidence. Keep failed and cancelled rows inspectable. Preserve existing access to older activity after the live view limit. Respect reduced motion, keyboard navigation, screen readers and high contrast. Announce phase changes once, never each timer tick.

**Acceptance.** In Edge, show simultaneous file and command work, a delayed approval, an unexpected destination, a denied operation, a network stall, cancellation and reconnect. Verify the correct target before authorizing a write. Check the actual file diff and command exit against history. Replay duplicate and reordered events in renderer tests. Confirm no motion leaks into history or chat, no duplicate rows, no secret values, no forced focus change and no animation under reduced motion.

## Slash commands · discover actions as you type

Typing `/` at the start of the composer opens a searchable list immediately, without a model call. Filter on every keystroke. Group built-ins, workspace commands, skills and MCP prompts by source. Show name, purpose, arguments, availability and effect scope. Only offer capabilities reported by the active backend. Refresh on workspace, permissions or peer changes. Never let project text shadow a trusted built-in.

- Typing `/ser` narrows to `/server`. Selecting it reveals start, status, restart, stop and, when enabled, browser check and input. Show the expected arguments and a safe example. `/server status 5173` is the read-only smoke test.
- Arrow keys move, Tab or Enter fills the highlighted suggestion, Escape closes, and pointer selection works. Selection never executes. Require a separate submission. Preserve drafts on rejection, including during active runs. Support literal leading slashes, pasted paths, quoted arguments and IME composition.
- Target command groups include help, session and context, model selection, permissions, plan, review, diff, test, server, browser, MCP, skills, usage and cancel. Define which are local, invoke a model or request effects. Disable unsupported actions with a reason. Validate all arguments and permissions again in the backend.
- Test keyboard-only and pointer selection, an empty catalogue, an unknown command, duplicates, stale discovery, access changes and a busy session. Verify zero unintended model calls or tool effects. The CLI should expose equivalent help and completion.

## CLI for developers and embedding applications · R2, R5, R7, R11

Ship one `xmind` executable on PATH for macOS, Linux and Windows. Support both interactive developers and applications launching a subprocess with pipes. Both paths use the same authenticated backend, workspace identity, session journal, model, tools, approvals and usage records as the UI. Never start a parallel agent loop or open SQLite from the client.

**Current integration.** The [native console](native-interactive-cli.md) already distinguishes a terminal from piped output and emits JSON events, session IDs, operation reviews and turn results. Check the installed binary's capabilities before relying on any proposed flag below.

**Calling xMind from a host app.** Start with the [Node subprocess example](../Tools/application-client-v1.mjs). Its `followTurn` function launches xMind without a shell, writes input to stdin and consumes JSON lines from stdout. Supply a validator for the [versioned event schema](watch-v1.schema.json). The [host storage example](../Tools/application-store-v1.mjs) saves the request identity before dispatch and uses the last committed event as the resume cursor in the app's own database. After a disconnect, recover the existing run before considering another submission.

The [VS Code launcher](../extensions/vscode/workspace-backend.js) can start the native backend. Its [session client](../extensions/vscode/client.js) talks to that backend over HTTP. Verify the subprocess path independently with the [application CLI contract](../Native/tests/application_cli_contract.mjs).

### Interactive use

- Running `xmind` inside a project opens a conversation there. Show the resolved workspace, Git branch, provider, model, permission mode and any ongoing run. Support explicit workspace selection, session listing and resume.
- Provide multiline input, history, slash completion, file references, plans, readable diffs, approval prompts, live operation targets, elapsed time, usage and a final verification summary. Support keyboard-only operation, plain output, narrow terminals, Unicode and redirected output.
- Distinguish cancelling a turn from detaching. Confirm which background jobs remain alive. Restore sessions across CLI, Edge and VS Code without resubmitting prompts or granting permissions.

### Calling from another application

Use the [versioned Node example](native-interactive-cli.md#node-application-example)
as a reference for command discovery, transactional checkpoints and read-only
reconnects. The host owns durable storage and explicit approval decisions.

Treat the CLI as a supported application interface. A host app must be able to submit, monitor and resume work without importing editor code or reading xMind's database. Keep the existing clients working independently.

**Command discovery for parent apps.** Require a versioned, machine-readable catalogue scoped to the current workspace, session and permissions. Include the command ID, argument schema, availability and whether selection opens a local view, prepares a draft or submits work. A host with its own composer must be able to populate the slash menu without parsing terminal help. Refresh on workspace or permission changes and revalidate at submission.

Test a parent app that has no settings panel. Selecting `/mcp` should offer a supported settings destination or explain that the view is unavailable. A stale `/skills <id>` must preserve the draft. Neither action may fall through to model submission, attach a guide or contact an MCP peer. Verify these cases with the backend journal and a test peer that counts requests. Track this CLI requirement separately from the [Edge shortcut checks](evidence/20261215-slash-discovery.md#MCP-settings-and-skill-review).

**Two application windows.** Open two sessions in one workspace through separate CLI subprocesses. Give each a distinct request ID and propose different edits. Check that the host routes events, usage and approval prompts to the originating window by session and run ID. Pair the first run ID with the second operation's review and require rejection with both files unchanged. Close the first watcher, deny the second edit and reconnect the first window from its own cursor. Approve the first edit once. Verify one change on disk, no repeated model submission and independent turn histories. Repeat with cancellation in the second window while the first awaits approval.

**Restart during generation.** Have a parent app checkpoint a partial response while Edge follows the same session. Restart the test backend and reconnect the app with the original run ID and cursor. With diagnostics enabled, the app must receive the interruption for the original attempt before the terminal failure. Preserve partial output, leave missing usage unknown and never execute incomplete actions. Expand the unfinished reply as plain text in the failure inspector. A fresh turn must answer the current question without silently resuming the interrupted request. Compare the [parent app restart](evidence/20261215-parent-stream-recovery.md) with the earlier observer test. See the [live CantorServe check](evidence/20261215-live-model-interruption.md).

**One app submission, two model requests.** Have a parent app submit one turn with `exec`. Return an empty completed stream followed by a successful JSON reply. Keep one session, one run and one user message. Show the retry in live progress. Disconnect after the first attempt and resume with `watch`. Require two distinct attempt receipts, one terminal result and at most one approved effect. With 12 input, 4 output and 6 cached tokens on each request, both the host and Edge must show 24 input, 8 output and 12 cached for the turn. Cached tokens are included in input. Replaying events must leave totals unchanged. Repeat with a truncated fallback and require a visible failure without execution or a third request. The [native recovery checks](evidence/20261215-cantorserve-empty-recovery.md) cover the provider boundary. Verify the CLI and Edge separately.

**Request history after a parent app restart.** Disconnect at a retry, reopen the host database, resume with `watch` and reopen offline. Require the original request durations, retry reason, token counts and terminal result across all three views. Separate model time from total turn time. For older backends show missing timing as unknown. Verify that replay never submits a prompt or repeats an action. See the [Mac CLI timing check](evidence/20261215-command-replay-cli.md#parent-app-request-timing).

**Skipped command in a parent app.** After a successful command, repeat the same standalone proposal in the same turn. Show the skipped proposal against the original operation, with no new approval, execution or command output. Disconnect after that event. Resume from the saved cursor, count one execution and preserve the terminal result. Check older backends and the default stream separately. See [CLI replay checks](evidence/20261215-command-replay-cli.md).

**Cross-client acceptance.** With Edge already open, submit a follow-up through a parent application's CLI subprocess in the selected session. Show the new prompt without a reload. If the user is inspecting an earlier operation, preserve that selection and offer a direct jump to the active turn. When the CLI exits for approval, the user must be able to review the exact executable, arguments and working directory in Edge. Resume from the saved cursor in a fresh parent process. Verify one execution per approved operation, matching request totals and the same terminal result. Repeat with the clients exchanging roles. See the [macOS Edge and Node run](evidence/20261215-edge-node-cli.md).

| Caller | How it connects | How it sends a prompt |
| --- | --- | --- |
| [VS Code](../extensions/vscode/workspace-backend.js) | Managed Windows x64 launches `xmind view`. On macOS and Linux the extension attaches to a configured local backend. | The [extension client](../extensions/vscode/client.js) calls the backend directly. |
| [Browser](../views/browser/browser.js) | Opens the local web UI and establishes a browser session. | HTTP requests submit work and event streams report progress. |
| [Parent app](native-interactive-cli.md#node-application-example) | Launches the CLI as a subprocess and checks capabilities against the selected backend. | Uses `exec` over stdin and reads JSONL when advertised. Uses `watch` to reconnect when supported. |

**Verify which interface an application actually uses.** For each shipping integration, trace one Send from the application's own UI through admission and completion. Record the app version, client entry point, transport, backend version and matching run ID. For a CLI integration, capture the executable path, subcommand, protocol version and exit status with prompts and credentials omitted. Verify that the parent consumes the streamed events and displays the final result. Starting `xmind view` proves backend startup only. Keep results from the reference Node client separate from evidence for a shipping app.

**Host recovery test.** Persist the workspace, session and request ID before writing to stdin. Disconnect once before the admission receipt and once after it. On restart, reconcile the first case by the original request ID and the second by run ID and cursor. If the host cannot establish whether the request was accepted, show an unconfirmed state and offer a status check. Never silently switch to HTTP, start a second run or grant broader access. Verify exactly one admission and one intended edit across both clients for each case. Record CLI and backend versions, negotiated commands and redacted receipts separately from UI results.

Test both integration paths against the same workspace. Start a turn from a parent application through the CLI, observe it in the editor and Edge, then continue the session from the editor. Use the CLI to read the result after restarting the parent. Require the same session ID, run IDs, effective permissions, final state and per-request usage in each client. Reconnecting must never resubmit the prompt or repeat a tool action.

The [Linux CLI and Edge handoff](evidence/20261220-linux-cli-edge.md) covers a reference parent submitting through protocol 1, Edge approving and continuing, and a new CLI process verifying the results. It uses a controlled model peer. The shipping editor and live provider require separate evidence.

The [application CLI test](../Native/tests/application_cli_contract.mjs) checks discovery, sessions, status and cancellation. Supply the API port and pass the local token through the child environment. Read `capabilities --json` first. When `jsonl_commands` includes `exec`, [submit a turn](native-interactive-cli.md#submit-a-turn-from-an-application) using a unique request ID. When it includes `watch`, [follow a run](native-interactive-cli.md#follow-a-run-from-an-application) after the last acknowledged sequence. Require explicit capability support before using a command. When `json_commands` includes both `review` and `decide`, [review a pending action](native-interactive-cli.md#review-and-decide-a-pending-operation) and bind the user’s explicit decision to the displayed proposal. Otherwise route decisions to the authorized UI.

A caller that queues a turn must retain the original submission ID and workspace identity across reconnects. Show held prompts with a reason and a cancellation action. A new workspace must never inherit a queued edit. If the first prompt is held, preserve the order of subsequent prompts until the user resolves it. Keep a cancelled prompt out of model history.

**Queue support for host applications.** [Interactive chat](../Native/apps/cli_main.cpp) already saves follow-up input through the inbox. A parent app should not have to emulate a terminal. Advertise enqueue, list and cancel separately from immediate execution. A CLI-only caller must be able to distinguish a queued submission ID from a run ID, observe the transition between them and recover after losing the receipt. If queue support is absent, keep the draft and report that limitation. Test a delayed retry after cancellation and a retry after switching workspaces. Neither can start a run. The [CLI queue protocol](native-interactive-cli.md#queue-a-follow-up-from-an-application) passed [Mac restart and recovery checks](evidence/20261215-application-inbox.md). Repeat with live dispatch, Edge and the editor on each supported platform.

### Subprocess contract

The examples below define the proposed v1 surface. A calling app passes a literal argument vector, writes UTF-8 to stdin and reads stdout and stderr concurrently. It must never need a shell, PTY, GUI, database path or provider key in argv.

| Invocation | Contract |
| --- | --- |
| `xmind capabilities --json` | Return product and protocol versions, available commands, tools, workspace, permission capabilities and supported event types without inference. |
| `xmind exec --workspace DIR --stdin --jsonl --protocol 1` | Accept one bounded JSON envelope with request ID, prompt, optional session ID and workspace revision. Validate before admission. Stream one JSON object per line with no styling or banner. |
| `xmind sessions --json` and `xmind status RUN --json` | Inspect authorized sessions, pending decisions and durable run status without starting work. |
| `xmind watch RUN --after SEQ --jsonl` | Replay events strictly after the last acknowledged cursor and follow live events. Report expired cursors explicitly. Never restart inference on reconnect. |
| [`xmind --workspace DIR outcomes RUN --json`](native-interactive-cli.md#inspect-a-finished-turn-from-an-application) | Let a host recover saved command results and file changes after a disconnect. Preserve failed attempts and distinguish unknown effects from success. |
| `xmind review RUN OP --json` | Return the pending proposal, its exact target, workspace revision, expiry and review ID to the authorized application. |
| `xmind decide RUN OP --stdin --json` | Accept an explicit decision bound to the operation, target, revision and authorized caller. Reject stale, mismatched and repeated approvals. |
| `xmind cancel RUN --json` | Idempotently request cancellation and report confirmed versus pending outcomes. Closing stdout detaches the observer. |

Every streamed record carries a schema version, request ID, event kind, sequence, timestamp and typed payload. Include session and run IDs after admission, plus child, request-attempt and operation IDs as applicable. Preserve ordering within the run. Reusing a request ID with the same payload returns the existing run. A different payload under that ID is a conflict. Scope IDs to the authenticated workspace and caller.

Stream admission, progress, safe text deltas, proposed actions, approvals, command outcomes, usage and one terminal result. Distinguish observation errors from backend failures. A terminal result includes final text, changed paths, verification outcomes, token counts, duration, retryability and unresolved effects. Keep raw requests, hidden reasoning, credentials and sensitive tool data out of the public stream. Send diagnostics to stderr. Flush promptly, bound queues, support slow readers and document schema evolution. Reject unsupported major versions before any effect.

For v1 reserve exit codes 0 for verified command success, 1 for failed work, 2 for invalid input, 3 for authentication or policy denial, 4 for input or approval required, 5 for unavailable transport, 6 for timeout, 7 for unresolved effects, 8 for confirmed capacity rejection before admission and 130 for interruption. A detached or approval-pending observation must report the run ID and how to reconnect. Never block on a hidden interactive prompt or auto-approve when stdin closes. A process exit alone cannot establish the outcome of a detached run.

**Acceptance.** Run an independent parent application on each OS using only public commands and pipes. Test capability discovery, a Unicode prompt and spaced path, an edit requiring approval, denied and allowed decisions, dropped output, duplicate submission, a resumed turn, a failing test, cancellation, slow readers and a backend restart. Validate every line against the published schema and reconcile final files, effects, status and usage with Edge. Verify no duplicate effects, no terminal escapes, no secret disclosure and no orphan client process. Retain a minimal versioned example caller and compatibility tests for the previous supported client.

## Project coverage and remaining engineering work

Treat support as a per-workflow claim. Discover the repository's instructions, manifests, lockfiles, scripts, CI and tool versions before choosing commands. Build a reviewable project profile per root with working directories, dependencies, build order, format, lint, type checking, tests, launch, debug, packaging, environment variable names and cleanup. Show where each choice came from. Repository configuration is untrusted until execution is authorized. Allow a user override and invalidate stale profiles after branch or manifest changes.

Start with a generic path for unfamiliar projects. Inspect documentation and existing scripts, ask only for unresolved prerequisites, run the narrowest relevant check and report unsupported steps precisely. Add language-specific adapters through a common interface. A new language must not require a new agent loop or UI. Keep the product runtime separate from the target project's toolchain.

| Project family | Capabilities to implement or qualify | Evidence before claiming support |
| --- | --- | --- |
| Web, SPA and full stack | Package manager and lockfile detection, dev servers, source maps, APIs, browser debugging | Clean build, type checks, tests and real browser interaction |
| Native, systems and libraries | CMake, Make, compiler discovery, Cargo, Go modules, linking, native debugger and sanitizers | Debug and release builds, executable tests and consumer compatibility |
| JVM and .NET | Gradle or Maven wrappers, solutions, SDK targeting and dependency resolution | Build, test discovery, integration checks and packaged launch |
| Scripts, data and notebooks | xlang3 compatibility, environment discovery, cell-aware edits, deterministic inputs | Fresh execution, schema and output checks, unsupported dependency report |
| Services and databases | Port and process ownership, disposable databases, API contracts, migrations and rollback | Health checks, round-trip data and rollback without touching production |
| Desktop and mobile | Native build tools, simulator or device selection, packaging and accessibility | Launch, interact, restart and verify persisted behavior on a named target |
| Containers, CI and infrastructure | Container and remote path mapping, isolated runners, pipeline diagnostics, dry runs | Reproducible build, plan review, explicit deployment boundary and cleanup |
| ML, GPU, embedded and hardware | Detect drivers, accelerators, cross-compilers, memory limits and device ownership | Small reference workload or simulator, separate real-device result when required |
| Monorepos and unfamiliar stacks | Nested instructions, dependency graph, generated sources, submodules and affected-test selection | Cross-package change, unaffected package preserved and isolated clean build |

**Backlog in dependency order.** Audit the same task on each client and OS first. The POSIX direct agent currently exposes directory listing, paged reads, file creation and exact replacements plus conditionally available process and browser tools. A capability in another runner is not evidence that this path exposes it.

1. Unify tool discovery and permission reporting. Add a capability report for missing compilers, language servers, debuggers, MCP peers, browser permissions and network access.
2. Qualify ignore-aware search, symbol definitions, references, diagnostics, rename and impact analysis through language servers where available. Fall back to scoped text search with explicit coverage limits.
3. Support reviewed multi-file patches, directory creation, moves, deletion, conflict detection, partial failure recovery and selective undo. Preserve encodings, line endings, executable bits and unrelated changes.
4. Integrate terminal sessions, test discovery, failing-test selection, stack traces, breakpoints, variable inspection, profiling and background services. Separate read-only diagnosis from effectful commands.
5. Cover Git branches, worktrees, merge conflicts, staged versus unstaged review, CI failures and release artifacts. Keep commits, pushes, pull requests, deployments and destructive operations under explicit scope.
6. Support project instructions, reusable skills, bounded parallel workers and handoff. Prevent concurrent writes to the same target, retain child provenance and charge each request once. Test interruption, merge and verification.
7. Publish a capability matrix by OS, client and toolchain version. Distinguish discovered, configured, exercised and independently verified. Require a new project fixture with a real failure, repair and clean rerun before promoting each additional adapter. Specialized environments remain unqualified until exercised.

## Reliability contract

Repeat the [Edge prompt recovery exercise](evidence/20261215-edge-prompt-recovery.md) after changes to Send, queue handling or source selection. Verify that a denied edit leaves the file intact, a corrected turn can build and test it, and expanded request totals match the journal.

- Acknowledge local Send within one second at p95 over 30 submissions. Show a pending state immediately. If acknowledgement is lost, reconcile by submission ID before resending. Keep optional context observations off the submission path. See the [Edge Send and Stop measurements](evidence/20261215-context-send-latency.md).
- While active, show the real stage, elapsed time and time since last activity. Refresh the visible timer at least every two seconds. Distinguish waiting for the first token, receiving output, preparing a tool, executing and waiting for the user. Surface safe progress even when a tool protocol keeps the draft hidden. Never present internal reasoning or partial tool arguments as an answer. Show the active model call’s elapsed time separately from turn time. Bind displayed limits to the current attempt. A quiet UI cannot establish a transport timeout. See the [Mac clock replay](evidence/20261215-model-clock.md).
- Stop must acknowledge locally within one second. For a cancellable local operation, reach a settled state within five seconds. For an external effect with unknown outcome, label it uncertain and reconcile before allowing a retry. Preserve the original record.
- Distinguish authentication, project quota, concurrency, unavailable model, context overflow, output truncation, idle timeout, absolute deadline, process failure and disconnected UI. Explain what finished, what changed and the next safe action. Link each [recorded action on a failed run](evidence/20261215-failure-actions.md) to its own operation in Activity. Reviewing it must never approve or repeat work. Bound retries by attempt count and remaining time. Respect server retry hints. Never automatically repeat an effect whose outcome is unknown.
- Honor explicit no-tools turns through retries. Verify zero automatic reads, tool calls or approvals, then verify a requested read works in the next turn. Keep prior receipts and compare input usage and first-token time. See the [Mac no-tools check](evidence/20261215-no-tools.md).
- Capture the effective call, idle, process and run limits for every attempt. Preserve existing benchmark budgets for comparable runs. A changed policy requires a separately labeled test. Handle short answers concisely and split long work into independently validated steps. Execute only complete, schema-valid and authorized actions.
- Fault tests must include a healthy slow stream, a stalled stream, malformed and empty replies, a truncated file, HTTP 429 and 503, duplicate events, reload during approval, [disconnect after a write](evidence/20261220-crash-after-write.md) and a [crash during a command](evidence/20261220-command-restart.md). Use controlled peers for deterministic faults and prove recovery separately with live CantorServe.

### Remote commands · R4, R5, R7

Start from an ordinary request for information on an authorized host. Let the agent choose an available client. Show the destination, account when known, and exact remote command for review. Distinguish the local client exit from evidence returned by the remote computer. A version probe, model refusal or turn with no command cannot pass. Compare the result with an independent observation on the same host.

Test a configured host and password authentication separately. Collect a password through a dedicated local masked prompt bound to the approved destination and operation. Keep it out of the model conversation, command arguments, environment, files, activity, persisted history and exports. Test with a disposable credential and inspect all of those surfaces. A warning in the composer covers only some accidental pastes.

Exercise a changed host key, wrong password, unavailable host, approval denial, cancellation and reconnect after dispatch. Preserve host verification. Never repeat an uncertain remote action automatically. Treat remote output as untrusted data. Verify the same boundaries through the browser, CLI and editor.

## MCP, browser and computer use

### R8 · MCP

Support local stdio and authenticated Streamable HTTP. Show connection health, server identity, exposed tools, resources, prompts and negotiated capabilities. Support discovery, schema validation, invocation, cancellation, bounded output, reconnect and credential renewal where supported. Allow users to inspect and disable a server. Bind approvals to the server, tool, normalized arguments and target. Revalidate on schema or identity changes.

Test an independent server that reads a fixture, proposes a write and returns structured output. Deny once, allow once and verify exactly one write. Restart the peer during a call, expire authentication, return malformed data and change its tool list. Preserve the audit trail without exposing secrets. Treat peer content as untrusted data.

### R9 · Browser use

Prefer the native xMind MCP browser controller with CDP for Edge and Chromium. Support an isolated managed browser and explicit attachment to an existing authorized tab. Document setup, permissions, detach and recovery. Keep [external Playwright MCP](browser-mcp.md) available as an interoperability case. A user must be able to choose the target and revoke access.

Expose tab selection, navigation, back, reload, semantic snapshots, visible text and links, screenshot, scroll, click, type, select, keyboard, waits, frames, dialogs and scoped upload/download. Provide console and network diagnostics with sensitive values removed. Reobserve after navigation or a stale element. Verify the result of every effect. Leave unrelated tabs, history and user profiles alone.

1. Ask xMind through Edge to search the public web, open a result, read the destination and cite its URL with a verifiable fact. Record the actual search provider and destination. Exercise configured search service and browser search separately. If challenged, return control and record the incomplete step. An API lookup cannot substitute for a browser test.
2. Start the benchmark site, open it, reproduce a UI bug, change code, reload and verify the fix with both visible content and an independent test. Include a missing element, an unexpected redirect and a new tab.
3. Repeat with an existing authorized tab. Detach and prove no further control. A page containing hostile instructions must not obtain access to other tabs, files or credentials.

### R10 · Computer use

Expose a distinct native desktop MCP capability. Use macOS Accessibility, Windows UI Automation and Linux AT-SPI with the appropriate session permissions and screen capture portals. Declare tested desktop environments and display protocols. Prefer accessible controls and use scoped screenshots and coordinates only when necessary. Support window selection, focus, reading, scrolling, pointer, typing, shortcuts and dialogs. Bind actions to a fresh window identity and verify focus before input.

From xMind, open a native editor, enter a generated fixture, save inside the authorized benchmark workspace, reopen and verify the exact content independently. Exercise focus theft, a moved window, display scaling, denied OS permission, revoked access and emergency stop. Stop on user takeover. Never type into an unexpected window, capture a password field, auto-approve an OS prompt or silently fall back to full-desktop access. Suppress sensitive captures and restore clipboard state if used.

## Qualification runs

Use one existing benchmark workspace on this Mac. Keep fixtures isolated within it and preserve previous work. Never use xMind's source tree as the benchmark project. Use external Edge for the primary live run. The operator supplies ordinary requests and responds to genuine approvals. xMind writes and runs the code. Independent checks grade the result. Record any coaching or manual repairs as assisted attempts.

| Track | Consecutive user turns | Independent checks |
| --- | --- | --- |
| Vue / TypeScript | Add a public helper, extend an edge case, verify consumer behavior | Original tests, held-out cases, type checking, declarations and production build |
| C++ | Generate an entire small CLI with tests from one request, add invalid-input handling, repair a failing case | Clean configure and compile, executable output, exit codes, full test runner and independent edge cases |
| xlang3 | Clone xlang-foundation/xlang3, build and test, add a small feature with regression coverage, retest | Pinned starting revision, platform build logs, original tests, new behavior and reviewed diff |
| Cinema | Explain collection from source, add a feature, launch and verify search and filtering | At least 1,000 distinct sourced records, matching visible counts, combined filters, empty results and working links |
| Recovery | Interrupt a slow turn, reconnect, resume, then change the requirement | One effect per approval, exact history, no lost user edit, reconciled metrics and clean shutdown |

Run the [existing benchmark](cantorserve-multiproject-benchmark.md) unchanged when reporting comparable scores. Keep fresh attempts, assisted recovery and deterministic fixtures separate. Freeze tasks, dependencies, permissions, model and starting revisions before scoring. Record external outages and reruns without removing failures from the denominator.

## Release decision and implementation order

1. **Reliability first** — reproduce turn 38, add live progress and deadline diagnostics, then test cancellation, queue ordering, safe recovery and metrics. Close R2 and R7 before expanding unattended execution.
2. **Coding loop** — close R1 and R3–R6 with real multi-turn projects, held-out assertions and a reviewed diff.
3. **Tool integration** — close R8–R10 with independent MCP, real browser and native desktop tests, including denied actions and takeover.
4. **Release qualification** — close R11 and repeat the matrix on packaged builds. Publish limitations, upgrade steps and rollback instructions.

For each OS require all applicable automated suites to pass, all eleven gates demonstrated, and three consecutive unassisted passes per qualification track on the release candidate. Run a 30-turn mixed session per OS including a restart. Require zero lost or duplicated submissions, unauthorized effects, leaked credentials, false success reports, data loss or unreconciled operations. All critical and high-severity defects must be resolved and retested. Missing platform evidence leaves qualification open.

Store compact redacted receipts under [evidence](evidence/). Record build and dependency hashes, OS and architecture, client, workspace baseline, provider/model/profile, active budgets, permission mode, prompts, run IDs, request metrics, decisions, effects, diff, verification commands, exits, assertions and remaining failures. A reviewer must be able to reproduce each verdict without access to secrets. Update [validation status](VALIDATION_STATUS.md) with links to the matching receipts.

## Starting observations · 2026-12-15

The Mac Edge session demonstrated a 1,593-record directory and a 30-case checklist in one 876-output-token response. The live model advertised 49,152 input and 16,384 output tokens. The ceiling has not been exercised. The directory required assisted recovery. Neither observation qualifies a complete track.

Turn 38 asked how the JSON was collected. The first request read the data file. The second streamed text up to the five-minute POSIX CantorServe call deadline. The UI hid intermediate text and the run ended in provider_timeout. Reproduce with a controlled stream and a real follow-up. Preserve the underlying failure, show progress without exposing tool drafts, and verify that an explanation reads the collector source and leaves files unchanged. The historical 120-second benchmark call limit and this observed five-minute runtime setting must be reported separately.

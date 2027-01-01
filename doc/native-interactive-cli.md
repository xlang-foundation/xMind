# Interactive native CLI sessions

The C++ CLI connects to the same authenticated local xMind Server used by the
browser and VS Code. The backend owns agents, tools, permissions, sessions and
SQLite through embedded xlang3. The CLI reads command/event contracts and does
not access the database or run a separate agent.

On Windows, `xmind` and `xmind serve` start or discover the
[machine server](single-server.md). Use `xmind cli` for the interactive
console, or `xmind cli --workspace DIR --resume SESSION` to select a project
and resume a session. Without `--workspace`, the console asks the server
which workspace contains the current folder. If multiple workspaces match,
specify the primary folder explicitly.

Managed console commands use native xlang3 IPC. An explicit `--port`
selects an authenticated HTTP backend. Closing the console leaves the
server running. Use `xmind server-status` to check the owner and
`xmind workspaces` to list workspaces. See the
[Windows checks and remaining platform tests](evidence/single-server-acceptance-windows-20261231.md).

## Project instructions on macOS and Linux

For model-driven coding turns, the native agent reads `AGENTS.md` from
the selected workspace root. Its text is included in the model request.
Keep credentials out of this file. Use UTF-8 text without NUL bytes, at
most 16 KiB. Symlinks, multiple hard links and non-regular files are
refused. File creation and editing also check AGENTS.md in each
parent directory. More specific rules take precedence in that subtree.
If a proposal discovers new rules, xMind withholds the write and sends
the rules to the model on the next request. A fresh proposal is required.
The run can track 32 directories including the root and 32 KiB of
instruction text in total. Restore operations bind the current target
scope. Shell commands and read-only browsing do not discover nested
rules. Local slash commands such as `/server` follow their own path.

The approval includes source metadata and a content digest. If the
file appears, disappears, changes identity or changes content during
review, the pending edit cannot use the old approval. Check earlier
actions and the current instructions before requesting another proposal.
Use `watch RUN_ID --after 0 --jsonl --diagnostics` or
`usage SESSION_ID --json --diagnostics` to distinguish
`repository_guidance_changed` from `repository_guidance_unavailable`.
Failures in separately attached skills use `skill_guidance_changed`
or `skill_guidance_unavailable`.

## Recovering a command with an uncertain outcome

If an earlier uncertain operation holds a resource needed by a new
`mcp_tool`, `run_process`, `create_file`, `replace_file` or `patch_file` request,
the backend records the new attempt as `cancelled` with reason
`workspace_effect_uncertain`. There is no pending approval to answer.
Activity shows **blocked before approval**. When the earlier operation
belongs to this workspace and conversation, new receipts include
`blocking_run_id` and `blocking_operation_id`. In Activity, select
**Inspect earlier operation**, then **Back to blocked action** to return.
Both controls navigate saved records without issuing decisions. Older
receipts and holds from another conversation may lack the link. You can
still read the current file to compare it with the proposed change.
For a lost MCP reply, use the original request ID to check the target
service. A restart or new conversation does not clear an uncertain write.
Full Access and trusted profiles cannot override the hold. When the
resource becomes uncertain during review, the final execution check
still blocks the action. See the [Mac and Linux restart checks](evidence/20261220-command-restart.md#checking-before-approval).

Installed 0.1.50 supports the backend's process reconciliation contract in
command mode and chat. Its actual packaged console passes both modes against
the native HTTP/embedded xlang3 SQLite fixture, including audit validation and
replay rejection. The fixture seeds historical process journals; it does not
claim a newly timed-out process or a live model run. The console also attaches
to the existing local backend without replacing it.
[Installed checkpoint](evidence/coding-installed-0.1.50-checkpoint-20261019.json).

Inspect the saved operation, its complete stdout/stderr, and the workspace
before acknowledging possible side effects. Use the same workspace and
`--profile-root` options as the running backend. For an explicitly selected
backend, use its native `--port` with the existing private authentication.

```text
xmind [connection options] operation OPERATION_ID
xmind [connection options] process-output OPERATION_ID stdout
xmind [connection options] process-output OPERATION_ID stderr
xmind [connection options] reconcile-process OPERATION_ID --acknowledge-possible-side-effects "Inspected workspace and saved command output; reviewed possible side effects."
```

In chat, the rest of the line is the audit note:

```text
/reconcile-process OPERATION_ID --acknowledge-possible-side-effects Inspected workspace and saved command output; reviewed possible side effects.
```

The explicit acknowledgment and a single-line note of 16–1,024 UTF-8 bytes are
required. The backend accepts only an uncertain process whose owner has failed
or been cancelled, whose process tree is confirmed retired, and whose saved
output is complete. It records the audit note and marks that operation failed,
releasing its quarantine claim. Other unresolved operations can still block
effects. Reconciliation neither reruns a command nor changes its run to success;
repeating the acknowledgment is rejected. A later task is a separate decision.

The installed 0.1.38 unified CLI has attached to the existing browser backend
without starting a replacement or supplying a manual access token. It reads
the same saved conversation and completes an actual configured-Claude task
through `run` and `watch`: xlang3 executes FastAPI API assertions and exits
zero. The webpage then restores all 36 messages and 14 supplied usage records.
This is installed noninteractive command/stream acceptance.
[Exact shared-backend scope](evidence/shared-cli-browser-coding-0.1.38-20261019.json).
Separately, direct Windows console resume displays the existing human-readable
conversation and actual token metrics, accepts `/runs`, and exits with `/exit`.
All 36 stored messages and the run catalogue stay unchanged on the same backend.
The initial nested-harness attempt emitted JSON rather than human history and
remains a failed observer result; the direct pseudoterminal captures are separate.
Visible desktop rendering, direct-console resize and full-screen terminal
acceptance are not claimed. [Console resume evidence](evidence/console-resume-0.1.38-20261019.json).

Managed profiles accept `--mcp-config FILE` for a trusted MCP server document.
The native backend persists its server list; reconnecting without that option
uses the saved list and does not reread the source file. To apply a changed path
or file content, supply `--mcp-config FILE --upgrade-backend`. The protected
handoff retains the same SQLite profile and history. Malformed documents are
rejected before the existing owner is quiesced. No MCP commands, endpoints or
credentials come from model or page input. [Server document](native-mcp.md).
If the existing owner predates the protected MCP preflight endpoint, first
upgrade it without `--mcp-config`, then apply the MCP document. The older
owner cannot validate this update; xMind leaves it running rather than retire
it with an unvalidated server configuration.

An earlier full native Release gate passed **118 local CTest contracts**.
That historical VCS checkpoint added workspace-scoped Git metadata and local branch listing
alongside status. Backend-owner HTTP coverage exercises a real temporary Git
repository, the local-view adapter, and xlang3-backed SQLite. CLI metadata and
status contracts validate authenticated endpoint selection and reject malformed
responses. This focused run does not establish the full xMind VCS workflow or
a rendered IDE check.

`agents` lists persisted named-agent IDs, revisions and optional model IDs.
`agent-definition ID` retrieves one persisted definition, including its
instructions, through the authenticated native API. Definition IDs may contain
letters, numbers, `_`, `-` and `.`. This inspection is read-only and does not
start a run. The current persisted definition schema does not yet include mode,
permission, description, visibility or source metadata.

## Restore an approved file change

`restore SESSION OPERATION_ID` starts a native restore graph for a successful
file operation from that conversation. The backend revalidates the saved
operation and proposes its inverse through the ordinary approval journal; the
CLI does not write the inverse directly or bypass review. Inspect the new run
and approve its proposed operation through the existing operation controls.
The graph restore contract exercises this command against the real xlang3/SQLite
backend and verifies that the file stays unchanged until approval.

On macOS and Linux, undoing a creation proposes deletion of the unchanged
file. Restoring that deletion proposes recreation at the same path. Each
requires a separate decision under Default access. After success,
`outcomes RUN --json` reports `change.action` as `delete` or `add` on the
corresponding operation. A null change means the receipt could not confirm
the action. Check Activity before acting on an incomplete record. See the
[Edge and CLI file lifecycle test](evidence/20261220-file-lifecycle.md).

## Delete a conversation

`delete-session SESSION` hides a settled conversation from the shared session
catalog and normal history APIs. Its immutable context and audit records remain
in SQLite. Deletion is rejected while a run, unresolved operation, context
owner, compaction, or manual context request is active. A forked child remains
usable after its source is removed; its parent link is cleared. The equivalent authenticated native endpoint is
`DELETE /v1/sessions/{session_id}`.

## Selected workspace connection

Use an explicit workspace when attaching the console to a local backend:

```powershell
xmind --port 8765 --workspace D:\Projects\Example sessions
xmind --workspace D:\Projects\Example --port 8765 chat
```

The native console opens that directory and pins its OS file identity and
canonical root. Before each request it reads authenticated backend workspace
metadata and verifies the selected root and the originally observed authority.
A different root, malformed metadata or changed authority rejects the command;
the console does not silently adopt the replacement backend. Agent and graph
requests also carry the pinned workspace and authority for atomic backend
admission. Client exit still leaves backend execution alive.

Managed profile discovery/startup is verified on Windows. Explicit `--port`
commands without `--workspace` retain the operator-selected backend behavior.

## Checkout checks for Mac and Linux coding turns

For a normal Git repository at the selected workspace root, the agent
includes the branch and revision or detached revision in model context.
File approvals show this snapshot under repository guidance. Creation,
editing and restores recheck the checkout after approval. If the checkout
changed or became unreadable, check the working tree and branch before
submitting another request. The CLI diagnostics reason is
`git_checkout_changed`.

The reader uses local HEAD, loose refs and packed-refs up to 4 MiB. It
does not invoke Git. For standard linked
worktrees, it checks that the worktree metadata points back to the
selected workspace and that the shared directory is two levels above
the worktree entry. It reads the worktree's own HEAD and resolves its
branch in the shared repository. The unified interactive CLI uses the
same reader. The separate transport-only executable retains its basic
HEAD display.

The shared and per-worktree Git directories must belong to the current
user and be on the workspace device. Symlinks in the metadata path and
inconsistent back-pointers stop verification. Other gitdir layouts
retain pointer checks only, with no resolved revision.
A local Git configuration change, including an origin URL change,
can invalidate a file approval even at the same branch and commit.
The backend compares the main repository config and config.worktree
privately. The files must be regular UTF-8 text up to 1 MiB each,
without symlinks or extra hard links. Other config files and global
settings are outside this check. It does not follow includes or
interpret URL rewrites.

An unresolved branch may be unborn. A revision alone says nothing about
uncommitted changes. Commands are outside the file approval check.

## Git status

`xmind git-status` reads the selected backend's opened workspace through the
native `GET /v1/vcs/status` endpoint and prints validated JSON file statuses and
line counts. It does not accept a caller-selected path, so managed profiles,
the browser, and VS Code use the same workspace authority. See
[CLI Git status evidence](evidence/cli-git-status-local-20261011.json)
and the [native Git status contract](evidence/native-vcs-status-local-20261011.json).

`xmind git-info` returns the Git provider and current/default branch metadata;
`xmind git-branches` lists local branches. Both use the opened workspace and
the same native backend. They do not accept a caller-supplied repository path.

`xmind git-base` reports an inferred review base, when the selected branch's
remote default or creation reflog identifies one. `xmind git-diff MODE [BASE
[CONTEXT]]` prints validated per-file patches for `working`, `branch` or
`committed` comparisons. It uses the same opened workspace, supports an
explicit base for ambiguous branch history, and bounds patch responses at 4 MiB.
The CLI contract checks authenticated routing and malformed-reply rejection;
the actual Git branch and patch behavior is exercised by the backend HTTP
contract. Rename/binary review rendering is not included yet.

## Multiline requests

Use `/compose` to enter a multiline agent request, or `/compose GRAPH_ID` for
an explicitly registered graph. End the block with `/send` or abandon it with
`/discard`. Data lines retain their newline, including blank lines. `/exit` and
other slash-prefixed lines inside the block are request text. To include the
terminator lines literally, enter `//send` or `//discard`.

```text
xMind > /compose
Review this function:

int add(int a, int b) {
    return a + b;
}
/send
```

The CLI submits one request through the existing authenticated backend. File
effects still require their own approvals. EOF without `/send`, empty content,
NUL-containing content and blocks over 1 MiB are discarded without creating a
session or run. Unknown or unavailable graph selection does not fall back to
single-agent execution. Validation of the new candidate is recorded separately
from the historical checkpoints below.

## Historical session-skill checkpoint

The session-skill CLI source passed the complete **92 native contracts locally in
175.20 seconds**, with all 612 frozen inputs unchanged and no excluded tests.
It adds actual session skill inspection, attachment, removal and clearing through
the authenticated native backend. Unicode arguments and snapshot files, stale
revision rejection and concurrent-client changes passed in both provider-enabled
and model-free modes. These tests use synthetic guides/provider peers and admit
no inference runs. Hosted packaging and installed CLI acceptance for these new
commands remain pending.
[Current CLI evidence](evidence/native-cli-user-skills-local.json).

The earlier provider-profile checkpoint passed **65 native contracts locally in 113.16 seconds**, with
the exact manifest matched, zero failures/skips and no post-build exclusions.
The new provider-profile CLI contract passed in **4.23 seconds**, and actual
browser/native integration passed again against the freshly rebuilt server.
[Exact local scope](evidence/native-provider-profile-cli-local-provenance.json).

The preceding enrollment revision `2f5e0f0` separately passed its hosted gate:
**64 native contracts in 158.09 seconds**, **94 extension and 17 browser tests**,
native/browser integration and VSIX verification, with zero failures/skips.
[Exact hosted scope](evidence/native-gemini-enrollment-hosted-provenance.json).
The frontend sources are unchanged from that revision; those frontend tests
were not repeated or counted as new results in the local 65-contract gate.
Hosted verification of the newer CLI checkpoint remains pending.

The installed browser preview retains native `19d69dd` and view `6f32d215`
snapshots. It has not been upgraded to the newer enrollment/profile CLI source.
Earlier installed CLI/browser checks below retain their historical scope.
[Current validation](VALIDATION_STATUS.md), [provider setup](provider-setup.md).
The CLI has passed one current-profile, approval-gated TestProj edit followed
by two successful xlang3 checks and a hash-verified restore. Broader interactive
coding and full-screen terminal acceptance, including live Gemini CLI coverage,
remain open. [Exact TestProj run evidence](evidence/xmind-cli-approval-gated-coding-20261017.json).
Private team-server implementation belongs to Nexus.

## Conversations, observation and approvals

Session skill controls use the same native API as the browser and VS Code.
Their complete 92-contract local compile/execution gate passed. The first
preflight deferred while a separate xlang3 benchmark was active; no native
execution occurred during that attempt. A later gate passed 91 of 92 tests:
the stale-write diagnostic omitted its HTTP status. The corrected product output
reports HTTP 409 and no automatic retry; the full successful gate retains the
original assertion. Both earlier attempts remain recorded in the evidence.

Interactive commands are `/session-skills`, `/attach-skill ID`,
`/remove-skill ID` and `/clear-skills`. An id can include spaces and Unicode and
resolves through the backend catalogue. Attaching before the first prompt creates
a real empty conversation. The console keeps its observed revision and workspace
identity and does not replay a rejected stale write. Use `/session-skills` and
`/skills` to inspect current state before retrying. A later acknowledged write
clears the failed skill-command exit result; a read alone does not.

Scripted clients can inspect `session-skills SESSION`, save its public JSON
snapshot, then call `set-skills SESSION SNAPSHOT_JSON_FILE [ID...]`. An empty id
list clears the observed selection. The snapshot contains public selection and
workspace metadata, not provider configuration or keys. UTF-8 snapshots and
Windows UTF-16LE snapshots with a BOM are supported by the new source. Snapshot
session identity, bounds, duplicate fields, revision, workspace and acknowledgement
are checked; a newer backend selection is never silently adopted. Windows CLI
arguments use the Unicode entry point and explicit UTF-8 conversion.

With `XMIND_AUTH_TOKEN` privately set, run:

```text
xmind --port PORT chat [SESSION [MODEL]]
```

Chat validates a supplied session and optional backend-enabled model, then
displays saved history before accepting input at `xMind >`. An empty chat
creates a conversation only after its first nonempty request. Whitespace, setup,
inspection and immediate `/exit` do not create placeholder conversations.

Standard output contains escaped NDJSON descriptors and actual durable backend
events, including tool results and supplied usage. Prompts and connection
diagnostics use standard error. A failed turn reports its recorded failure;
the user can explicitly submit another request without automatic retry. Ending
or interrupting the client leaves backend execution ownership unchanged.

| Command | Behavior |
| --- | --- |
| `/sessions`, `/session ID`, `/new` | List/resume saved conversations or clear selection; `/new` creates no database session until the next request |
| `/history`, `/runs` | Read the selected conversation's saved history and root runs without inference |
| `/usage`, `/metrics` | Show session totals without submitting a request. Piped chat emits a session_usage snapshot. |
| `/title NAME` | Rename the selected conversation with its observed title as the conflict precondition |
| `/models`, `/model ID`, `/model` | Inspect backend-enabled execution models, select an advertised model for this chat, or clear the local override |
| `/watch RUN_ID`, `/graph-watch ROOT_ID` | Attach existing single-agent or graph work and replay durable state without admitting another run |
| `/graphs`, `/graph GRAPH_ID REQUEST` | Inspect registered backend graphs or explicitly admit one at its observed catalogue revision |
| `/commands`, `/command-id ARGUMENTS` | List workspace Markdown commands or invoke an exact ID from `.agents/commands/` through the native command route |
| `/help`, `/exit`, `/cancel` | Show commands or leave; during an active run `/cancel` requests backend cancellation and `/exit` detaches without cancelling. Prefix a literal slash request with `//` |

Model-free backends still permit history/run inspection and registered human/tool
graphs. New agent requests reread execution availability; unavailable execution
creates no session, user message or run. Unknown commands/IDs and rejected
admission preserve selection. HTTP admission errors do not fabricate a run or
assistant response and do not trigger resubmission. An unknown transport outcome
requires inspecting recorded runs before an explicit resubmission.

Chat keeps a bounded input queue active while a run streams. `/cancel` sends one
backend cancellation request and continues observing until the server records a
terminal state. `/exit` detaches immediately and leaves the server-owned run
untouched. Ordinary prompt lines entered during an active run are saved to the
durable session inbox. With server dispatch enabled, the server claims each
prompt and records the run and user message together. The console follows
its own acknowledged follow-ups even when dispatch beats its first inbox
read. Older servers without dispatch use client admission through the run API.

After an ambiguous queue response the console looks up the original ID
without repeating the submission. In JSON mode, `prompt_queued` with
`recovered: true` identifies a recovered receipt. On `prompt_queue_unconfirmed`,
keep the returned draft and inspect the inbox by ID before resubmitting.
A `prompt_held` record explains why dispatch stopped and returns control
to the user. Slash commands remain queued
for normal processing after the active turn. Closed scripted input is drained as
commands instead of being interpreted as a live cancellation or detach request.

In ordinary chat and while watching a running turn, double the initial slash
to send a slash-prefixed prompt. For example, `//cancel` queues the text
`/cancel` during a run and `//exit` queues `/exit`. Neither controls the run.
Use `//Users/me/project` for the absolute path `/Users/me/project`.
The CLI rejects `//server` as a standalone command name, including when
followed by arguments, because the backend reserves `/server`. To discuss
that command, start the message with a question such as “What does
`/server status 5173` do?” Approval and multiline input have separate rules.

When attached to a selected workspace, chat checks every pending proposal
across the observed run and its owned children before displaying an approval
preview. A missing or different workspace ID ends the review without sending
a decision. A duplicate or malformed pending operation ID also ends review.
Do not retry an approval against a different workspace.

At an approval prompt, `/allow ID` and `/deny ID` reread the displayed
operation before submitting a decision. If the operation changed, reattach
with `/watch RUN` or `/graph-watch RUN` to inspect its current state.
The backend still revalidates the plan, arguments and expiry.
At a graph human prompt, `/input NODE_PATH JSON` forwards strict bounded JSON with
the displayed root checkpoint revision. Root steps retain their node IDs; nested
steps use paths such as `left/choose`, derived from pinned invocation ownership.
The review includes each owner ID and checkpoint revision. Nested input also
sends that owner revision and requires `graph_tree_human_input` capability.
Graph observation validates parent/session/role and immutable invocation pins
before accepting descendant events, operations or review targets. `/cancel` requests cancellation and
observation continues to the actual terminal event; an acknowledgement is not
a completed cancellation. EOF or `/exit` at either prompt detaches without
approval, human input or cancellation. No approval is automatic.

`planning` reports the authenticated backend's current AgentFlow planning
capability. `inspect-plan RUN` prints the same formatted JSON observation used
by the browser and VS Code clients, including nested plan owners, topology,
accepted call/revision ledgers and any available held-response metrics.
Provider receipts and private capability material remain filtered by the
native endpoint.

File approvals now render bounded unified diffs; the focused native agent HTTP
contract also exercises live-process cancellation and detach against an active
synthetic stream. Interactive diff navigation, attachment/context controls
during streaming and full-screen terminal behavior remain to be validated.

## Stage a Linux development runtime

Use a trusted, prebuilt Linux payload for the current architecture. Put the
executable in `bin/xmind`, its matching desktop peer in
`bin/xmind_desktop_mcp` when enabled and the matching xlang3 shared library
in `lib/libxlang3_runtime.so`. Include the modules, stdlib, packages, web
and assets directories. A licenses directory is also accepted. Use regular
files. The manager rejects symlinks and hard-linked files. Supply a new
output path outside the payload. Staging does not install OS dependencies.

```sh
NEW_SHA=$(node Tools/stage-linux-runtime.mjs stage "$PAYLOAD" "$NEW")
node Tools/stage-linux-runtime.mjs verify "$NEW" "$NEW_SHA"
```

Keep that digest separately in a trusted build record. For a transferred
package, verify it against the original digest. See the [offline Linux
test](evidence/20261220-linux-runtime-upgrade.md) for coverage and limits.

## Switch the Mac or Linux development launcher

Choose an existing user-owned `$BIN` directory on your PATH without group
or public write access. Keep each package in a separate permanent location.
Obtain the expected manifest digest from a trusted build record. The
[Mac staging tool](../Tools/stage-macos-runtime.mjs) or
[Linux staging tool](../Tools/stage-linux-runtime.mjs) verifies the target package
before creating or replacing the `xmind` link. It leaves your shell settings
alone. Use the commands below in order on Mac. On Linux substitute
`Tools/stage-linux-runtime.mjs` in each command.

```sh
node Tools/stage-macos-runtime.mjs activate "$BIN" "$OLD" "$OLD_SHA"
node Tools/stage-macos-runtime.mjs activate "$BIN" "$NEW" "$NEW_SHA" "$OLD"
node Tools/stage-macos-runtime.mjs activate "$BIN" "$OLD" "$OLD_SHA" "$NEW"
node Tools/stage-macos-runtime.mjs deactivate "$BIN" "$OLD"
```

Finish active work and stop the backend. Make a consistent SQLite backup
and keep its credential key with it in private storage. A launcher change
affects future processes. Restart the chosen version with its supported
flags and reconnect clients with the new token.

**Check database compatibility before rolling back.** In the
[Mac rollback test](evidence/20261220-macos-bundle.md#upgrade-and-rollback),
the schema 35 runtime refused schema 36. Use a separate copy of the
pre-upgrade backup and matching key with the older binary. Keep the
migrated database and its key intact for the newer binary. A snapshot
omits later messages and can restore older permissions. Review access
before submitting work and avoid concurrent changes to both histories.
The [older launcher](evidence/20261215-macos-upgrade.md) needs explicit
runtime and web paths and cannot read version 2 file credentials.

Deactivation removes only the matching launcher link. The packages, workspace
and application data remain in place. The local manifest check depends on a
trusted digest and does not establish Apple signing or notarization.

## Launch the packaged backend from a parent app

In a trusted POSIX package with the layout described in the
[Mac package check](evidence/20261215-macos-package.md), launch the absolute
`bin/xmind` path with an argument vector. Set a random `XMIND_AUTH_TOKEN`
in the child environment, keep the database in a private application data
directory and preserve its credential key across restarts. The example below
assumes that environment is already set.

```sh
"$PACKAGE/bin/xmind" serve --db "$DB" --workspace "$PROJECT" --port 0 --web-port 0
```

Read the loopback API port and browser URL from the server's startup lines.
Pass that port and the same token to the client. Omit `--web-port 0` for a
headless service. Neither form enables editing or shell commands by default.
To attach to an existing backend, skip startup and use its port and token.

The executable locates bundled modules, standard library and web files from
its own location. Verify the package against a trusted manifest before launch.
Development builds outside this layout still require both `--modules` and
`--stdlib`. Custom web locations also require those explicit runtime paths.
The installed layout has been exercised on macOS arm64. Linux qualification
remains open.

## Local preview commands on macOS and Linux

Start the embedded service with `--web-commands approved` to enable command
review and managed development servers. File editing has a separate switch,
`--workspace-edits approved`. Enabling command review leaves the session's
permission policy in effect. Configure an active provider profile first.
Run admission still checks that profile for local turns.

For foreground workspace commands whose resolved executable is named
`xlang3` or `ctest`, the POSIX runner sets `XLANG3_PYTHON_LIB` to the
canonical path of the backend’s bundled or explicitly configured `--stdlib`.
CTest children inherit it. The command review shows the path in the web UI.
The setting stays local to these processes. Wrappers, other build tools
and background servers do not get this extra variable.

Send one command as the entire prompt through the web composer or the
[application CLI](#submit-a-turn-from-an-application). Keep the same workspace
and session for the lifetime of the server. For example, in a project with
the Node serve package and a built site in `dist`, use these turns in order.

```text
/server start 5173 / node node_modules/serve/build/main.js dist --no-clipboard -l tcp://127.0.0.1:5173
/server status 5173 /
/server restart 5173
/server stop 5173
```

The path after the port selects the HTTP readiness check. Quote arguments
containing spaces. Review the working directory, executable and arguments
before approving a launch. If a client disconnects, use `watch` on the existing
run and check status before considering another launch.

The POSIX agent handles these prompts locally. Send `/server` by itself for
help. Enter a single line with a decimal port from 1024 through 65535.
Double-quoted arguments must end at a token boundary. Use `watch` with
`--diagnostics` and the current schema to distinguish these failures.

| Reason | Next step |
| --- | --- |
| `server_invalid_command` | Check the action, argument count, quotes and port. |
| `server_command_restricted` | Review conflicting turn instructions such as “No tools.” Command execution was skipped. |
| `server_browser_disabled` | Use status for an HTTP readiness check or configure the browser peer. |
| `server_commands_disabled` | Check whether the runtime allows local server commands. |
| `no_server_in_session` | Check the conversation that launched the server, if any. A stopped server needs a new start. |
| `port_in_use` | Choose an unused port and update both the command and its listening address. |
| `already_started_use_status`, `server_not_ready`, `server_stop_unconfirmed` | Check status in the same session before launching another process. |
| `invalid_page_path`, `server_http_error` | Check the readiness path. Use a single leading slash and omit queries and fragments. |
| `server_exited`, `server_request_failed` | Inspect the recorded process output and operation before retrying. |

Human `watch` output includes the recorded port in recovery commands such
as `/server status 5179`. Replace `PORT` with the intended port if the
record lacked a valid one. Watching an old failure only replays its recorded
outcome. It does not probe the port or start a server. The application
JSONL protocol continues to report the reason without the local port.

A malformed request fails before tool dispatch. The agent masks the original command in subsequent
model history. The local transcript still records it, so keep secrets out of
arguments.

## Workspace shell attachment

`terminal-attach SESSION [TITLE] [--console]` creates a native terminal pinned to the
selected server workspace and the chosen persisted conversation. The CLI
streams exact PTY bytes and forwards console key events as VT input, including
Unicode, control keys, navigation and function-key sequences. Console resize
events resize the backend pseudoterminal, and original console input/output
settings are restored on return. Pipe-based invocation uses UTF-8 lines for the
native server contract. A nested Windows ConPTY integration contract exercises
console keystrokes and live resize. Full-screen application behavior and mouse
input remain unverified; concurrent chat controls, rich diff navigation and
complete full-screen terminal behavior also remain open. Use `--console` when a
launcher redirects standard input while the process still has an attached
Windows console.

The actual-server process contract starts the shell in an isolated fixture,
sends `echo XMIND_CLI_TERMINAL_ATTACH_OK` and `exit`, checks relayed output and
exit status, and verifies that the terminal was removed from its conversation.
The fixture never targets the user's workspace.

## Generic provider-profile controls

These commands use the backend's public profile registry and advertised routes.
`REVISION` is the registry revision returned by `provider-profiles`, distinct
from an individual profile's saved version. Model identities retain the exact
discovered resource, including Gemini's `models/<id>` prefix.

```text
xmind --port PORT provider-profiles
xmind --port PORT profile-models ID ROUTE REVISION [KEY_ENV]
xmind --port PORT save-profile ID ROUTE MODEL REVISION [KEY_ENV] [--activate]
xmind --port PORT select-profile ID REVISION
xmind --port PORT provider-models
```

`provider-profiles` reads actual public metadata: registry revision, active ID,
saved profiles and backend-owned route/discovery declarations. `profile-models`
discovers account models for the specified profile/route/revision.
`save-profile` publishes a validated profile; it stays inactive unless
`--activate` is explicitly supplied or it updates the already active profile.
The optional flag must be the final argument; alternate ordering is rejected.
`select-profile` explicitly changes the shared active profile using the supplied
revision.

Only the environment-variable name `KEY_ENV` appears in command arguments.
The CLI consumes its privately inherited value and forwards the key only in the
authenticated setup request; the backend owns encrypted credential persistence
through xlang3 SQLite. Keys, credential references and provider destinations are
excluded from public metadata/output. Authentication/reserved UI environment
variables cannot be used as provider-key variables. On Windows, consumption
clears that variable in the child CLI process, preserving the parent environment.
Across all advertised routes, the backend rejects profile/model identities that
reflect the private key during draft/save/import/reopen validation and checks the
profile identity before account discovery. Rejection precedes public publication
or candidate credential persistence; discovery sends no request for such an ID.

Omitting `KEY_ENV` omits `api_key` from the request and requests the saved
profile's owned credential. New profiles still require a key. Draft discovery
does not persist one; save and selection use native registry CAS and execution
ownership checks. Setup/discovery/profile controls create no conversations,
user messages or agent runs and do not invoke inference. Backend validation,
stale revisions and running/paused ownership conflicts are reported without
automatic retry or partial client-side publication.

No-argument `provider-models` prefers the active profile's saved-key discovery
on a profile-capable backend. The older
`provider-models KEY_ENV REVISION` form remains the legacy setup API; it is not
a generic provider-profile enrollment command. The legacy
`configure-provider MODEL KEY_ENV REVISION` retains its existing scope.

A locked saved credential returns HTTP 409 with the code
`provider_key_unavailable`. One-shot profile discovery writes the diagnostic
object to stderr and exits with status 1. In chat, read `error.code` on
`provider_models_rejected` or `run_rejected`. Restore access to the saved
credential or save it again in Settings before retrying. A revision
conflict can also return 409. Check the code before prompting for a key.
A provider refusal during discovery reports the upstream HTTP status in
`provider_status` inside the diagnostic. See the [Mac and Linux CLI
checks](evidence/20261220-cli-provider-errors.md).

### Live managed-profile discovery — 2026-10-17

The managed CLI attached to the TestProj local profile without key entry.
`provider-models` reused its saved OpenAI credential and returned 20 account
models. `models` returned one backend-enabled execution model,
`gpt-4.1-mini`; that command's result is intentionally narrower than provider
account discovery. Neither command submitted inference. Exact binary, model
catalogues and limitations are recorded in the [live evidence](evidence/cli-openai-model-discovery-20261017.json).

Between chat turns, the new controls are:

| Command | Profile/admission effect |
| --- | --- |
| `/profiles` | Display fresh public registry metadata without silently rebinding this chat |
| `/profile ID REVISION` | Explicitly select with registry CAS, then bind the returned committed metadata and clear the local model override |
| `/provider-models` | Discover the freshly observed active profile/route with its owned key, without rebinding existing chat admission |

On the POSIX web backend, a saved conversation can select a model on its
active provider route. Use `/provider-models` to check account choices. A
listed model can still return HTTP 503. The session revision protects edits
from concurrent clients, and an active run locks the choice. A run with an
explicit model that differs from the current selection is rejected before
execution. Reopen the conversation to refresh a stale CLI selection.

When an active profile already has a model, selecting another model from its
saved account catalogue in an open conversation changes that conversation.
Enrolling a key or configuring a profile without a default still uses provider
setup. See [Mac verification](evidence/20261216-posix-session-model.md).

If another view changes the shared profile, listing or discovery does not acquire
that new admission binding. A stale profile command reports failure and retains
the previous binding/model selection. An explicit successful `/profile` action
is required to replace the chat binding; tasks are never automatically retried.
Successful settings-only commands clear only a prior settings error and preserve
the last failed/cancelled model turn's exit status. A later actual successful run
can recover that turn status. Discovery uses a 35-second client read deadline,
then restores ordinary request timing; it follows no redirects and sends no retry.

Profile selection changes future execution and preserves existing conversation
records. Fresh conversations and compatible text histories can use the selected
wire. Foreign signed/provider/tool receipts require their original native wire
mapping: for example, a Gemini receipt cannot be silently rewritten for Chat or
Claude, and older Chat tool calls lack the original Gemini receipt needed for
GenerateContent replay. Incompatible histories are rejected explicitly rather
than guessing signatures or replaying tools. Use `/new` for a fresh conversation
or restore a compatible provider for the recorded history. Arbitrary cross-wire
history conversion remains native acceptance work.

The compiled local gate covers exact command syntax, private environment input,
omitted-key reuse, inactive enrollment, explicit selection, saved-key updates,
encrypted SQLite restart/rollback and unchanged setup session/history/run state.
Independent synthetic provider peers exercise OpenAI/Claude/Gemini discovery,
full model resources, sanitized diagnostics and external-change races. Actual
native Gemini text execution and signed-history reopen also passed. Regressions
verify the discovery deadline and failed-turn status through successful settings
commands. These results establish the native CLI/backend contracts, with hosted
verification still pending for this checkpoint. They do not establish live
account discovery, rendered IDE enrollment or the complete xMind coding flow.

## Historical checkpoint and live evidence

The records here apply to their exact revisions and dates. Earlier preview
versions and pending-compilation statements are not the current source or
installed-preview status.

- `51724ab8fdda3b9349b18f110a1256ec4f1398eb` passed hosted 52 native/63 extension
  contracts for initial shared-session chat and restart history.
  [Exact evidence](evidence/native-interactive-chat-hosted-provenance.json).
  Its separately installed CLI passed an empty launch against the existing backend,
  without inference or a new session.
  [Installed scope](evidence/native-interactive-chat-local-installed.json).
- `d0a70fef888c3724c2490bcb2cf8ef38d60f08c0` passed hosted 52 native/66 extension
  contracts, adding resumed history, failure recovery, slash/model/history controls
  and explicit approval/denial, unrelated-ID rejection and detach behavior.
  [Exact scope](evidence/native-cli-approval-diagnostics-hosted-provenance.json).
- `d3a395d89a1ecf93947728338a65822c441464bd` passed hosted 52 native/66 extension
  contracts, including initial-model prevalidation and the original OpenAI
  saved-key `/provider-models` path.
  [Exact scope](evidence/native-cli-discovery-setup-hosted-provenance.json).
  It does not prove the newer generic-profile path.
- `4203b84678b51b2ae7c6ee47fccfa14b684680ae` passed hosted 52 native/72 extension/
  13 browser contracts, including native list/resume/new/rename, stale/empty title
  rejection and unchanged durable history/runs.
  [Exact scope](evidence/native-session-navigation-hosted-provenance.json).
  Actual browser rename/Cancel, refresh/reopen and installed CLI navigation have
  their own [live scope](evidence/live-browser-cli-navigation-rename.json).
- `46262d6` passed hosted 52 native/73 extension/14 browser contracts and carried
  an actual approved external MCP read through the CLI.
  [Gate](evidence/native-model-protocol-diagnostics-hosted-provenance.json),
  [live MCP scope](evidence/live-responses-mcp-diagnostic-read.json).
- `5cf3c79` passed hosted 52 native/73 extension/14 browser contracts plus
  packaging, and was installed in the browser preview at that checkpoint.
  [Exact gate](evidence/native-cli-recovery-provider-headers-hosted-provenance.json),
  [original summary](evidence/native-cli-recovery-provider-headers-hosted-summary.log).
  Its later actual console `/graph read.repository.file ...` and
  `/input choose.file {"path":"README.md"}` read 11,810 bytes matching the observed
  file, with matching graph/history/root-run inspection and no inference.
  [Historical live read](evidence/live-console-registered-graph-read.json).

Failed gates remain evidence too. `38cd516` passed 50 native contracts but failed
two request-count assertions; their corrected ownership/count scenarios are
described in [the original failure](evidence/native-cli-recovery-initial-failure-provenance.json).
The `51d731d` graph-control gate passed its graph-service contract but retained
those failures; frontend gates were skipped and no runtime was published.
[Exact failed scope](evidence/native-cli-graph-control-initial-gate-provenance.json).
The corrected `37e153b` passed 51 of 52 native contracts but timed out the process
fixture at 45 seconds; its stall phase/cause remains unproven.
[Exact failure](evidence/native-cli-recovery-corrected-gate-failure-provenance.json).
The later `5cf3c79` full success does not explain that earlier timeout.

`Tools/agentflow.ps1 -Action Chat -Port PORT` remains the public chat launcher,
with optional `-Session ID`, `-Model ID` and `-BinaryDirectory DIR`. It forwards
native arguments and inherits private authentication; it copies no provider key
or database. Its earlier empty-chat and explicit Responses-wire forwarding checks
retain their [installed-binary scope](evidence/native-interactive-chat-local-installed.json).

## Discovery for application callers

On macOS and Linux a trusted parent can launch `xmind` in the project root
with no arguments. Set `XMIND_BACKEND_PORT` to the running local backend's
numeric API port and `XMIND_AUTH_TOKEN` to its authentication token in that
child's environment. Use the API port, which can change after restart.
The browser UI has a separate port. Keep these settings local to the child.
The console connects to loopback and verifies the working directory against
the backend. Pass `--workspace DIR` to select an explicit project root.

```js
const child = spawn(program, [], {
  cwd: projectRoot,
  env: {...process.env, XMIND_BACKEND_PORT: String(apiPort), XMIND_AUTH_TOKEN: token},
  stdio: 'inherit',
  shell: false
});
```

For automation, use the same environment with `capabilities --json`.
The `exec` protocol still requires its own `--workspace DIR`.
An explicit `--port` overrides the inherited port and keeps its existing
scope rules. Supply `--workspace DIR` alongside it for workspace checks.
Neither method starts a server. See the [Mac terminal check](evidence/20261216-console-environment.md).

On macOS and Linux, a web host started with `--web-workspaces` also
accepts CLI connections to its registered projects on the same API port.
Use the project root for `--workspace`. Selecting a different project in
the browser does not change the CLI target. Without workspace selection,
an explicit port still addresses the primary project.

For a secondary root, the client checks the primary workspace response
for `X-XMind-Console-Workspaces: 1`, then verifies the registered directory
identity, canonical path and backend authority before sending a command.
An unknown directory is rejected. Reconnect explicitly after a backend
restart. This route is for local authenticated API clients. Browser views
still use their selected workspace and view credentials.

See the [Mac CLI and Edge session check](evidence/20261219-console-workspaces.md)
for an example comparing a completed turn with a failing CTest process.

For explicit connection arguments, use the following commands.
Supply the existing backend token through XMIND_AUTH_TOKEN in the child environment.
Never include it in the arguments or diagnostic logs. These read-only calls accept
an explicit JSON flag and work with redirected stdout.

```sh
xmind --port "$PORT" capabilities --json
xmind --port "$PORT" sessions --json
xmind --port "$PORT" status "$RUN_ID" --json
```

The capabilities response has schema_version 1, backend_api, backend_version,
status, features, json_commands and jsonl_commands. Missing feature fields mean unreported.
Only use a feature when explicitly enabled. The backend version comes from
the info endpoint. Unscoped discovery uses two authenticated reads and starts no inference.
An invalid discovery invocation exits 2 and an access rejection exits 3.
The existing sessions and status commands retain their original response shapes.
Treat any nonzero exit as a failed observation and keep stderr separate.
Check the command lists before invoking additional protocols. The discovery schema
version alone does not imply support for the exec protocol.

When the server supports event replay, `watch.event_types` lists the public
event kinds. `watch.diagnostic_event_types` lists additional kinds available
with `--diagnostics`. The report also gives the watch schema version, page
size and maximum cursor. Older clients can omit the entire `watch` object.

To obtain the same workspace scope used by a submission, supply the directory
before the command.

```sh
xmind --port "$PORT" --workspace "$DIR" capabilities --json
```

On backends advertising the application inbox, scoped discovery verifies
the directory and reads membership. Save `workspace.workspace_id` and
`workspace.workspace_revision` with the intent. A mismatch exits 3 with no
JSON. An absent workspace object gives no assurance about workspace identity.
Recheck the saved scope on reconnect before acting on a queued prompt.

For a backend offering session usage without an application inbox,
scoped discovery returns only `workspace.workspace_id`. This allows
read-only reports to be checked against their workspace. A missing
revision gives no authority to enqueue a prompt.

### Discover slash commands from an application

Check the **scoped** capabilities response for `commands` in `json_commands`.
Pass a session ID from the same backend and workspace.

```sh
xmind --port "$PORT" --workspace "$DIR" commands "$SESSION" --json
```

The version 1 response contains `schema_version`, `workspace`, `session_id`,
`access_mode`, `access_revision` and a `commands` array. Match the workspace
ID and revision against the saved scope. Discard the response if the user
switched sessions or changed access while waiting. Refresh before acting.
Discovery reads metadata only. It grants no permission to run a tool.

Each entry has an `id` without the leading slash, an `action`, an
`available` flag and an ordered `arguments` list. Each argument has a
`name`, `type` (currently `string`), `required` flag and optional `enum`.
Treat catalogue strings as plain text. Hide unavailable entries and disable
actions your host cannot handle. Keep the draft on errors or stale IDs.

| Action | Host behavior |
| --- | --- |
| `open_view` | Open the corresponding view locally. If the host lacks an MCP settings view, explain that limitation. Only offer skill IDs in the fresh enum. Review leaves attachments unchanged. |
| `prepare_draft` | Fill the composer for a server action. Require separate submission and normal backend validation. |
| `submit_workspace_command` | Offer an explicit submit step only in a client that supports native workspace command admission. CLI-only hosts should disable this action until they support that route. |

Never forward an unsupported shortcut to the model as a fallback. Denied
access exits 3. A backend without scoped command support exits 5. Invalid
or inconsistent catalogue data fails without printing a partial menu.

### Queue a follow-up from an application

Check for `enqueue`, `inbox` and `cancel-input` in `json_commands`. Use an
existing session. Pass the workspace as a global option for each invocation.
The following example assumes the caller has saved the receipt fields described
below and supplies one JSON envelope to the second command through stdin.

```sh
xmind --port "$PORT" --workspace "$ROOT" inbox "$SESSION" --json
xmind --port "$PORT" --workspace "$ROOT" enqueue "$SESSION" --stdin --json
xmind --port "$PORT" --workspace "$ROOT" inbox "$SESSION" "$REQUEST" --json
xmind --port "$PORT" --workspace "$ROOT" cancel-input "$SESSION" "$REQUEST" --json
```

The list returns `schema_version: 1`, `session_id`, the current `workspace_id`,
`workspace_revision` and `items`. Persist that scope with a unique request ID
and the exact prompt before submission. For example, a parent might write
the following object and close stdin, substituting its own saved values.

```json
{"request_id":"follow_37","workspace_id":"posix-local-file-v1:42:701","workspace_revision":1,"prompt":"Run the regression tests and summarize failures."}
```

Use 1–128 ASCII letters, digits, underscores or hyphens for IDs, with no leading
hyphen. The UTF-8 envelope is limited to 1 MiB minus 2 KiB. Enqueue accepts
text only. It may start execution when the session becomes idle. Queue support
alone does not establish that a model is configured.

Enqueue, point lookup and cancellation return a single `item`. Check its
`request_id`, saved scope and `state`. If `queued`, inspect the list for
`hold_reason` and offer cancellation. With `provider_key_unavailable`, restore
access to the saved provider key or save it again in Settings. The dispatcher
retries after 5, 10, 20 and then 30 seconds between attempts. Keep the original
request ID. Later prompts wait with `earlier_prompt`. Cancelling the held
prompt allows the next prompt to proceed. If `claimed`, follow its `run_id` with
`watch`. A successful cancellation command reports the observed state.
Only `cancelled` confirms cancellation. A competing dispatch may have claimed
the prompt first. Cancelling a queue item never cancels that run.

If a root turn fails, xMind holds every prompt still queued in that session
when the failure commits. The first affected item reports
`previous_turn_failed`. Later items can show `earlier_prompt` until they
reach the front. Check the failed turn, cancel each affected item and submit
any work still needed under a new ID. A repeated submission with the same
ID retains its hold. The hold survives restart. It applies even to independent
follow-ups, since xMind cannot reliably infer dependencies from prose.
A new prompt queued after the failure waits its turn behind any held items.
Stopping a run and cancelling a queue item retain their existing behavior.

Schema 36 adds the persisted hold flag. Before upgrading, keep a consistent
backup of the database and its matching runtime. A schema 35 runtime cannot
open the upgraded database. To roll back, stop the backend, preserve all newer
records separately, and use the matching pre-upgrade snapshot with the older
runtime. Never reset the database version by hand.

The list includes all pending prompts and recent claims up to 128 items.
Use point lookup for older claims, cancelled items and lost replies.
For a pending input, the lookup evaluates the same holds as the list,
including workspace changes, unavailable provider access and earlier
held inputs. These can change between observations. A hold never confirms
cancellation and a missing hold never confirms dispatch. Only a claimed
receipt supplies a run ID. A lookup reads queue metadata without loading
the prompt or its attachments. Receipts
omit prompt content. Exit 1 indicates a conflict or missing item, 2 invalid
input, 3 denied access or stale scope, 5 an unavailable observation, 7 an
unconfirmed mutation and 8 confirmed queue capacity rejection. On exit 7,
look up the original ID before retrying. Keep the same ID, prompt, session and
saved scope. Never silently move a prompt to the newly selected workspace.

### Submit a turn from an application

Check for `exec` in `capabilities --json` under `jsonl_commands` on the
authenticated backend. Launch the executable with separate arguments.

```sh
xmind --port "$PORT" exec --workspace "$DIR" --stdin --jsonl --protocol 1
```

Write one UTF-8 JSON object to stdin, then close it. Drain stdout and stderr
concurrently. Keep the local backend credential in the child environment.

```json
{"request_id":"turn-8a4259","prompt":"Which file defines the build target?","workspace_revision":1}
```

Generate a unique ID for each intended turn. IDs accept 1 to 128 ASCII letters,
digits, underscores or hyphens. Supply `session_id` to continue an existing
conversation. Omitting it creates a session. Supply the observed positive
`workspace_revision` to reject a stale selection. Otherwise the CLI captures
the current revision before submission. It checks the local directory against
the backend workspace. The limit including whitespace is 1,046,528 bytes.
Unknown or duplicate fields and blank prompts are invalid.

If no provider is selected, the backend rejects a new submission before
creating a session or run. The CLI exits 1 with empty stdout and
`provider_not_configured` on stderr. Select a provider in Settings before
resubmitting. A saved credential that cannot be opened has a separate
`provider_key_unavailable` diagnostic. Neither condition calls for an
automatic retry.

Save the original envelope and workspace before launching. If the transport
loses the admission reply, the CLI looks up the request ID with a read-only
operation. It checks the original workspace, membership revision, requested
session and prompt digest before following an existing run. The CLI sends
the prompt only once. If admission is still unconfirmed, use the read-only
recovery example below first. An exact retry on the same backend database
reads the existing run's events from sequence zero when that run exists.
Keep omitted fields omitted. A different prompt, session or workspace binding
under the same ID conflicts. After receiving a run ID, use watch with the
last processed sequence. Never switch IDs to recover a lost receipt.

Use the watch stream and exit codes below. A submission conflict exits 1,
invalid input exits 2 and a stale local workspace check exits 3. Exit 4
indicates pending approval or input. Review pending operations through an authorized UI
or the commands below and resume observation with watch. Exit 7 means admission could not be confirmed.
Check the backend before retrying. The CLI makes one submission attempt.

Exit 8 means all workers were occupied and the backend confirmed that this
request had no run at the admission check. The backend reserves the request
ID and input digest. Offer an explicit retry with the identical envelope
and workspace. Changing the prompt under that ID conflicts. A generic 503,
a mismatched receipt or a lost connection without a verified receipt leaves
admission unconfirmed.
Older clients can report 7 for a capacity rejection. Never infer a capacity
rejection from a timeout, a missing run or the text of an error.

### Durable parent application

The [host store example](../Tools/application-store-v1.mjs) uses a dedicated
DatabaseSync connection owned by the calling application. It never opens
xMind's database. It was tested with Node 26.12.0. Use a private local path
outside repositories with owner-only file permissions or an equivalent ACL.
The example stores prompts and validated event payloads in plaintext. Apply
your application's encryption and retention policy to this data. Keep the
connection token separate.

```js
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {applicationStore} from './Tools/application-store-v1.mjs';

// Use the schema validator from the Node application example below.
const db = new DatabaseSync(privateHostFile);
db.exec('PRAGMA synchronous=FULL');
const store = applicationStore(db, {backend, caller, workspace, validate});
const connection = {program, port, token};

// Call once per new intent. Keep this ID in the host's task list.
const request_id = randomUUID();
const result = await store.start(connection, {request_id, session_id, prompt});

// Separately, after a restart or approval, reopen the same store and call
// only this function with the ID recorded for that task.
const reconnect = id => store.resume(connection, id);
```

For a queued follow-up, keep the original inbox request ID, session ID and
workspace scope in the calling application's task list before enqueueing.
Use the same four fields even when the original enqueue reply was lost.
The helper performs one point lookup per call. It never enqueues or submits.

```js
const saved = {request_id: queueId, session_id, workspace_id, workspace_revision};
const {item, result} = await store.followQueued(connection, saved);
if (item.state === 'claimed') {
  // Watch events are keyed by the claimed run ID, separate from queueId.
  console.log(item.run_id, result.code, result.terminal);
} else {
  console.log(item.state, item.hold_reason);
}
```

For a queued item, check again later with the same identity. A cancelled
item has no watch. Both return only the item. A missing receipt, stale
workspace revision or conflicting saved identity raises an error. Preserve
the task for reconciliation. Never automatically enqueue on error.
For a claimed item the helper saves the watch identity and follows from
the last committed sequence. Use the same diagnostics and tool receipt
options on reconnect. After a terminal result, `store.resume({}, item.run_id)`
can reopen the result offline. Keep the queue ID for inbox operations.

To observe a turn submitted in Edge, use the run and session IDs from the
selected conversation. An ordinary Edge run uses its run ID as the watch
request ID. For a turn originally submitted through `exec`, use the original
request ID from its receipt. If you only have the session and run IDs
from a mixed session ledger, call `readWatchIdentity` from
`Tools/application-client-v1.mjs` with the scoped connection, a compiled
watch validator and `{session_id, run_id}`. It reads the first public watch
record, checks the session and run, and verifies the request ID against
the run ID or the deterministic v1 admission key. The observer then
detaches without advancing a checkpoint. Use the returned identity
with `store.attach` to replay from zero. This lookup never submits a turn.
Attach once to a new identity in this host store.

```js
const target = {request_id: run_id, run_id, session_id};
const observed = await store.attach(
  {...connection, diagnostics: true, toolReceipts: true}, target
);
// In a fresh process after reopening the same private database
const continued = await store.resume(connection, target.request_id);
```

Attachment accepts only those three IDs. It saves them before opening a
read-only watch. If discovery or streaming fails before the first record,
resume starts at sequence zero for that exact run. After a committed event,
resume starts after its sequence. Approval still requires a separate review
and decision. A saved terminal result can be reopened offline with
`store.resume({}, target.request_id)`. Never call start to reconnect.

When multiple windows share a host database, use a dedicated connection in
each worker process. SQLite waits for short write locks before reporting a
busy database. The store keeps an existing positive SQLite busy timeout or
defaults to 1,000 ms. Pass `busyTimeoutMs` in the store options to select a
different interval, including zero for immediate failure. This wait blocks
the calling thread. Keep synchronous database work off the UI thread.

If storage fails, reopen the same host database and inspect `store.state(id)`.
Only a saved capacity rejection permits `retryBusy`. A lock error by itself
does not establish whether the CLI sent the request. Use `resume` to reconcile
a saved intent or checkpoint.

#### Show progress in a host window

Keep a display cursor per window and request. The CLI checkpoint tracks
what the host saved. A window may still need to render earlier events.
This example assumes one request and a synchronous `renderEvent` that
updates the view by request ID and sequence.

```js
let displayed = 0;
function catchUp() {
  for (;;) {
    const page = store.events(request_id, {after: displayed, limit: 32});
    if (!page.length) return;
    for (const event of page) {
      renderEvent(event);
      displayed = event.seq;
    }
  }
}
// Reopen an existing task, including an already completed offline task.
catchUp();
const outcome = await store.resume({...connection, onCommit: catchUp}, request_id);
catchUp();
```

Pass the same `onCommit` option to `start` for a new task. Each observer
receives a frozen checkpoint after the transaction closes. Concurrent
observers may notify for the same sequence. A slow callback delays that
observer. If it throws, reconnect with `resume` and read from the last
displayed sequence. Closing the window does not cancel the backend run.

`events` works offline in the original caller, backend and workspace scope.
It returns validated records in ascending sequence order after the exclusive
cursor. Sequences may have gaps. The default limit is 32 and the allowed
range is 1–100. An empty page means no more committed records are available
at that moment. Check `state` for the actual outcome. Render event content
as untrusted text and handle approvals through a separate explicit action.

Bind backend and caller to stable trusted profile and principal IDs using
the request ID character set. Verify the connection belongs to that profile
before calling the store. These labels provide local scoping, not authentication.
Use the same absolute workspace path on restart. Keep request IDs unique
across the host database. A duplicate start fails before CLI launch.

For interruption and timeout details, call
`store.start({...connection, diagnostics: true}, input)` or reserve the intent
with `store.reserve(input, {diagnostics: true})` before a read-only recovery.
The default is false. New requests save this choice in the host database in
the same transaction as the envelope. Reconnect with `store.resume(connection, id)`.
The store restores the original mode. A conflicting explicit mode fails
before discovery for an unfinished request. If the backend lacks the required
diagnostic capability, observation stops without advancing the cursor.
Existing requests created before this feature use the caller's supplied
mode, defaulting to false. An offline terminal result needs no connection.
Direct users of `followTurn` must retain and pass the mode themselves.

For a failed turn saved with diagnostics enabled, a parent application can
inspect the last unfinished reply offline. A matching interrupted request
and server restart, or a matching finished request followed by a provider
timeout or Chat stream error, can supply a preview. Treat the result as
untrusted plain text. Keep it separate from completed answers and tool input.

```js
const preview = store.unfinishedReply(request_id);
if (preview) {
  summary.textContent = preview.truncated ? 'Unfinished reply (truncated)' : 'Unfinished reply';
  pre.textContent = preview.text;
}
```

The preview contains at most 16,384 UTF-16 units, the attempt ID, failure
reason and truncation flag. Missing evidence returns undefined. Pending
text and refusals cannot supply a preview. [Mac recovery checks](evidence/20261216-application-unfinished-reply.md)
compare the CLI, a reopened application database and Edge.

For a turn saved with diagnostics enabled, read its usage from the host
database at a committed cursor. This works offline, including after restart.
When the validated terminal record supplies a failure reason, both
`store.usage(request_id)` and the corresponding `store.sessionUsage` turn
include `failure_reason`. A completed provider request can be followed
by a rejected edit, so inspect the turn separately from individual requests.
The field is absent for a failure without a reported reason.
For a cancelled turn, the two offline reports can instead include
`cancellation_reason` when the final watch record confirms a denied operation.

If a provider failure immediately follows a finished request, the offline
request record can include `http_status`, `provider_error_code` and
`retry_at_ms` for HTTP errors, or `protocol_error_code` for stream errors.
A retry time is an absolute Unix timestamp in milliseconds. It does not
schedule another submission. Missing token receipts keep the turn totals
partial. See the [replay and Edge checks](evidence/20261220-provider-request-replay.md).

```js
const snapshot = store.usage(request_id);
const {seq, terminal, requests, totals, recorded_retries, model_ms, model_ms_partial} = snapshot;
function display(key) {
  if (totals[key] == null) return '—';
  return (totals[key + '_partial'] ? '≥' : '') + totals[key];
}
console.log(seq, terminal, requests.length, display('input'), display('output'),
            display('cache'), display('total'), recorded_retries);
console.log(model_ms == null ? '—' : (model_ms_partial ? '≥' : '') + model_ms + ' ms');
```

For a session panel, pass the saved host request IDs for the turns you want
to display. Include completed, failed, cancelled and active turns with at
least one committed diagnostic event. Keep pending submissions separate.

```js
const panel = store.sessionUsage(session_id, request_ids);
console.log(panel.turns.length, panel.request_count, panel.failed_turns,
            panel.cancelled_turns, panel.recorded_retries);
console.log(panel.cache_rate == null ? '—' : (100 * panel.cache_rate).toFixed(1) + '%',
            panel.cache_rate_requests, 'of', panel.request_count);
```

The summary covers only the supplied selection. A host that watches only
some turns should label it accordingly. Each entry in `turns` contains the
request ID, run ID and the same fields as `usage`, pinned to that turn's
committed cursor. Repeated request IDs count once. Two IDs naming the same
run are ambiguous and raise an error. Cross-session selections also fail.

Use the same partial and missing-value rules for the session totals as for
one turn. The cache rate divides summed cache reads by summed input across
requests with complete, consistent pairs. A zero denominator yields null.
See the [Mac replay and controlled checks](evidence/20261217-session-usage.md).

For a complete session, including turns sent from another client, use the
[application client](../Tools/application-client-v1.mjs) with a validator
compiled from the [usage schema](session-usage-v1.schema.json).

```js
const ledger = await readSessionUsage(
  {program, port, token, workspace, signal, validateUsage}, session_id);
console.log(ledger.summary.elapsed_ms, ledger.summary.model_ms);
```

The client checks scoped capabilities, invokes `usage SESSION --json` and
checks the workspace, session and unique run IDs. It recomputes request,
retry, failure and cancellation counts, token sums, cache rates and model
time from the rows. It checks total elapsed time against the individual
turn durations. When timing is present, it also verifies the longest wait
and the paired timing sums. A mismatch rejects the snapshot. Keep the last
verified snapshot and refresh from the backend before displaying new totals.
Use the ledger for wall time. Display local observations as a separate selection
when the backend is unavailable. Adding these two reports double-counts
turns that appear in both.

For per-request dispatch limits, pass `limits: true` alongside
`validateUsage` and use the updated usage schema. The client checks
`features.usage_limits` first and rejects an unsupported request.
Omitting the option keeps the original JSON shape.

For HTTP and stream failure details after a reconnect, check
`features.usage_diagnostics` and use
`xmind --workspace DIR usage SESSION --diagnostics --json` or pass
`diagnostics: true` to `readSessionUsage`. This works with `--limits`
and `--timing`. The default snapshot omits these fields.

- `http_status` is the recorded HTTP error status of the final failed
  request on a turn that ended with `provider_http_error`.
- `provider_error_code` is optional. The CLI accepts the same status and
  code pairs as diagnostic watch. A bare 429 leaves the cause open.
- `retry_at_ms` is an optional absolute Unix time in milliseconds for
  429 or 503. Reopening the session does not reset it or schedule a retry.
  Check earlier effects before submitting work again.
- A failed request with `failure: provider_transport_error` records a connection
  failure immediately after that attempt finished. Missing counts stay
  unavailable. Check earlier operations before repeating a command.
- `protocol_error_code` can identify a known provider stream failure on
  the final failed request of a `provider_protocol_error` turn. For example,
  `chat_stream_error` means the stream reported an error. It does not
  establish a quota failure. A stream may fail after HTTP 200. Use the
  current [usage schema](session-usage-v1.schema.json) when validating
  diagnostic reports. The CLI omits unrecognized codes and provider text.

The feature indicates that the CLI can project recorded fields. Older
backends or histories may lack some or all of them. Absence cannot
establish that a request succeeded or is safe to repeat.

When scoped capabilities include `features.usage_timing`, pass
`timing: true` to `readSessionUsage` or run
`xmind --workspace DIR usage SESSION --timing --json`. Combine with
`--limits` to inspect request budgets. The CLI derives the session and turn
`summary.timing` objects from the same read-only snapshot.

- `paired_requests` counts requests with both elapsed and first-token times
  where the first token arrived within the recorded duration.
- `to_first_token_ms` and `after_first_token_ms` sum those same requests.
  Both are null if no pairs exist. A measured zero is valid. Compare
  `paired_requests` to `summary.requests` before interpreting the split.
- `longest_wait` points to a `run_id`, a one-based `request` in that run
  and `ttft_ms`. It includes measured waits even if elapsed time is still
  unknown. Ties use the first entry in ledger order. Without a valid
  first-token measurement the value is null.

Retries count individually. A cancelled request without a first token can
contribute to model time while remaining outside both parts of the split.
Time after the first token includes transport and processing overhead.

When `features.watch_legacy_receipts` is available, the diagnostic client
requests timing for older direct calls from the saved response matching
the run, owner and attempt. This leaves the original journal intact.
A legacy incomplete-action retry can contain only `rejected_attempt`.
Count the matching retry but leave its detailed error and format unknown.
Older clients that omit the legacy header keep their existing projection.
Already committed offline events retain their original fields. Use
`readSessionUsage` for a current report when an older offline copy lacks
these measurements.

With `--diagnostics` and `features.watch_action_failures`, a terminal
`run.failed` with reason `provider_incomplete_action` can include
`action_error`. The values match those on the retry marker. When the
error is `empty`, an optional `content_state` distinguishes `missing`,
`null`, `empty` and `whitespace`. These are labels, including the string
`"null"`. Missing fields mean the detail is unknown. Preserve the earlier
retry and final failure separately. Neither proves what previous tools did.
Update strict validators to the current watch schema before upgrading
the CLI. The CLI requests these fields using
`X-XMind-Watch-Action-Failures: 1` only with diagnostics. Older executables
omit this header and retain the previous terminal record format.

With diagnostics and `features.watch_rejected_times`, an incomplete-action
retry or failure can report `first_token_ms` and `rejected_attempt`. The
host associates that latency only with the immediately preceding finished
attempt, checks its ID and duration, and preserves any earlier measurement.
Older clients that omit the rejected-times header receive the prior event
projection. Missing latency remains unknown.

With diagnostics and `features.watch_response_times`, the store prefers
the backend's recorded response duration (`elapsed_ms`) and retains a valid
`first_token_ms` on the matching finished attempt. These values use the
same measurement as session usage. When the response duration is absent,
including rejected attempts and older journals, `features.watch_attempt_times`
allows the store to subtract matching backend timestamps. This interval
can include journal overhead. Without either measurement the duration is
unknown. The CLI requests response timing only in diagnostic mode.
`model_ms` sums known durations, including rejected attempts. It excludes
gaps between calls, such as time spent waiting for approval. Show a partial
sum when `model_ms_partial` is true. Never time a replay using `observed_ms`.

A request starts as `running`. A matching finish changes it to `finished`,
which confirms only that the model call ended. An immediate retry marker
changes it to `retried` with `retry_reason` of `incomplete_action`,
`command_evidence` or `read_answer_timeout`. A read retry requires matching
start, finish and rejected attempt IDs. Its compact diagnostic records
`failure` as `provider_timeout`, `timeout_kind` as `idle` or `deadline`,
and `received_output` as false. The retry uses the saved read with tools
disabled. Count these markers with `recorded_retries`. Older
backends may omit them. A matched `incomplete_action` receipt can include
`action_error` and `retry_format` on the rejected request. For example,
`empty` with `json` means xMind requested a JSON retry after an empty
reply. A missing format stays unknown. Check the following attempt and
terminal record to see whether the retry ran and how it ended.

A directly following provider timeout, HTTP error,
protocol error or incomplete action failure marks the request `failed`.
An explicit interruption yields `interrupted`. A terminal run with an open
request leaves that request `unconfirmed`. A cancellation immediately
following the local call finish also leaves the provider outcome
`unconfirmed` while preserving the measured duration. Use the run's terminal event
to determine the overall result.

For a directly following provider timeout, the offline request can include
`timeout_kind`, `phase`, `response_format`, `idle_ms`, `deadline_ms` and
`received_output`. Keep false distinct from missing. Compare these fields
with the request's configured `limits` to understand which timer expired.
The timeout can supply a missing `first_token_ms` when output arrived and
the latency fits the measured duration. The host counts model time once
from the finished attempt. A later timeout separated by a tool event
stays at turn scope. Consult fresh operation outcomes before retrying
work. See the [offline restart check](evidence/20261217-cli-offline-timeout.md).

Replace the previous snapshot on refresh. Each entry in `requests` represents
one started model call, including retries. Its `seq` identifies the start,
and `attempt_id` identifies the provider attempt when available. A missing
request counter or null aggregate means unknown. Zero is a measured count.
A total can be partial even after a terminal event. Refresh on usage and
attempt boundaries or when opening the panel, since each snapshot scans the
turn's saved events. No prompt or backend connection is needed for this read.
The helper rejects unscoped reads, overlapping attempts, arithmetic overflow
and usage events outside a call. Use a current backend for split cache counts.
See [host usage checks](evidence/20261215-cache-accounting.md).

The host commits the envelope before spawning. A crash with no event leaves a
read-only lookup by request ID. If the result has `unconfirmed: true`, show
“Submission unconfirmed” and offer a status check via reconnect. With events,
the last committed row supplies the cursor. Code 4 returns control for user
input. Review the proposed action separately before resuming. A stored terminal
event can be read offline. A storage or transport error should leave the task
available for reconnect. Never call start to repair it.

When the backend needs an initial provider selection, discovery can report
`features.provider_setup_required` while the available commands still
exclude `exec`. The example host saves
`{code: 1, providerError: "provider_not_configured", admitted: false}`
without submitting. If setup changes during admission, the CLI can also
report that reason or `provider_key_unavailable`. The host accepts only an
exact, request-specific diagnostic with exit 1 and no events. It never
forwards raw stderr.

Show Settings and preserve the original prompt. After the user repairs
setup and asks to retry, call `await store.retryProvider(connection, request_id)`.
If discovery still requires setup, the retry throws with
`error.code === "provider_not_configured"` and keeps the saved rejection.
Offline `resume` only reads that result. Concurrent callers share one
claim per rejection. Neither a failed model request nor an unknown
submission outcome authorizes this retry. See the
[Mac and Linux recovery checks](evidence/20261220-provider-retry.md).

For a confirmed capacity rejection the host saves
`{code: 8, busy: true, admitted: false}`. Calling `resume` returns that
saved result offline. A user retry can call
`await store.retryBusy(connection, request_id)` in the original caller
scope. Read-only capability discovery leaves the saved rejection intact.
If discovery fails or the observer detaches during discovery, the user can
still retry. Immediately before launching `exec`, the store atomically claims
the rejection observed when the retry began. Two windows sharing the host
database can discover capabilities concurrently. Only one can use that
receipt, even if a newer rejection arrives while the other is waiting.
After a claim, use read-only recovery unless a new rejection is confirmed.
Keep a single host store for each request.

See the [forced exit and replay check](evidence/20261215-host-store.md).

### Read session usage without replaying chat

For an attached backend, supply the existing owner token in the child environment through `XMIND_AUTH_TOKEN`. Do not pass it on the command line. Check that `json_commands` includes `usage` before requesting a report.

```sh
xmind --port "$PORT" --workspace "$PROJECT" capabilities --json
xmind --port "$PORT" --workspace "$PROJECT" usage "$SESSION" --json
```

Expect one [version 1 JSON record](session-usage-v1.schema.json) on success. Match its workspace and session IDs to the intended conversation. The command reads the authenticated backend's session ledger through `GET /v1/sessions/{id}/usage`. It does not open SQLite, submit prompts, invoke tools or return message text. A failed lookup emits no report. Exit codes are 1 for missing session, 2 for invalid arguments, 3 for denied access and 5 for an unavailable or invalid report. An older backend may lack this command entirely.

With `--diagnostics`, a denied operation that cancels the run produces
`payload.reason` equal to `permission_denied` on the final `run.cancelled`
watch record (exit 130). The corresponding usage turn includes
`cancellation_reason` with the same value. A missing reason leaves the
cause unknown. Ordinary Stop and older runtimes can both omit it.

Failed turns can include `failure_reason`, a public watch diagnostic code.
For example, `repeated_read` means the agent stopped after reading the
same unchanged page or sequence of pages four times. The last model request can still have
succeeded. Check `requests[].failure` separately for provider failures.
Older backends and unknown reasons leave the turn field absent.

For a failed or retried request with `action_error` equal to `empty`,
`response_format` identifies the original empty response (`stream` or
`json`). The optional `retry_format` describes the next attempt. These
can differ. Missing fields mean the corresponding format is unknown.
With `--diagnostics`, the optional `content_state` distinguishes an empty
string (`empty`), omitted field (`missing`), JSON null (`null`) and
whitespace-only string (`whitespace`). The label is omitted when the
original response format or content state is unknown. No response text
is included. Hosts validating diagnostic output should use the updated
[session usage schema](session-usage-v1.schema.json).
An empty reply can still include reported output tokens. Use the reported
usage once per request and keep the rejected attempt in the total.

When scoped capabilities advertise `features.usage_limits`, use
`xmind --port "$PORT" --workspace "$PROJECT" usage "$SESSION" --limits --json`
to include the recorded budgets in each `turns[].requests[].limits`.
All values are positive milliseconds. `run_ms` is the turn budget,
`remaining_ms` is the time left at dispatch, `deadline_ms` is the call
limit, and `idle_ms` is the inactivity limit. `first_output_ms` is optional.
The call limit cannot exceed the remaining time. The first-output limit
cannot exceed the call limit. Missing or inconsistent budgets leave the
object absent. Never substitute another request's values. A timeout may
also carry its own observed limits directly on the request row.

- `summary` covers all recorded turns, including turns with no model request. Each item in `turns` includes its run ID, state, summary and chronological request rows. A running turn can change. Replace a snapshot when refreshing it. Adding successive snapshots double counts usage.
- A request with `status: continued` and `failure: provider_timeout` ended while the model was drafting a file. Check the next request separately. Only an operation receipt can confirm a write. Timeout rows can include the phase, format, deadline, idle limit and whether output arrived. The optional `ttft` is measured in milliseconds. Missing timing or token counts are unknown even if partial output arrived.
- Each aggregate counter includes `value`, `reported` and `partial`. Null means no measurement. Zero is measured. A partial sum is a lower bound. Coverage counts requests except for `elapsed_ms`, which counts turns. Model time sums request durations. Elapsed time includes tool execution and waits.
- An input count includes cached tokens. Never add cache to input. The cache percentage uses only paired, complete counts. A zero denominator gives null. A missing total is derived from input plus output when both exist. A retry row describes the rejected request. Keep its usage even when the retry succeeds.
- In Edge and VS Code, type `/usa` or `/met` and select the suggested command with Tab, Enter or a click. Select **Open** or press Enter again to reveal session metrics. Opening the view again keeps it expanded. These commands run locally without adding a turn.
- In `commands SESSION --json`, both `usage` and `metrics` use `open_view`. The CLI marks them available when the backend advertises session usage. Both map to the single `usage SESSION --json` report.
- For interactive shells, `/usage` or `/metrics` prints a concise summary. When piping chat, the same command emits the JSON snapshot alongside the ordinary chat records. Use the dedicated command for usage-only access.

See [the installed Mac check](evidence/20261216-cli-session-usage.md) and [the test oracle](../Tools/check-session-usage.mjs).

For an idle session, run the following with the local runtime token
provided through `XMIND_AUTH_TOKEN` and the editor test dependencies installed.

```sh
node Tools/check-session-usage.mjs "$XMIND" "$PORT" "$WORKSPACE" "$SESSION" --outcomes
```

The optional flag compares the CLI with the reference application client
for usage and every turn's recorded operations. It prints counts and
exit codes without replaying commands. Both usage and watch allow up to
1,800,000 ms for the turn and its remaining time. Request deadlines,
idle waits and first output waits are capped at 600,000 ms each.

### Node application example

For multiple windows, give each caller its own stable scope and each new turn a
unique request ID. Save the returned session, run and event cursor per turn.
Use the selected turn's identifiers for review and cancellation. The browser
shows a short session ID beside the default CLI session title. Use the full
identifier for commands. The POSIX agent has two workers and permits one
active root per session. Handle a confirmed capacity rejection separately
from unconfirmed admission. Reconcile ambiguous attempts by request ID.

The [two-window exercise](evidence/20261215-two-application-windows.md)
covers denial, cancellation and a separate Edge approval. Its
[read-only checker](../Tools/check-application-windows.mjs) takes the executable,
API port, workspace, Ajv module path and three request IDs in allow, deny,
cancel order. It checks each history and resumes from each saved review.

The [v1 caller](../Tools/application-client-v1.mjs) uses an absolute executable
path, a numeric loopback API port and the local backend token. It discovers
commands before each invocation. Pass a synchronous validator compiled from
[the published schema](watch-v1.schema.json). In this example the host provides
`store` and saves the original envelope before the first submission.

```js
import {followTurn} from './Tools/application-client-v1.mjs';
import {readFile} from 'node:fs/promises';
import Ajv from 'ajv';

const schema = JSON.parse(await readFile('doc/watch-v1.schema.json', 'utf8'));
const options = {
  program, port, token, workspace,
  stopOnInput: true,
  validate: new Ajv({strict: false}).compile(schema),
  commit: (event, checkpoint) => store.saveBoth(event, checkpoint)
};
const result = await followTurn({...options, workspace, input});
// On reconnect, load the last committed checkpoint for this backend and turn.
// Call this separately when observation needs to resume.
const resume = checkpoint => followTurn({...options, checkpoint});
// If the process stopped before the first checkpoint, use only the IDs
// saved before launch. Never pass input to this observation.
const recover = ({request_id, session_id}) =>
  followTurn({...options, recover: {request_id, session_id}});
```

Implement `saveBoth` as one transaction scoped to the authenticated backend,
workspace and caller. Deduplicate by run and sequence. Return a promise that
resolves only when durable. If it rejects, the client stops its own observer
and propagates the error. Reload the previous checkpoint before reconnecting.

Pass an `AbortSignal` as `options.signal` to stop observing. The Node
client requests termination of its own CLI subprocess. If that observer
is still running after one second, the client force-stops it. This also
covers a suspended Linux watcher that cannot respond to the initial
signal. The backend run remains independent. Use the explicit cancel
command to request cancellation of the work. An in-flight `saveBoth`
transaction still needs to settle before the caller can resume safely.

Without a checkpoint, call `recover(savedInput)` on the same authenticated
backend and workspace. Keep the original session ID if one was supplied.
The Node caller derives the v1 lookup key from the original request ID,
then uses workspace-scoped `watch` from sequence zero. The CLI checks the
workspace and the caller validates event identities before committing.
The lookup key alone proves nothing about admission. Check for
`unconfirmed: true` on both initial submission and recovery. The caller sets
it on exit 7 or 5 before the first submission event, and on a recovery
lookup that returns no events. Retain the journal and offer another status
check. If exit 5 follows a committed event, use its checkpoint instead.
A missing event stream can mean that admission is still in progress.
Never interpret it as permission to submit again. If discovery, validation
or a transaction throws, keep the last durable state and surface the error.

Pass an optional `signal` from an AbortController to bound observation.
Aborting stops the local CLI subprocess. The backend can keep running,
including after a submission whose response never arrived. An in-flight
commit must settle before the caller returns. Reload the stored checkpoint
on restart. Use the explicit cancel command only when cancellation is intended.

With `stopOnInput: true`, recovery and resume require
`features.watch_stop_on_input` in discovery. The caller fails before watching
if support is missing. Omit the option for a continuous observer. Initial
submission always stops for required input.

The result contains the CLI exit code, the last checkpoint when available and
the terminal event kind if observed. Exit 4 requires user input. Exit 5 may
leave a resumable stream. Exit 7 requires reconciliation. A watch starting
after a saved terminal event can exit 0 with no new terminal event. Use the
stored result in that case. The example limits a line to 8 Mi UTF-16 code
units and discards raw stderr to avoid forwarding sensitive diagnostics.

### Review and decide a pending operation

Check for both `review` and `decide` in `json_commands`. Take the run ID and
operation ID from the awaiting approval record. Use the same authenticated
backend for both commands.

```sh
xmind --port "$PORT" review "$RUN_ID" "$OP_ID" --json
xmind --port "$PORT" decide "$RUN_ID" "$OP_ID" --stdin --json
```

Review returns one private JSON object. Match the session, workspace ID and
membership revision to the intended project. Show the user the exact tool,
arguments_json, resources and expiry. Treat arguments as untrusted data.
Keep proposals out of telemetry and public streams. Cancel review if a
target cannot be shown safely or the workspace has changed.

After an explicit choice, write a single JSON object of at most 4,096 bytes
to decide and close stdin. Use exactly two fields, `review_id` copied from
the displayed review and `decision` set to `allow` or `deny`. The server binds
the digest to that backend authority, session, run, operation, workspace,
revision, tool, arguments, resources and expiry. Obtain a fresh review after
restart. The authenticated local owner supplies the authority. Clients cannot
supply an actor or grant future permissions through this command.

For a failed restore, use `watch --diagnostics` or `usage --diagnostics`
to distinguish `permission_denied` from `file_version_conflict`. A file
can change between review and execution. A ready receipt alone cannot
confirm a write. Inspect the terminal event and operation before proposing
another change. Update strict diagnostic validators to the current
[watch](watch-v1.schema.json) and [usage](session-usage-v1.schema.json)
schemas. See the [Mac and Linux replay](evidence/20261220-review-conflicts.md).

Exit 0 returns the matching receipt. State `ready` authorizes one attempt.
Watch for actual execution and its outcome. State `denied` rejects it.
Exit 1 means missing, expired, changed or already decided. Exit 2 indicates
invalid input, 3 access denied and 5 an unavailable review. Exit 7 means the
decision could not be confirmed. Inspect the operation and resume watch from
the saved cursor. Never automatically retry an uncertain decision.

### Follow a run from an application

Use this command when jsonl_commands includes watch. The API port printed by
xMind Server is distinct from the browser port. Use the same backend, owner
credential and run ID when reconnecting.

```sh
xmind --port "$PORT" watch "$RUN_ID" --after 0 --jsonl
```

Read UTF-8 lines and stderr concurrently. Save the last sequence only after the
application has processed the entire line. On reconnect replace zero with that
sequence. Gaps are normal since other runs share the journal. The server checks
cursor ownership and reads up to 32 new events per page. A slow pipe stalls
only this observer. Closing it leaves backend work running. Use cancel to stop
the work. An observer never approves a tool or resubmits a prompt.

The native CLI uses a 15-second read timeout for event pages. If a page
stalls halfway through, the CLI exits 5 without emitting its partial data.
Keep the saved cursor and start a new `watch` process after that sequence.
An observation failure alone leaves the run outcome unknown. See the
[stalled page check](evidence/20261215-installed-silent-stream.md#parent-application).

### Return control to a parent application

When discovery advertises `features.watch_stop_on_input`, append
`--stop-on-input` after `--jsonl`. Exit 4 means the run needs input.
Watch checks the current operation before stopping on a replayed approval
request. It also checks outstanding operations once when caught up from a
nonzero cursor. A saved proposal can therefore produce exit 4 with no new
records. A paused run can require other input.

Keep the proposal's operation ID alongside the checkpoint. On exit 4, check
the saved activity and fetch the current review before presenting a decision.
If the proposal arrived during the check and has no saved event yet, read
from the same cursor again. For other input, open the session in xMind.
After the user responds, resume from the last committed cursor. Never infer
consent or repeat a decision from the exit code.

Each [JSONL record](watch-v1.schema.json) contains schema_version 1, run_id, session_id, request_id, seq,
observed_ms, kind and payload. For runs created by exec, request_id retains
the caller's ID on reconnect. Other runs use the run ID.
observed_ms is the local Unix time of observation in milliseconds and changes
on replay. Deduplicate by backend, run ID and sequence. The stream follows one
run. Graph children require separate observation.

| Kind | Payload |
| --- | --- |
| run.queued, run.running, run.paused, run.completed, run.failed, run.cancelled | state |
| budget.model_call.started, budget.model_call.finished | attempt_id when supplied. Diagnostics may include at_ms, the backend Unix timestamp in milliseconds for an identified attempt. |
| model.text, model.refusal | text or a pending marker. Treat streaming text as provisional. |
| model.usage | Provider token counts and details. Missing counts are unknown. |
| tool.started, tool.completed, tool.failed | Available name, activity_id and operation_id. Arguments and raw tool results are excluded. |
| operation.* | Published state change with available operation_id and tool. Check the operation before acting. |
| conversation.assistant | Committed content, elapsed_ms, first_token_ms and usage when supplied |
| progress | Empty object for private or unrecognized events |

### Observe tool outcomes in a parent application

Check for `features.watch_tool_receipts` and the relevant command in
`jsonl_commands`. Append `--tool-receipts` after any diagnostics flag.
Use the updated [watch schema](watch-v1.schema.json) with this option.

```sh
xmind --port "$PORT" exec --workspace "$DIR" --stdin --jsonl --protocol 1 --tool-receipts
xmind --port "$PORT" --workspace "$DIR" watch "$RUN_ID" --after "$SEQ" --jsonl --stop-on-input --diagnostics --tool-receipts
```

A CLI that supports this option checks backend support before submission.
An unavailable feature returns 5 before admission. The Node client accepts
`toolReceipts: true`. The example SQLite host saves the option with the
request and restores it on resume. Omit the flag for the original v1 shape.

To inspect search coverage, check `features.watch_search_coverage` and
append `--tool-receipts --search-coverage` to both exec and watch. In
`followTurn`, set both `toolReceipts` and `searchCoverage` to true, including
on resume. The SQLite example stores only the tool receipt preference.
Older clients can omit the coverage flag to retain their original fields.

For a completed `search_files` call, check `payload.data.truncated` before
interpreting zero matches. A partial search may include `limits` with
reasons such as `time` or `matches`. The receipt gives `matches` and
`scanned_files` and may include `ignored_entries` and `skipped_entries`.
Even a complete search respects ignore rules. Missing coverage means
unknown. Search receipts exclude the query, file paths and source text.

On `tool.completed` and `tool.failed`, read optional `payload.data.elapsed_ms`
and, for run_command or run_validation, optional `payload.data.exit_code`.
These fields depend on the producer. Missing means unknown. Zero is valid.
Tool elapsed time can include the wait for approval and dispatch. A process
receipt measures the command separately. Never treat their difference as
an exact measurement of review time.
No tool arguments, stdout or stderr are added to this receipt. Treat
`operation.succeeded` as an operation result. A process can still return a
nonzero exit code. Keep failed attempts even when the agent later fixes the
code and completes the turn. See the [Mac replay](evidence/20261215-tool-receipts.md).

### Read command exits in the terminal

In human mode the console prints a snapshot on startup, selection, reset and
attachment. It shows the workspace, Git reference, provider and model. Saved
sessions also show access and active root run IDs when available. A new
conversation has no saved access yet. On POSIX the Git label reads only
a regular HEAD under the root's .git directory. Linked worktrees, unsupported
branch characters and unresolved metadata display as unavailable.
Attaching from a fresh console restores the saved model when it matches
the active profile and route. An explicit startup model takes precedence.

In human output, `/watch RUN_ID` identifies the attached run and session.
Use `/history` separately to see the conversation. For each observed
`run_command` or `run_validation` result, the terminal shows the reported
exit code if supplied and the tool interval if available. Tool time can
include approval. A failed tool is marked separately, even with exit 0.
Missing or invalid exit codes are unavailable.

For completed file reads with a matching operation and activity ID, file
digest and valid line counts, the human console reports the line interval.
“More lines available” means the reader explicitly reported more data.
Its absence does not establish that the entire file was read. The console
omits paths and content from this diagnostic. Application JSONL v1 keeps
its existing tool receipt fields.

For a failed provider request, human output shows the HTTP status and guidance
from recognized status and error code pairs. HTTP 429 with
`concurrency_limit_exceeded` means another request must finish before
capacity becomes available. The CLI distinguishes this from
`insufficient_quota` and `rate_limit_exceeded`. An unclassified 429
leaves the cause open. For a 429 or 503 with a valid
recorded retry time, the console shows the original UTC instant including
milliseconds. Reopening the run preserves that time. The console schedules no
retry. Check earlier tool results before submitting another turn. Unknown
failure text and provider response bodies stay out of this diagnostic.

When a provider returns HTTP 200 but reports a failure in the stream,
the console uses recognized diagnostic codes to distinguish quota,
concurrency, rate, authentication, model availability and context limits.
For an incomplete action it distinguishes output truncation, malformed
actions and missing plans. When recorded, the final empty reply is
identified as missing content, null, an empty string or whitespace.
An empty reply can still count toward the provider’s reported output tokens.
Review earlier actions before repeating a failed turn. A replayed retry
notice describes an event in the saved run. Watching it makes no new
model request.

At the end of observation the terminal counts zero, nonzero and unavailable
codes separately. The counts cover the command and validation results seen
by this watcher, including observed children. A cursor excludes earlier
events. No summary means no matching completion events were observed.
The run status still describes the conversation. For authoritative process
termination and reported test counts use `outcomes` below. JSON and JSONL
consumers keep their existing formats.

### Inspect a finished turn from an application

With the [Node host store](../Tools/application-store-v1.mjs), reopen the
original database under the same backend, caller and workspace. Use the
request ID from your task list. The store derives the run and session from
its last committed event.

```js
const saved = await store.resume(connection, request_id);
if (saved.terminal) {
  const usage = store.usage(request_id);
  const snapshot = await store.outcomes(connection, request_id);
  for (const operation of snapshot.operations) {
    // Render by operation_id so a refresh replaces the same row.
    showOperation(operation, usage);
  }
}
```

Usage and the terminal checkpoint remain available offline. Each call to
`outcomes` reads fresh evidence from the backend and checks it against the
saved terminal state. If the lookup fails, keep the saved turn and retry
only the lookup. An unavailable snapshot does not imply zero operations.
The [Node client](../Tools/application-client-v1.mjs) also exports
`readTurnOutcomes` for hosts that manage their own checkpoints.

For each validated runner summary, the Node client derives
`operation.process.test_status` in `readTurnOutcomes` and `store.outcomes`.
The CLI JSON stays unchanged. A successful dispatch can still have a
nonzero exit. Show each attempt in order, including failures before an edit.
See the [repair replay](evidence/20261220-repair-handoff.md).

| First matching condition | Test status |
| --- | --- |
| No validated runner counts | Field absent |
| Operation outcome uncertain | `uncertain` |
| At least one failed test | `failed` |
| At least one cancelled test | `cancelled` |
| Failed operation or nonzero exit | `failed` |
| Zero passed, including a fully skipped suite | `no_tests_run` |
| Some passed, others skipped or todo | `partial` |
| All passed with successful operation and exit zero | `passed` |

After a terminal event or a reconnect, check the scoped capability list for
`outcomes` in `json_commands`. Use the same authenticated backend and workspace
as the original turn. The lookup issues read-only requests and requires a
standalone run. Keep using `watch` for active runs.

```sh
xmind --port "$PORT" --workspace "$DIR" capabilities --json
xmind --port "$PORT" --workspace "$DIR" outcomes "$RUN_ID" --json
```

Exit 0 means the lookup worked. Check the returned `state` separately, then
match `workspace_id`, `session_id` and `run_id` to the saved request. Schema
version 1 returns an `operations` array keyed by `operation_id`. Keep each
attempt and its `tool` and `state`, even if a later attempt succeeded.

* For `run_process`, inspect `process.termination`, `exit_code` and `elapsed_ms`.
  A successful operation can record a failing test command.
  When present, `process.reported_tests` holds `runner` (Vitest, TAP, Node, Rust or CTest),
  `total`, `passed`, `failed`, `skipped` and `todo`. Node and TAP summaries
  also include `cancelled` when positive. Add this count to the other outcomes
  to reconcile the total. A cancelled test can appear in a normally exited
  process. The CLI reads a single recognizable summary from complete
  UTF-8 stdout after process exit.
  Rust uses the default libtest output. Ignored tests count as skipped.
  Filtered tests are excluded. If Cargo runs several test binaries, query
  a single target such as `cargo test --lib` or `cargo test --test NAME`
  for a count. Multiple summaries, benchmark measurements and incomplete
  results leave the count unknown. Check that tests actually ran before
  treating an all-ignored suite as evidence.
  For CTest, disabled cases count as skipped and appear in the total.
  When CTest prints only its project header on stdout and the exact
  no-tests diagnostic on stderr, the CLI reports `total: 0`. This means
  no tests ran, even when the process exited zero. Both streams must be
  complete. Require at least one passing test, no failures or cancellations,
  and a successful exit before reporting a pass. Report skips and todo
  separately. A selection consisting only of skips and todo has no verdict.
  Missing counts mean unknown. The runner can print arbitrary output.
  Keep its counts separate from the observed process exit code and from
  any independent verification. No test names or raw output are copied
  into this field.
* For create, replace and patch operations, `change` identifies an add,
  update, delete or move by folder ID, workspace revision and relative path.
  A move also includes `source_path`. These are historical changes. Inspect the
  current workspace before taking any new action.
* For the isolated `xmind-browser` peer, `state: "succeeded"` means the
  MCP exchange finished. Check `browser_check.passed` separately. A failed
  text expectation returns `{"passed":false,"reason":"expect"}`. Other
  failures omit the reason. A pass requires a matching peer receipt, HTTP
  success, zero page errors and confirmation of the requested interactions.
  This is the peer's report. The projection omits page text, URLs and input.
  See [Mac CLI and Edge comparison](evidence/20261215-cli-outcomes.md#isolated-edge-checks).
* A null or absent receipt means unknown. An uncertain operation remains
  unresolved even when a timeout was recorded. Never replay it automatically.

Exit 1 indicates a missing run, 2 invalid syntax, 3 denied access or scope,
and 5 an unavailable or unsupported snapshot. No command arguments, process
output or file contents are returned. See the [Mac check](evidence/20261215-cli-outcomes.md).

### Opt in to failure diagnostics

First check that `capabilities --json` advertises
`features.watch_diagnostics` and the desired JSONL command. Use the current
[record schema](watch-v1.schema.json). Append `--diagnostics` before any `--tool-receipts` flag on each
invocation. Both commands below are examples for different stages of one task.

```sh
xmind --port "$PORT" exec --workspace "$DIR" --stdin --jsonl --protocol 1 --diagnostics
xmind --port "$PORT" --workspace "$DIR" watch "$RUN_ID" --after "$SEQ" --jsonl --stop-on-input --diagnostics
```

For the Node caller, set `diagnostics: true` on both submission and observation.
For the durable store, include it in the connection object on start and resume.
Keep the same setting for concurrent observers sharing a checkpoint store.
Without it, failed runs still carry only the state and worker diagnostics appear
as progress. The option does not change event sequences, exit codes or permissions.

| Event | Additional information when available |
| --- | --- |
| agent.model_call_limits | The attempt_id with deadline_ms, idle_ms, run_ms, remaining_ms and optional first_output_ms at dispatch. |
| agent.work_plan | A complete run checklist with revision, steps and one-based current position. Intent only. |
| agent.provider_traffic | A sampled body read with attempt_id and original at_ms. A keepalive can produce this event before any answer token. |
| agent.command_evidence_required | xMind rejected a claim about skipping a command and requested a correction. Empty payload. |
| agent.command_report_corrected | xMind added a warning about an unsupported skip claim to the reply. Empty payload. |
| agent.command_repeat_skipped | The previous_operation_id of the original command. No command arguments or output. |
| agent.edit_repeat_skipped | The activity_id of the skipped edit and previous_operation_id of the original write. |
| agent.incomplete_action_retry | The rejected_attempt ID, action_error category and optional retry_format (json or stream). Older records omit the format. |
| budget.model_call.interrupted | The attempt_id, was_started flag and server_restart reason when recorded. Without diagnostics the event appears as progress. |
| run.failed | A recognized reason. HTTP failures may carry status, provider_error_code and retry_at_ms. Stream failures may carry protocol_error_code. Provider timeouts may carry timeout_kind, idle_ms, deadline_ms, elapsed_ms, received_output, phase and response_format. |
| worker.model.provider_error | The worker generation, attempt_id, HTTP status and optional code and retry_at_ms. |
| worker.model.request_timeout | The worker generation, attempt_id and available source and phase. |

For a provider timeout, `phase` identifies the last transport wait when known.
It can be `request_send`, `response_headers` or `response_body`. The latter
can occur before a single complete model event arrives. `response_format`
is `stream` or `json` for the single-document fallback. Update strict validators
to the current schema before requesting diagnostics. Older records can lack
both fields. Keep them unknown and inspect earlier operation receipts
before asking for a read-only verification of any applied change.

For plan updates, check for `agent.work_plan` in `watch.diagnostic_event_types`
and watch with `--diagnostics`. Direct event-page consumers must also send
`X-XMind-Watch-Work-Plans: 1` with `X-XMind-Watch-Diagnostics: 1`.
Save the latest revision alongside the cursor for each run. Replace the
entire list on a higher revision and ignore older revisions. Each record
contains two to eight predefined phases. Highlight `steps[current - 1]`.
A final step cannot prove success. Check the terminal event and tool receipts.
An unsupported backend, an invalid record or a basic watch yields generic
progress at the same cursor. A run can have no plan.

Look for `agent.provider_traffic` in `watch.diagnostic_event_types` before
relying on transport samples. Use the current schema with `--diagnostics`.
Without diagnostics the same cursor carries generic progress. The POSIX
Chat owner samples quiet response bodies at most once per ten seconds.
Missing samples do not establish a disconnect. A sample cannot establish
that the model generated output. Keep the progress and network clocks
separate and use the original timestamp even when replaying.

The optional `sse_comment: true` means that the sampled read contained
only comment bytes and line breaks in the Chat event stream. A comment
can be a keepalive. It does not prove that generation is advancing.
Mixed reads and older records carry no classification. Never interpret
a missing flag as proof of a model token. The event omits the comment
text. Update strict diagnostic validators to the current schema.

The example store's `usage(id).requests` exposes optional `limits`,
`last_provider_data_ms` and `last_provider_comment_ms` on the corresponding request. The human terminal
prints samples relative to the observed start of the matching attempt.
When resuming mid-request without that start it omits relative times.
[Mac CLI and observer verification](evidence/20261216-cli-traffic.md)
covers saved failures, success, and reconnect.

For direct POSIX turns, discover `agent.model_call_limits` under
`watch.diagnostic_event_types`. Use the current schema and `--diagnostics`.
Match each notice to its earlier `budget.model_call.started` by run and
attempt ID. Keep the original sequence when resuming. Older records and
other executors may lack a notice. Leave these limits unknown.

All timing values are milliseconds. `deadline_ms` is the effective call budget
after clipping to `remaining_ms` of the whole `run_ms` budget. The transport
uses `idle_ms` to detect inactivity. Network activity can reset that timer
before an answer token arrives. When present, `first_output_ms` is a separate
cutoff measured from request start. Only model output clears it. Headers and
keepalives do not count. After first output the original `deadline_ms` still
applies from request start. Older records can lack the first-output cutoff.
A retry consumes the same run budget.
These values describe dispatch time. Do not use them to restart a request,
infer that a process stopped or extend an approval. The default stream
reports the notice as progress.

Check `watch.diagnostic_event_types` for the two command recovery notices
before using them. Update strict validators to the current watch schema
before opting into diagnostics. The default stream reports both as progress.
Keep the rejected request's usage when `agent.command_evidence_required`
appears. Count the retry once. A subsequent correction can answer or
propose a failed command that xMind will skip. No new execution is allowed
during this check. A warning alone does not indicate a retry or a skip.
Neither notice exposes the draft, command arguments or output. See the
[replay and metrics check](evidence/20261215-command-replay.md#command-recovery-in-history-and-cli-replay).

When `watch.diagnostic_event_types` includes `agent.edit_repeat_skipped`,
use the current [watch schema](watch-v1.schema.json) and `--diagnostics`.
The notice closes the matching `tool.started` activity at the original
completion cursor. Expect no second completion for that activity. Link
`previous_operation_id` to the original write within this run. Display
“Already applied” and continue from the committed sequence. There is no
new approval, operation or file change. If the original receipt is missing,
leave its outcome unknown. Use the same options on resume.

Default streams and older clients still receive `tool.completed`. That
event ends the tool call. Count actual writes from operation outcomes.
The POSIX guard generates these skips. Discovery describes the ability
to replay them. See the [compatibility checks](evidence/20261215-edit-skip-cli.md).

When `watch.diagnostic_event_types` includes `agent.command_repeat_skipped`,
a host with the current schema can request `--diagnostics` and display
“Skipped duplicate command” next to the original operation. Match
`previous_operation_id` to `operation_id` in the same run. Save the cursor
and keep watching. The skipped proposal adds no execution or approval.
A skip does not establish success. Request tool receipts, correlate the
earlier command by operation ID and display its recorded exit code when
available. If that receipt is unavailable, leave the outcome unknown.
A subsequent `run.failed` with reason `repeated_command` ends the turn.
Without diagnostics, the notice appears as progress. Discovery describes
replay support. The POSIX agent tracks each failed command or validation
profile within the run. An intervening failure or unsuccessful edit does
not erase the receipt. A successful foreground command can permit one
retry of each failed command. A confirmed file creation or edit clears
earlier failures. A new user turn starts fresh. Each retry still goes
through the usual permission checks.

When a POSIX direct-agent turn requires a shared browser, `run.failed`
can carry `browser_tab_unavailable` before the first model request or
`browser_binding_changed` if access disappears or changes on a later step.
Inspect earlier outcomes, confirm the tab in Settings → Browser use and
wait for a new user request. Do not retry on a different tab automatically.
When navigation or search reaches a different origin, expect
`browser_origin_changed` in the failed tool receipt and run reason.
When xMind detects a human verification page it releases the tab and reports
`browser_challenge`. Review the page in a visible browser, complete verification
yourself and select the tab again before starting a new turn.
For a literal search with no readable result links, expect
`browser_results_unavailable`. Inspect the page in a window. A destination
snapshot carrying `"cite":true` can share a matching canonical path. Review
that approval before allowing the snapshot.
Delivery of the MCP response can succeed even when the browser action
fails. Require explicit tab reselection before continuing.
When the shared browser changes during approval, the POSIX direct agent
withdraws the pending operation or unused grant. Expect an operation state
of `cancelled` and a run state of `failed` with `browser_binding_changed`.
Retire the approval control and preserve any earlier completed operations.
An action that already started requires inspection of its own outcome.
The POSIX browser agent also checks that the selected tab is still available
while waiting for approval and before dispatch. A missing target or failed
connection check clears the selection. In Settings, select the intended
tab again, or disconnect and reconnect an offline browser. Other open tabs
do not inherit the old authorization.

Diagnostic watch and session usage can also report `browser_dispatch_blocked`.
This means the last browser action failed its authorization check before
dispatch. Check earlier operations independently. Confirm browser access
before requesting another action. For a generic saved execution failure,
xMind requires an immediately preceding failed browser operation in that
run with a recorded pre-dispatch rejection. This works even when the
observer resumes at the terminal event. The original journal stays intact.
An uncertain outcome cannot establish that the action was prevented.

For browser-only turns, treat pending text events as progress. Display
the checked answer from `conversation.assistant`. A reply received after
the shared browser changes is discarded even if the provider finished.
`browser_evidence_missing` means the model tried to answer without
a current observation. Navigation alone does not verify page contents.
The agent can request evidence once more before failing. Check outcomes
before asking for another action, especially after a click or form entry.

`command_evidence_missing` means an explicit execution request ended with
a recognized execution claim but no command or validation attempt.
Ignore provisional text for that failed turn. Inspect earlier actions before
submitting another request. This check never starts a command from prose.

`read_evidence_missing` means the model ended an explicitly ordered file
inspection without matching the requested sequence. The POSIX direct agent
checks successful reads of a single quoted path, for example
`Read "src/app.ts" at offsets 1, 121, 241.` It checks lists of two to
32 positive offsets, including duplicates, in order. It also recognizes
an explicit `Use read_file on` instruction with a quoted path, offsets
and a comma-separated list after "in this exact order". This check
does not schedule reads. For the requested path, a wrong offset or a
missing or incorrect explicit page limit (for example, `with a limit of
3 lines.` after the path) returns `read_page_mismatch` before execution.
The model may correct its proposal. Three rejections in one turn end it
with `read_evidence_missing`. Failed tool calls cannot satisfy it. Check
Activity for the recorded ranges before continuing. Update strict
watch and session usage validators before consuming this new reason.

`desktop_status_unavailable` means xMind could not check desktop access.
These reasons require `watch --diagnostics` and an updated watch v1 validator.

Update strict watch v1 validators before enabling diagnostics. On a POSIX
direct-agent turn, `run.failed` can carry either of these loop limits.

- `repeated_read` means four consecutive passes returned the same unchanged
  page or sequence of up to four pages. The agent checks the workspace,
  folder, revision, path, offset, page contents and whether more data follows.
  It reads fresh data on each pass. Check the requested paths and ranges
  before continuing.
- `repeated_edit_conflict` means the same replacement failed three times.
  Intervening file inspections do not reset this count. Those proposals
  made no changes. Check earlier operation outcomes separately and choose
  a unique range before retrying.

Without diagnostics, these failures still report the terminal state
`failed` and omit the reason.

The same diagnostic projection covers `execution_budget_exhausted`,
`model_turn_limit`, `context_capacity_exceeded` and `context_unavailable`.
Check the turn reason separately from any individual model request.

For POSIX foreground commands, `process_timeout_uncertain` means the
command exceeded its deadline and xMind retired the process group.
Changes to files or external systems may remain. Keep the operation
quarantined. Review its saved output and inspect the workspace before
acknowledging possible effects. Acknowledgment records a failed operation
and never retries it. The broader `process_effect_uncertain` reason alone
does not establish a timeout or process retirement. Update watch and
session usage v1 validators before consuming the new reason.

A POSIX direct-agent turn can end with `run.failed` and diagnostic reason
`file_version_conflict`. Update strict watch validators before enabling
diagnostics. The edit did not apply and xMind skipped later actions in the
same response. Preserve earlier receipts and inspect the current file before
requesting another edit. Do not retry automatically. A separate reason,
`file_effect_uncertain`, means a write may have started and the result needs
reconciliation. See the [file conflict test](evidence/20261215-edit-conflict.md).

Check `watch.diagnostic_event_types` for `agent.incomplete_action_retry` and update
strict validators before enabling diagnostics. The event means xMind rejected
one incomplete reply and selected a retry. Only a subsequent
`budget.model_call.started` confirms the next request started. Keep watching
the same run. Submitting again could duplicate work. Without diagnostics the
retry notice appears as progress.

An empty stream can retry as `json`. After a tool completes, an empty JSON
response can retry as `stream`. Nonempty rejections such as `invalid_edit`
can retry as `stream`. Read the recorded format for each attempt. Older
events may omit `retry_format`.
Use the [watch schema](watch-v1.schema.json) when validating each event. If the
validator omits `invalid_edit`, the host can stop before saving the retry cursor.

For each run, commit the event and its sequence together. Match
`rejected_attempt` to the earlier `attempt_id`. Keep usage reported by that
attempt even if it failed. Count each request once, including after reconnect.
Do not add the assistant message's copy of the same usage. A missing cache
count stays unknown. A reported zero stays zero.

For applications calculating input totals, update strict validators to the
[current watch schema](watch-v1.schema.json) and enable `--diagnostics`.
Both `model.usage` and the assistant's nested `usage` can then include
`input_tokens_scope: "uncached"`. For these requests, merge cumulative
snapshots by field and add the final uncached input, cache creation and
cache read counts once. If any component is missing, label the sum of known
components as a lower bound. Exclude incomplete pairs from cache hit rates.
For inclusive prompt counts such as CantorServe's, cached tokens already
belong to the input total. Older streams without scope information may be
ambiguous. See the [Edge and CLI checks](evidence/20261215-cache-accounting.md).

An HTTP 200 response can still end with a provider error. For
`provider_protocol_error` or `model_protocol_error`, the optional
`protocol_error_code` identifies a fixed category from the current schema.
Update strict diagnostic validators before using the new field.
Older `chat_provider_error_event` records cannot distinguish a malformed
event from an explicit error. Do not infer quota exhaustion or retry a
command from this code. Check earlier tool receipts first.
See the [stream diagnostic checks](evidence/20261215-stream-diagnostics.md).

An explicit Chat stream error can arrive after HTTP headers and partial
tool arguments. The parser rejects the entire response before dispatch.
These additional diagnostic values depend on an exact string in
`error.code`. Update strict watch validators before enabling diagnostics.

| Stream error code | Watch diagnostic | Recovery |
| --- | --- | --- |
| `insufficient_quota` | `chat_quota_exhausted` | Check the project's available quota. |
| `concurrency_limit_exceeded` | `chat_concurrency_limit` | Wait for another request to finish. |
| `invalid_api_key` | `chat_authentication` | Check the selected provider's saved credential. |
| `model_unavailable` | `chat_model_unavailable` | Check model availability or select another model. |
| `context_length_exceeded` | `chat_context_limit` | Reduce context or select a larger context window. |

Unknown codes remain `chat_stream_error`. Do not infer a more specific
cause from provider text or an earlier attempt. Inspect previous actions
before resubmitting. Any unfinished public reply is for inspection only.

After a backend restart, resume observation from the last committed cursor.
For newly recovered turns, interrupted model attempts precede the terminal
run.failed event. The was_started flag records local dispatch state. It cannot
confirm provider receipt, billing or tool effects. Never automatically submit
the prompt again on this signal.

Use the worker diagnostic only for its own attempt. A failed run alone cannot
establish whether an earlier tool changed a file. Review recorded operations
before deciding to retry. Treat `retry_at_ms` as a provider hint in Unix
milliseconds. It grants no permission to replay work. Missing information
is unknown. An HTTP 429 without a quota code cannot establish exhausted
quota. The projection excludes raw provider error messages and headers.

### Terminal results

Keep the assistant event alongside the terminal state. The terminal event alone
does not certify files or tests. A cursor already on the terminal event produces
no duplicate lines. Exit 0 indicates completion, 130 cancellation and 1 failed
work or an unknown run. Check stderr and the terminal event to distinguish those
outcomes. Exit 2 indicates invalid arguments or an unavailable cursor. Exit 3
means access denied. Exit 5 indicates observation failure.

If the server rejects the initial `--after` value, inspect the saved run
before intentionally reading from zero. The CLI cannot establish whether
that value ever belonged to this run. If a cursor confirmed during this
JSONL watch becomes unavailable, the CLI reports `cursor_unavailable` on
stderr and reads a fresh snapshot of the run and its retained events.
The gap means earlier events may be missing. Consumers that need a complete
audit trail should reconcile the run separately. The CLI checks the run,
session and request IDs again and emits only newer sequence numbers.
An older or repeated event causes an observation failure. A conflict on
the fresh snapshot returns exit 2. No part of this recovery submits work.

The older positional watch command retains its diagnostic output. Use the
explicit JSONL flag for embedding. The extended terminal summary and graph
aggregation in the [release spec](coding-agent-product-readiness.md) remain open.

### Cancel from an application

```sh
xmind --port "$PORT" cancel "$RUN_ID" --json
```

Use an explicit run ID from the selected backend. The client checks the ID and state before sending a cancellation. It sends at most one POST per invocation, skips terminal runs and reads status again after a lost reply. It never follows a change of selection. The unflagged legacy command retains its existing response.

The single JSON object has schema_version 1, run_id, outcome, state, confirmed and status_command. The status_command array contains command arguments for the same executable and connection options. Keep the token out of arguments. A caller should inspect the outcome even after exit 0.

| Outcome | Exit | Meaning |
| --- | --- | --- |
| cancelled | 0 | The backend recorded cancellation. Only this outcome sets confirmed to true. |
| already_terminal | 0 | The run completed or failed before cancellation took effect. Inspect the final state. |
| pending | 0 | The backend acknowledged the request and the run was still active at the status read. Observe status again. |
| unconfirmed | 7 | The outcome could not be reconciled. Inspect status before taking further action. |

A missing or mismatched initial run receipt exits 1 without cancelling anything. Missing target arguments exit 2. Access denial exits 3 and an unreachable initial status endpoint exits 5. No provider request is made. Cancellation does not undo earlier effects or cancel queued follow-ups. Inspect operation outcomes before retrying an interrupted command.

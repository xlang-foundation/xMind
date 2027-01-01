# xMind

xMind is a native agent platform and coding assistant for local projects. The
CLI, webpage and VS Code extension share one C++ backend for agents, tools,
models, sessions, approvals and execution history. Embedded xlang3 runs
compatible Python scripts and pure-Python libraries and performs SQLite I/O.

A coding agent uses the same runtime as a general agent. Start with the normal
agent/tool loop; add skills, named agents or graphs when the task needs them.
Agents and graphs can be authored with YAML/Markdown and trusted custom xlang3
programs through the native authoring API. See the [architecture](doc/architecture.md),
[diagram](doc/architecture.svg) and [documentation index](doc/README.md).

## Current preview

The preserved **0.1.80** installation includes the VS Code
authentication-persistence fix. Its results apply to that preview.
[Installed qualification](doc/evidence/vscode-auth-persistence-0.1.80-20261025.json).

The current delivery goal is reliable browser, VS Code and CLI coding through
the native C++ backend, embedded xlang3 and SQLite. Development now uses
CantorServe for real project exercises and qualification of existing features.
Keep original project tests and failed-run evidence, and verify restoration
without replaying completed effects. A local contract pass alone does not
establish installed or model-backed acceptance.

The [Windows single-server acceptance record](doc/evidence/single-server-acceptance-windows-20261231.md)
tracks the current development build separately. It covers portable startup,
shared workspaces and recovery tests. Installed service recovery, a second
Windows user and platform acceptance on Linux and macOS remain open.

[Working v1 goal and current acceptance](doc/WORKING_V1_GOAL.md),
[validation history](doc/VALIDATION_STATUS.md),
[current endpoint and build evidence](doc/evidence/local-blockers-20261102.json).

## Use in VS Code

1. Install the supplied verified Windows x64 VSIX with **Extensions: Install
   from VSIX**. VS Code 1.140 or newer is required.
2. Open and trust the local project folder, then run **xMind: Open Workspace**.
   xMind uses the opened folder; no `.code-workspace` file or separate server
   launch is required. For several opened roots, select the active root explicitly.
3. The agent sidebar is on the right. Choose the saved provider and a discovered
   model beside the composer. **Settings** can enroll a provider if none is saved.
   Existing configured keys remain on the backend and do not need re-entry.
4. Send a coding task. Inspect file-change proposals and approve the exact edits.
   Configured trusted command profiles can run without a per-command prompt.

Use **xMind: Open Browser View** for the webpage attached to the same workspace
and profile. The local adapter enrolls the browser privately; no server-token
copy is needed. Closing a view leaves backend execution alive.

Machine-level runtime, provider/process YAML and profile-root settings are
documented in the [extension guide](extensions/vscode/README.md). Paths are
not imported from the opened project. After changing trusted runtime/process
configuration, use **xMind: Apply Trusted Runtime Configuration** for a
profile-preserving handoff.

## Start xMind on Windows

Keep the packaged directory intact. Double-click `xmind.exe` to start the
portable server. The launcher exits when the server is ready. Opening it
again reuses the same server. One tray icon serves all workspaces on the
desktop. Choose **Open Web UI** to see the workspace list or **Stop server**
to confirm shutdown for all workspaces.

With the packaged executable on PATH, these commands use that same server.

| Command | Effect |
| --- | --- |
| `xmind serve` | Same startup behavior as double-clicking the executable. |
| `xmind server-status` | Check server readiness, process ID and generation without starting a server. |
| `xmind web` | Open the shared Web UI, starting the portable server if needed. |
| `xmind workspaces` | List accessible workspaces. |
| `xmind cli` | Open an interactive session for the current directory. |

The server can run from a protected runtime copy. A CLI or task worker
may also appear as `xmind.exe` in Task Manager. Use `server-status` to
identify the server. Portable startup never installs a Windows service.
[Single-server guide](doc/single-server.md).

## Use the console

To choose a project explicitly, run

```powershell
xmind --workspace D:\Projects\Example chat
```

New Windows installations normally use
`%LOCALAPPDATA%\XLangFoundation\xMind\p`. Existing stores retain their
locations. A client discovers the running server's store automatically.
For a cold start with a custom root, use the same `--profile-root` as
the editor's `agentflow.profileRoot`. To move databases, use **Settings →
Storage**. [Workspace and storage details](doc/local-profiles.md).
Keep credentials off the command line.

```powershell
xmind --workspace D:\Projects\Example sessions
xmind --workspace D:\Projects\Example profile-info
xmind --workspace D:\Projects\Example workspace init
xmind --workspace D:\Projects\Example workspace add-folder D:\Projects\Shared
xmind --workspace D:\Projects\Example workspace info
```

`workspace init` registers the first folder before group inspection or folder
attachment. Adding a folder attaches it to that workspace; it does not copy or
delete files. Existing runs retain their admitted folder snapshot.
Explicit `--port` is the separate operator-selected backend mode and requires
its authentication configuration. [Console commands](doc/native-interactive-cli.md).

Use `--mcp-config FILE` to import trusted MCP server configuration into a
managed profile. Applying a changed document requires `--upgrade-backend`;
the backend validates saved revisions and retired server IDs before handoff.
VS Code exposes the machine setting `agentflow.mcpConfigPath` and
**xMind: Apply Trusted Runtime Configuration**. [MCP setup](doc/native-mcp.md).

## Browser and development

The webpage uses the same renderer and native command/event contracts. Its top
bar opens Workspace Settings for switching workspaces, creating one from an
existing folder and attaching additional folders. The left pane browses files;
the right sidebar contains the current conversation, activity, approvals and
model selection. [Browser launch and behavior](doc/browser-view.md).

For source builds use Windows x64, a C++20 Visual Studio toolchain, CMake,
Node.js and the supported xlang3 SDK. The guarded build entry point is:

```powershell
.\Tools\agentflow.ps1 -Action Build
```

[Development](doc/DEVELOPMENT.md) covers explicit SDK/library paths, isolated
builds and native runtime packaging. Python commands, tests and pip run with
xlang3; CPython executables and CPython native extensions are not used. Pure
Python libraries from PyPI are allowed. xMind-required native gaps are fixed
in an isolated xlang3 branch.

## Scope and history

xMind OSS runs locally with SQLite, CLI, webpage and VS Code. Generic Local and
Nexus connection profiles belong to the public architecture. Workers execute
locally through standard xlang3 IPC; cross-node execution belongs to later
Cantor Cluster work and is outside this delivery goal. Private
Nexus owns the team server, PostgreSQL, WebRTC and standalone Electron IDE.

OpenCode and LiteLLM are references for workflow and provider research.
xMind implements its own C++ runtime and protocols; compatibility and feature
parity with those projects are not acceptance criteria.

This repository preserves upstream xMind history and its Apache-2.0 license.
The old xlang implementation and Python prototype are recoverable through Git
history and are not part of the current product.

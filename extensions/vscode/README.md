# xMind for VS Code

xMind connects the opened workspace to the local native C++ agent runtime,
with embedded xlang3 and SQLite. Sessions, model selection, tool execution,
approvals and response metrics belong to that shared backend. The extension
renders and controls the same durable runs available to the webpage and CLI.

Saved provider profiles support account model discovery and conversation
continuation with the implemented OpenAI, Claude, Gemini and DeepSeek routes.
The coding loop reads and edits workspace files, runs configured commands,
and supports skills, native MCP tools and owner-registered A2A agents. File
changes retain scoped review; trusted command profiles can run without a
per-command prompt. Python-compatible commands use the paired xlang3 runtime.

[Current source, package and installed acceptance](https://github.com/xlang-foundation/xMind/blob/main/doc/VALIDATION_STATUS.md)
records the exact tested scope. Native contracts, live-provider runs, rendered
browser checks and actual editor activation are tracked separately.

xMind uses a dedicated right-hand secondary sidebar, with Explorer on the left
and the composer and model chooser at the bottom. C++ owns execution,
permissions and SQLite persistence; the extension observes its authenticated
command/event API. VS Code 1.140 or newer is required.

## Opened folders and backend ownership

The macOS and Linux client VSIX connects to a separately running local
xMind server. It always uses external mode and leaves a saved managed
setting intact for other installations. The bundled runtime
and managed setup instructions below apply to the Windows x64 package.

To build a client package from `extensions/vscode`, install the locked
dependencies with `npm ci`, then run the following with a fresh output path
in an existing directory.

```sh
npm run package:external -- darwin-arm64 /path/to/xmind-darwin-arm64.vsix
```

Release builders can append a numeric version such as `0.1.88` to stamp
only the staged package. Without it the builder uses the source version.

The builder accepts `darwin-arm64`, `darwin-x64`, `linux-arm64` and
`linux-x64`. It checks the target and archive contents before writing.
Packaging for a target does not verify execution on that platform.
Install with **Extensions: Install from VSIX** and follow the connection
instructions below. Use the API origin for the opened folder, which can
differ from the browser UI port.

Open a local folder and run **xMind: Open Workspace**. Managed mode uses the
actual VS Code `workspaceFolders` and extension-host environment. A single
folder is selected automatically; no `.code-workspace` file, separate server
launch or manual server-token prompt is required. Managed local execution
currently requires a Windows x64 Node extension host and local file folders.
The official VS Code Server is also supported when its connection authority is
an exact loopback host and port (127.0.0.1, localhost or [::1]). SSH, container,
non-loopback and virtual workspace connections remain unsupported.

On macOS and Linux, start the native xMind server for the same local folder
first. In VS Code user settings set `agentflow.backendMode` to `external` and
`agentflow.backendUrl` to its loopback origin without the UI path. Run
**xMind: Configure Server Token** with the local server token, then
**xMind: Open Workspace**. Keep the CantorServe key in xMind provider settings.
The extension checks the selected folder against the server's canonical path
and filesystem identity. If the folder was replaced, reconnect to the server
for the current folder. Closing the editor leaves that server running.

If your macOS or Linux web host registers several folders with
`--web-workspaces`, use the same API origin for each. Open the registered
folder in VS Code to select its sessions. Switching projects in the
browser leaves the editor attached to its own folder. Older servers that
only expose their primary folder require that folder to be open in VS Code.

VS Code must trust the opened folder before enabling xMind. In Restricted Mode,
VS Code disables this extension; trust only a folder whose contents you intend
to allow the agent to inspect and work with, then run **xMind: Open Workspace**.

A VS Code workspace can contain several folders. The extension retains that
folder set, but Native currently executes against **one active root**. For a
multi-root workspace, choose it explicitly when prompted or use **xMind:
Select Active Workspace Root**. It does not silently treat the first folder as
the whole workspace. The sidebar displays the actual Native backend root.

Managed source now launches a native view adapter that connects through the
shared local workspace profile controller. CLI and editor are intended to
observe one backend and SQLite profile. The editor holds only its view credential;
the native adapter retains backend authentication. Native owns startup and process
recovery. The editor verifies returned workspace authority before admission.

Closing the host closes its adapters and should leave backend work alive.
Selections are scoped to the native workspace/profile, so an adapter port change
does not reset conversation/model choices. Backend ownership remains native.
**xMind: Apply Trusted Runtime Configuration** is the explicit,
confirmation-gated command for a profile-preserving backend upgrade after
trusted settings change; no legacy profile conversion is required.

Native view and shared host/controller contracts cover these ownership rules;
rendered installed-client acceptance is tracked separately.

## Machine configuration and packaging

Configure these in VS Code's **User** settings. Executable, library and provider
paths are read from machine/global settings, never selected-project settings.

| Setting | Behavior |
| --- | --- |
| `agentflow.backendMode` | `managed` by default; `external` explicitly attaches to an existing loopback backend. |
| `agentflow.runtimeDirectory` | Optional absolute directory containing a verified `native-runtime-manifest.json`; otherwise use the extension's bundled runtime. |
| `agentflow.stdlibSource` | Optional trusted pure standard-library source directory for development; otherwise use bundled source. |
| `agentflow.providerConfigPath` | Optional absolute provider YAML path imported by Native. Development Host automatically uses this repository's `.config/providers.yaml`; the extension passes only its path and never searches the opened project. |
| `agentflow.languageServerConfigPath` | Optional absolute trusted native LSP profile YAML path. Development Host automatically uses this repository's `.config/language-servers.yaml` when present; the extension never searches the opened project. |
| `agentflow.processConfigPath` | Optional absolute trusted native process profile YAML path. Development Host automatically uses this repository's `.config/processes.yaml` when present; the extension never searches the opened project. |
| `agentflow.mcpConfigPath` | Optional absolute trusted native MCP server configuration JSON path. Development Host uses this repository's `.config/mcp.json` when present; opened projects are never searched. Native owns validation, persistence and peer launch. |
| `agentflow.workspaceEdits` | Default `true` for newly started managed backends: file creation/edit proposals require native approval before writing. Explicit `false` starts a read-only owner. Existing profiles keep their stored policy until the user applies the setting through **xMind: Apply Trusted Runtime Configuration**, which restarts the same profile and preserves sessions/history. |
| `agentflow.profileRoot` | Optional machine-level profile directory for sharing the same local workspace sessions with the webpage or console. Defaults to `%USERPROFILE%\.xMind\p`; keep custom paths outside every opened workspace. |
| `agentflow.openOnStartup` | Optional machine-level setting that opens the xMind sidebar and connects the active workspace after VS Code starts. Defaults to `false`. |
| `agentflow.backendUrl` | External mode's explicitly configured loopback origin. |

An unset provider path starts Native unconfigured so Settings can enroll a
provider. With a configured path, every new managed backend imports that same
file through Native; the host does not copy keys into arguments, conversations
or workspace state. [Provider setup](https://github.com/xlang-foundation/xMind/blob/main/doc/provider-setup.md).
After changing a trusted runtime, language-server, process, or MCP configuration,
run **xMind: Apply Trusted Runtime Configuration**. It requests a protected
native owner handoff after confirmation; sessions and history persist and
already dispatched work is never replayed.

MCP configuration contents are fingerprinted, so editing the same file also
requires applying the configuration. Clearing the setting keeps already saved
MCP settings. To disable a server reversibly, set its `enabled` field to false
and apply; removing it from the list permanently retires its ID.

External mode requires its actual backend root to match the selected folder.
Unknown workspace metadata, a different root or a changed generation blocks
submission. Configure that server's authentication with **xMind: Configure
Server Token**; external mode never silently falls back to managed mode.

A distribution includes verified native binaries/modules, pure standard-library
source and license notices. For development packaging, stage an already accepted
bundle using `scripts/package-native-runtime.mjs --stage` with explicit source
manifest/digest and standard-library/license inputs. `npm run package` builds
the browser assets and verifies the complete staged Native inventory before
creating a VSIX. There is no unverified executable/PATH discovery fallback.
Install it with **Extensions: Install from VSIX**. No Marketplace publication
is implied. [Build and bundle instructions](https://github.com/xlang-foundation/xMind/blob/main/doc/DEVELOPMENT.md).

## Coding controls and validation scope

The footer offers backend-advertised model IDs and registered workflows.
**Ask About Selection** adds selected code to a draft for review before sending.
Sessions and run details come from the selected backend. History renders
sanitized Markdown/code and actual per-response provider usage/timing; absent
metrics remain unavailable. Human questions, context controls and approvals
retain their native ownership and revision checks. Comparing an edit does not
grant it, and uncertain effects offer no retry.

The command palette also provides **xMind: Show Git Status**, **xMind: Review
Git Diff**, and **xMind: Initialize Git Repository** for the connected VS Code
workspace. The sidebar toolbar's **Workspace Git** menu exposes the same three
guarded commands beside the conversation and terminal controls. Review Git Diff
reads patches from Native, prompts for a base only when the backend cannot
infer one, and opens the selected patch in VS Code's diff language mode. The
menu is covered by source renderer/host tests; packaging and actual installed
VS Code display for this toolbar change remain pending.

The footer displays the backend's actual file policy when Native advertises it:
**File changes require approval** or **Read only: file changes disabled**.
Changing the setting does not enable writing in an already-running owner.

Native file creation, edits, patches and restore use approved operations and
recorded effect receipts. Comparing a proposal leaves the filesystem unchanged.
See [file effects and validation](https://github.com/xlang-foundation/xMind/blob/main/doc/native-file-patch.md)
and [runtime handoff](https://github.com/xlang-foundation/xMind/blob/main/doc/native-runtime-handoff.md).

**Open Browser View** opens a local browser adapter connected to the selected
workspace. The extension enrolls the page's browser session privately; no server
token needs to be copied into the page. Closing that access view does not stop
native execution. [Browser details](https://github.com/xlang-foundation/xMind/blob/main/doc/browser-view.md).

Client tests use labelled synthetic host, process, HTTP and DOM fixtures. Live
and installed results are reported separately from xMind's own coding acceptance.
The persistent window retains VS Code's folder-trust
requirement. [Opened-folder evidence](https://github.com/xlang-foundation/xMind/blob/main/doc/vscode-opened-workspace.md).
Earlier preview and editor evidence belongs to its recorded runtime.
[Validation status](https://github.com/xlang-foundation/xMind/blob/main/doc/VALIDATION_STATUS.md),
[graph/editor history](https://github.com/xlang-foundation/xMind/blob/main/doc/vscode-graph-workflows.md),
[actual diff-host evidence](https://github.com/xlang-foundation/xMind/blob/main/doc/evidence/vscode-native-diff.json).

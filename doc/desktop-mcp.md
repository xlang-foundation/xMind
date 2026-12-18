# Native desktop MCP peer

This experimental stdio peer is separate from the browser controller. The Mac coding backend can request a read-only check through the normal MCP operation approval flow. Installing or running xMind does not grant macOS Accessibility permission.

## Coding agent

Build the Mac `xmind` target and keep the matching `xmind_desktop_mcp` executable beside it. CMake records the peer's SHA-256 at build time. Any change to the installed peer, including signing it after building the backend, requires a matching backend rebuild. Restart the service after installing the pair. Do not place either binary under the control of an untrusted workspace.

With command tools enabled, ask in Edge or the editor to check desktop access using `desktop_use` with action `status`. Review the proposed check. The backend starts a fresh peer for catalogue discovery. Tool execution goes through the workspace journal and permission policy. In Default mode, Deny cancels the turn before tools/call. An approved check reports the peer's permission, whether a target is bound and whether input is enabled. Open Review on the saved action to see those values.

For an optional read-only document check the service owner can set `XMIND_DESKTOP_DOCUMENT` to the absolute path of a permitted fixture in the workspace root before launch. Leave it unset for status only. The configured basename is included in the model's tool description. Do not use private names. For `inspect`, the model must repeat the exact configured basename for approval. An unavailable target or denied permission produces a negative observation. The coding backend always starts the peer with `--agent-readonly`. This separate schema rejects insert, release, unknown fields and target changes. It never issues an input ticket. Stop the service and remove the setting to unbind the target.

See [the Edge and editor validation](evidence/20261216-desktop-approval.md). Only status was exercised live through the model.

## Standalone peer scope

Build the `xmind_desktop_mcp` target. Set its working directory to the authorized workspace root in the trusted launcher. A model cannot choose a new workspace, target app or file through tool arguments. Use only a non-sensitive disposable text fixture. Arguments to a tool can appear in the caller's history.

| Launch arguments | Available actions |
| --- | --- |
| None | `status` checks the peer's Accessibility permission without a prompt. `release` retires the session. |
| `--textedit example.txt` | Adds `inspect` for the existing, focused TextEdit document. The result includes its configured name and whether both disk file and editor are empty. |
| `--textedit example.txt --allow-insert` | Also offers one `insert` attempt on an empty document. This mode remains unqualified for live use. |

The working directory is part of the trust boundary. The launcher must supply a fixed working directory and executable, with no command-line text taken from a model. A target must be an existing, single-link, regular file owned by the current user. Only direct child names ending in .txt with ASCII letters, digits, spaces, dots, underscores and hyphens are allowed. The peer holds the descriptor and compares device and inode on observation. It does not launch TextEdit, switch focus or dismiss dialogs.

## Protocol

Use MCP stdio with version `2025-11-25`, initialize, send the initialized notification, then list tools. The only tool is `desktop_use`. The following arguments are safe for checking startup without a document.

```json
{"action":"status"}
```

Inspecting a writable, empty target issues a random, single-use ticket with a 30-second lifetime. Input requires the exact ticket and between 1 and 4096 bytes of non-sensitive UTF-8 text. No NUL bytes are allowed. The native adapter checks the TextEdit process, focused window, file URL, window bounds, focused text area, zero-length selection and empty editor. It addresses that element directly without using the clipboard, global keys or screenshots. A pending cancellation, disconnect or other pending message at the last check stops input. Use one outstanding request at a time.

A validated editor readback returns `editor_verified` and `save_verified: false`. TextEdit may autosave. Verify the file independently. If the peer reports `input_outcome_uncertain` or disconnects during input, inspect the editor and disk before taking any further action. Never automatically retry. A cancellation cannot undo delivered input. The tool returns no editor text. It cannot grant itself OS permission.

## Locked or unavailable desktop

The native Mac peer checks for a logged-in console session belonging to its
user and checks the screen lock indicator when present. A bound inspection
returns `session_unavailable` if the session is unavailable. Accessibility
permission is separate. A status check that finds input disabled discards
the current ticket. After unlocking or restoring permission, inspect the
document again. If input was already attempted and verification was lost,
check the document manually before proceeding. See the [locked Mac test](evidence/20261218-desktop-lock.md).

## Remaining work

Live focus changes, scaling, safe takeover, saving and reopening have yet to pass with real Accessibility access. Target checks are point-in-time observations. They cannot detect every intervening focus change that returns to the same window. Full desktop integration needs continuous takeover detection, interactive target selection, policy-bound input dispatch and a visible stop control. Windows UI Automation and Linux AT-SPI adapters are still outstanding. See [the release gate](coding-agent-product-readiness.md#r10--computer-use).

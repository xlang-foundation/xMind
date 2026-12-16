# Native desktop MCP peer

This experimental stdio peer is separate from the browser controller. It currently builds on macOS. The normal xMind installation does not launch it or grant Accessibility access. The Mac agent's general MCP execution path still needs approval and configuration integration before this tool can be used through Edge.

## Scope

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

## Remaining work

Live focus changes, scaling, safe takeover, saving and reopening have yet to pass with real Accessibility access. Target checks are point-in-time observations. They cannot detect every intervening focus change that returns to the same window. Full desktop integration needs continuous takeover detection, reviewed target selection, policy-bound tool dispatch and a visible stop control. Windows UI Automation and Linux AT-SPI adapters are still outstanding. See [the release gate](coding-agent-product-readiness.md#r10--computer-use).

# R5 · Reviewing an undo in Activity

The shared web and VS Code renderer names the inverse action and repeats
the quoted path next to the button. Moves show the current path first.
Full Access can apply an undo immediately. The renderer still sends only
the operation ID. Native code decides whether the saved change is eligible.

## Reproduction

Run these from xMind with the editor test dependencies installed.

```sh
node --test --test-name-pattern='completed file operations|restore controls' extensions/vscode/tests/renderer.test.js
ctest --test-dir "$build" -V -R '^native_posix_commands_contract$'
```

Use a configured native build with the CMake and Ninja test paths set.
The renderer test retains a button, clears the operations, then displays
the same operation again. Before the fix the old button sent another
message (two messages observed against one expected). After the fix it
sent none. Two clicks on the current button sent one request. Tests also
cover the four action labels, literal paths, move direction and retry
after a matching error.

The macOS native contract passed in 35.36 seconds. The Linux ARM64
6.12.115-0-virt guest passed commands and application_cli. Both command
runs reported protection against concurrent changes before and during
review. Edge 159.0.4402.72 on macOS opened the Linux guest UI and verified
session, workspace, composer, Activity and Metrics. The inverse controls
were tested in the renderer. This Edge smoke test did not undo a real
file or establish platform support for every patch type.

| Artifact | SHA-256 |
| --- | --- |
| Shared chat.js | 91631276a15521e89e12059b8ce53333e2f0fffa0f4609b7346c454ebeb0c451 |
| Linux commands | d3920c6c337fb353d16365435a55e714b4d50b3f0383d46a8d780b6bce807362 |
| Linux xmind | 3f7fc91cb293442142a758f0a8d417c4f87afe4c4d6e289237a3dc912c071a53 |

All 1,222 browser and editor tests passed with the native ASGI fixture
and staged assets on macOS. After restarting the idle local server, the
served chat.js matched the source byte for byte. Both workspace journals
passed SQLite quick checks and retained the same session, run, message,
operation, credential, inbox and event rows.

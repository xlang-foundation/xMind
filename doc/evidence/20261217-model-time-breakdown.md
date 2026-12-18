# R7 · Locating a slow request in session metrics

## External Edge on macOS arm64

Open the saved conversations below on the local benchmark server, select
Metrics and activate Longest recorded wait. Compare the focused request
to model call finish events, including retries. No prompt submission is
needed. Both sessions still had two runs after navigation.

| Saved CantorServe session | Measured / requests | To first token | After first token | Focused request |
| --- | --- | --- | --- | --- |
| [64592801](20261217-first-output-transport.md) | 1 / 2 | 3m 34.0s | 2.90s | Turn 2, #1, 214.002 s |
| [8c280eb3](20261217-command-source.md) | 5 / 5 | 2m 29.0s | 1m 24.2s | Turn 2, #3, 51.371 s |

The first session had a cancelled call without a first token. Its elapsed
time contributes to model time but neither part of the split. The completed
request took 216904 ms, including 214002 ms before the first token. The
focused request metadata fit the 331 px column.

For the other session, elapsed / first-token pairs in milliseconds were
26725 / 24968, 31707 / 29299, 46180 / 28893, 16099 / 14464 and
112441 / 51371. Direct sums were 148995 ms before and 84157 ms after
first output. The individual turn TTFT sums displayed 54.27s and 1m 34.7s.
Edge showed one retry, 8636 input, 837 output and 0 cached. Selecting the
first session again focused its own request. These are request durations,
not a diagnosis of server queuing or generation speed.

## Automated checks

Run from the checkout with assets matching the current shared renderer.
The initial browser suite had 98 setup failures from missing default assets
and unset embedded runtime paths. The configured repeat passed all 326.
The extension suite passed 799. No skips.

```sh
d="$PWD/.agentflow/macos-web-capability"
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
export XMIND_BROWSER_TEST_RUNTIME="$d/Portable xMind"
export XMIND_BROWSER_TEST_HOST="$d/.native-source-179/build/Native/xmind_browser_asgi_fixture"
node --test views/browser/tests/*.test.cjs
(cd extensions/vscode && node --test tests/*.test.js)
export XMIND_TEST_RENDERER_ROOT="$d/editor-extensions/agentflow-local.agentflow-0.1.132"
node --test extensions/vscode/tests/renderer.test.js
```

The local external darwin-arm64 VSIX 0.1.132 had SHA-256
44027485b9847ee5f55236ea51a348dbac6cc80574fb0a1611395e54dc0902c5.
The isolated VS Code profile installed it with a DEP0169 warning. Installed
chat.js and chat.css matched the served files byte for byte. All 286 installed
renderer tests passed using simulated editor APIs. The later installed UI check is below.
Other operating systems remain unverified for this change.

## Installed editor interaction on macOS

After the automated checks above, opened the installed external client
0.1.132 in the [isolated VS Code profile](20261215-installed-external-vsix.md).
The old one-use FIFO had expired. Stopped the owner preview through Edge,
verified no active runs, pending operations or queued items and restarted
the unchanged benchmark service. Used the existing private bootstrap with
in-memory editor secrets, an inert driver and Tools/open-vscode-ui.cjs.
The bootstrap verified the installed path, external default and actual
Vue workspace. Reapproved the existing cinema command in Edge and counted
1593 displayed entries after reloading the preview.

In the native VS Code window, expand Session metrics and activate Longest
recorded wait in each conversation. The macOS accessibility tree showed
the same two timing splits and coverage values as Edge. The focused target
in 64592801 was #1, Completed, TTFT 3m 34.0s. The selected run stayed
3100de0c. In 8c280eb3, #1 showed Retried at 28.89s and #2 showed Completed
at 14.46s. Focus landed on #3 at 51.37s, retaining selection 67f315c3.
The journal still contained two runs per session. The isolated host exited
0 after the check. This covers actual saved-session navigation on macOS,
not a new model submission or other platforms.

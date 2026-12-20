# Model list retry in the installed editor

## Failures and corrections

The first 0.1.167 installed-file host regression admitted Send while
the saved model catalogue retry was pending. When the retry finished,
the alternate model was missing. Following a newly admitted run retired
the provider lookup along with the previous run's observations.

Version 0.1.168 kept an in-flight saved active lookup during a run
change in the same conversation. All 577 checks passed on Mac, Linux
ARM64 and emulated Linux x64. The real Mac sidebar exposed a separate
failure in an empty database (switch1562). The peer received a second
models request before the first one closed. The host regression
reproduced two reads where one was expected. An earlier test setup
error used a session title that did not match the submitted prompt.

Version 0.1.169 also reuses the startup lookup when the first Send
creates its own session. A normal conversation change still invalidates
pending discovery. The controller regression checks a revision change,
an unsaved credential, explicit discard and a different conversation.

## Actual Mac sidebar

VS Code 1.151.0 ARM64 upgraded the isolated editor profile through
0.1.167, 0.1.168 and 0.1.169. Each installed package matched all 25
files. The normal profile was left alone. The test used the external
client and a separate native handoff runtime in the existing Vue
benchmark, with a temporary SQLite database and controlled TLS peer.

Use the [isolated editor setup](20261215-installed-external-vsix.md)
and [discovery launcher](20261220-send-during-discovery.md). Set
`EDITOR_TEST_VERSION=0.1.169` for the Mac discovery command. The
[editor driver](../../Tools/editor-discovery.mjs) requires an idle
editor-profile, editor-extensions and Visual Studio Code.app in the
private validation area. It uses a test-only driver manifest, a private
FIFO, in-memory extension test secrets, loopback debugging and disabled
workspace trust in that isolated test process. The installed extension
opens the actual sidebar. The driver clicks the webview controls.

Trial switch1565 completed session `4aa8a623c1baabecfc5c12a49db3cf30`.
The first answer arrived while the original lookup was pending. After
the timeout, Retry model list preserved the follow-up draft. The second
answer arrived before the peer released the retry. The new model then
appeared while handoff-test remained selected. The journal contained
two ordered turns, two model calls, zero queued entries and zero operations.
The first run was `1b3936cc11e44e5295e1419943990bbf` and the second
was `e506f402a296422fafd22c1723ee5ba7`. All 36 input checks and both
Git snapshots matched. This proves the editor interaction with scripted
answers. Live inference remains open.

## Package replay

Build with `node extensions/vscode/scripts/package-external.mjs "$target" "$vsix" 0.1.169`.
Verify the Mac installation using `node extensions/vscode/scripts/verify-installed-client.mjs "$vsix" "$sha" "$installed"`.
Run the following from the repository root.

```sh
XMIND_TEST_RENDERER_ROOT="$installed" node --test --test-concurrency=1 \
  extensions/vscode/tests/{extension-host,provider-profile-controller,renderer,queue-cancellation}.test.js
zsh Tools/check-linux-editor.zsh "$d" "$journal" "$kernel" "$arm_archive" "$arm_sha"
zsh Tools/check-linux-editor.zsh "$d" "$journal" "$kernel" "$x64_archive" "$x64_sha" --emulate-x64
```

| Target | VSIX SHA-256 | Trial |
| --- | --- | --- |
| darwin-arm64 | f4c6c6f403caa65d70aebd78d7e538cbeac15bf837bb009f2546ee1c2ab49a72 | editor1564 |
| linux-arm64 | c6fa41a181afc6a0c8b79a01d04f33fc8861c3b76a95edb9259f2480b6ea4884 | editor1566 |
| linux-x64 | 5eca6e83450d1ea30b3b5b3d7a356e663eb2824ae79db6062d71817341c4b73c | editor1567 |

On Mac the host, profile controller and renderer fixtures loaded the
installed code. The separate queue checks used the source client.js,
verified byte-identical to the installed file. Linux ran archive code
with a simulated editor API in an offline ARM64 VM using journal
20261220T051251Z-82022. The x64 Node executable ran under emulation.
Neither Linux check launched a graphical editor or a Linux x64 backend.

All three 0.1.169 package runs passed 578 tests each with no skips or
failures. Guest receipts were editor-linux-20261220T151334Z-23972 and
editor-linux-20261220T151346Z-24084. Both guests returned success and
the VM, input archive and package checksums matched at completion.

## Browser regression

The shared browser and editor suite passed 1,279 tests with no skips
(suites1568). In the [controlled Edge case](20261220-send-during-discovery.md#retry-from-the-composer),
Mac session `6616fc946a6680a83af336e47e8efe50` completed 32 turns.
The p95 click-to-composer-clear time for the 30 measured turns was
70 ms (switch1570). The browser received the second reply before
the catalogue retry response was released.

Linux ARM64 session `ad3abc3fcd7e14eb124b5a873a62544d` passed the
same 32-turn check, including the held retry, with p95 145 ms
(switch1571). Both journals had exactly 32 completed runs and no
queued entries or tool operations. The idle Mac service restarted
on port 56384. Edge connected with Send enabled and the benchmark
selected. The served browser, client, chat and layout scripts matched
the staged files.

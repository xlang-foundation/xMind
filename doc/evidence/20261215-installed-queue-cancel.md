# Queue handoff between installed VS Code and Edge on macOS

## Scope and setup

On macOS 26.7.3 ARM64 with VS Code 1.151.0 and Node 26.12.0,
upgrade the isolated editor profile from xMind 0.1.96 to 0.1.97.
Use the [existing installation procedure](20261215-installed-external-vsix.md)
with the external client packaged from the integrated checkout at
1b23b646 including existing renderer and CSS changes.

```sh
d="$PWD/.agentflow/macos-web-capability"
vsix="$d/xmind-0.1.97-darwin-arm64.vsix"
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" 0.1.97
"$d/Visual Studio Code.app/Contents/Resources/app/bin/code" \
  --user-data-dir "$d/editor-profile" --extensions-dir "$d/editor-extensions" \
  --install-extension "$vsix"
```

The local VSIX SHA-256 was
`009e86b2e7fe12a9204c4e41544e103736de4eabad86f6e402e6b91e04452702`.
All 24 installed files matched the archive excluding installer metadata
in package.json. The installed client.js, webview.js, extension.js,
media/chat.js and media/chat.css matched the working tree byte for byte.
The [previous check](20261215-queue-cancel.md) identifies the shared
runtime, browser hashes, test suite, workspace and first two turns.

Use [the selection observer](../../Tools/vscode-observe-selection.cjs)
as extensionTestsPath and set XMIND_TEST_SESSION to the session below.
Only the test host used disabled workspace trust and temporary secret
storage. The launcher exited before the private pipe writer connected.
After verifying the same isolated host, the writer was restarted and
the existing test bootstrap verified the installed client and workspace.
No second editor session was launched. The driver manifest and pipe
were removed. The observer passed through the installed client's actual
status calls. The sidebar was also inspected through macOS accessibility.

## Live steps

In the existing vue-benchmark session `8a8fe24e585dc00ad64c168e9f2a2f58`,
use Default permissions and CantorServe gpt-oss-120b-4080x2. The installed
sidebar connected directly to the native API on loopback. The CLI provided
an independent observer.

1. Send in VS Code “Without using tools, write five short regression cases for an unsigned decimal CLI, including invalid signs, leading zeros, and overflow. Give an expected outcome for each.”
2. Queue in VS Code “Without using tools, how many set bits are in 511?”
3. After Edge displays that entry, queue in Edge “Without using tools, how many set bits are in 1024? Give one sentence.”
4. Confirm both clients show both entries in order. Cancel the first in
   VS Code. Edge initially displayed both, then removed 511 automatically.
5. Both clients selected the 1024 run without intervention. Open Session
   metrics in the sidebar and Metrics in Edge while it runs. Expand the
   last turn after completion, reload Edge and refresh VS Code history.

CLI inbox lookup of `inbox_1550ef49f95eb0a82e416ed87879986f` showed
cancelled with no run. `inbox_7281a2a0f12541af8b143ae230f791d0` was
claimed once for turn 4. CLI outcomes confirmed both runs completed
without operations. Both clients showed the correct answer of one set
bit for 1024. The cancelled queue entry never became a user message.

| Turn and run | Input | Output | Cached | First token | Model | Turn |
|---|---:|---:|---:|---:|---:|---:|
| 3 · `532af28257c7452aa830607eb822ff73` | 1688 | 219 | 0 | 30306 ms | 61899 ms | 61908 ms |
| 4 · `a9ca55c1ae5d893c06c0547e4ce68798` | 1911 | 31 | 0 | 32095 ms | 32916 ms | 32926 ms |

Both panels showed partial totals of at least 5,193 tokens and cache
coverage for 3 of 4 requests during turn 4. After completion both
displayed 4 turns, 4 requests, zero failed or cancelled turns, zero
retries, 6,639 input, 496 output, 7,135 total and 0 cached. Model time
was 192,534 ms and turn time was 192,577 ms. The expanded last request
showed 32.10s to first token and 32.92s of model time in both clients.
The extension host exited 0. Edge retained the saved session and Send.

## Independent replay

Use the database snapshot after the two rounds. A new reproduction
requires a dedicated session, two rounds and the corresponding session ID.

```sh
db="$d/vue-benchmark.sqlite"
session=8a8fe24e585dc00ad64c168e9f2a2f58
node Tools/check-queue-session.mjs "$db" "$session" 2
node Tools/test-queue-session.mjs "$db" "$session" 2
```

The checker requires this specific no-tools scenario. It compares the
queue, ordered runs, history, model lifecycle events and usage. Seven
in-memory changes were rejected independently. They covered an extra
run, cancelled text in history, a crossed claim, a changed workspace
revision, missing cache data, duplicate dispatch and tool execution.
This test does not establish cancellation after a claim, full release
qualification, a bundled runtime, Windows or Linux behavior.

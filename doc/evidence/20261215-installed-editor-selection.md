# R2 and R11 · Following a CLI run in the installed Mac extension

## Scope

The VS Code sidebar could retain an automatic selection of a completed run
while a CLI turn was active in the same session. Startup and the five-second
catalogue refresh now follow active work. Selecting a run explicitly saves
an inspection marker. Acknowledging a new local queue entry releases it.
Older saved selections without that marker remain valid for idle sessions.

The editor host ran on Apple Silicon using the existing vue-benchmark,
an isolated profile and the native backend shared with Edge. The screen
was locked. The evidence below verifies the installed extension's reads,
reconnection and backend results. It does not establish what the sidebar
rendered or the timing of a visual update.

## Build and regression checks

From xMind use locked dependencies and the existing Mac validation directory.

```sh
d="$PWD/.agentflow/macos-web-capability"
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test extensions/vscode/tests/*.test.js \
  views/browser/tests/{connection,layout,classic-script,responsive-layout,controller,terminal,launcher-build,mcp-authorization-routes,stream-deadline}.test.cjs
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$d/xmind-0.1.96-darwin-arm64.vsix" 0.1.96
```

The first focused attempt left three failing fixtures that assumed automatic
selection meant the user had inspected history. Explicitly selecting the old
run preserved their original assertions. The focused host suite then passed
152 tests. The combined run passed 905 with no skips. See editor-395.log,
editor-396.log and layout-397.log. The integrated workspace included other
renderer changes. The before and after input inventories matched.

The isolated profile upgraded from 0.1.95 to 0.1.96. The VSIX SHA-256 was
`2ea866c487bcd66012e7a1f3cc24073df13009d1144f582947c3e2a0674a69a7`.
All 24 installed entries matched the archive after excluding VS Code's
added manifest metadata. The installed extension.js, webview.js, client.js
and media/chat.js matched the local files byte for byte.

## Live observation

Follow the [isolated installation procedure](20261215-installed-external-vsix.md)
with [the observation bootstrap](../../Tools/vscode-observe-selection.cjs)
as extensionTestsPath. Set XMIND_TEST_SESSION to
`3d0573ef8d9175829290c10f45999d73`. Open this session in the editor.
The bootstrap wraps the installed BackendClient status method and passes
through actual responses. It logs only root ID, state and observation time.
The test profile used in-memory secrets and disabled workspace trust. No
normal editor profile was used.

With the prior cancelled application run selected, use
[followTurn](../../Tools/application-client-v1.mjs) with diagnostics, tool
receipts, workspace revision 1 and request ID `editor_selection_400`.
The session used CantorServe gpt-oss-120b-4080x2.

> Read intervals_test.cpp in this project. What is the random seed, how many random cases are there, and what is the expected result for the two disjoint intervals at the extremes of the integer range? Answer in one sentence. Do not edit files or run commands.

After the first host reads the running ID, exit only that test host.
Reopen the installed extension with a fresh private pipe and ready file
while leaving the backend and original CLI observer running. Do not submit
again. The two local logs are installed-host-399.ready.selection and
installed-host-401.ready.selection. Subtract run.running.started_ms from
each timestamp for run
`app_816db35a21b305d47a59a2983df6c266816eed5e2c7d8b1be61c31be048ba6a5`.

| Observation | Milliseconds from run start |
| --- | ---: |
| Original installed host read running | 590 |
| Reopened host read running | 18,831 |
| Reopened host read completed | 76,289 |

One file read at sequences 41922–41923 preceded one model attempt. The CLI
returned 0 at sequence 41990. The session moved from 18 runs to 19 and
contained one matching user message and one answer. The journal recorded
4,069 input, 102 output and zero cached tokens. Model time was 76,187 ms,
including 66,359 ms until the first token.

The answer matched the source's mt19937 seed 97, loop bound 1,000 and two
unit ranges with expected union length 2. There were no operation rows.
The SHA-256 values were unchanged for intervals_test.cpp
(`ffe1195bb9d09a29f825e0b70776f5bb62deebf85d81b8c91c9db25bbfce6fd3`)
and intervals.hpp
(`262cc1a11815c2bf9986c612abff61999cf7dcc5465ab2beed5cdac85f267974`).
Both isolated hosts were closed and their inert driver manifests retired.

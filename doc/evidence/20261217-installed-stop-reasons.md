# Saved failures across the installed Mac editor, Edge and CLI

## Installed editor

Use the [isolated VS Code setup](20261215-installed-queue-cancel.md)
in the existing Vue benchmark, with the external darwin-arm64 package
from 46ee7f23. Keep the original profile and the previous VSIX.
Run the following from the repository root.

```sh
d="$PWD/.agentflow/macos-web-capability"
vsix="$d/xmind-0.1.117-darwin-arm64.vsix"
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" 0.1.117
"$d/Visual Studio Code.app/Contents/Resources/app/bin/code" \
  --user-data-dir "$d/editor-profile" --extensions-dir "$d/editor-extensions" \
  --install-extension "$vsix"
```

The archive SHA-256 was
7c154af1931a13ca66edd8529a5caeede2cb43b75dfa23fd48c8e31c5291a075.
The installed version list and the extension bootstrap both reported
0.1.117. The five checked files (client.js, extension.js, webview.js,
media/chat.js and media/chat.css) matched the checkout. The extension
test host used a separate inert development manifest, disabled workspace
trust, in-memory secrets, a one-use private pipe and the
[selection observer](../../Tools/vscode-observe-selection.cjs).
The observer confirmed selection of eb3d9bc9a85e48f8a36a400c897ab560
in session 35cbde695d4ab13f929c6fe130eddddf.

Open Session metrics and expand failed turns 3, 9 and 10. The first
inspection timed out. Reconnecting to the same host showed all three
expanded. Refresh history and check the explanations and tables again.

| Turn | Stop | Request evidence | Tokens |
| --- | --- | --- | --- |
| 3 | Empty or incomplete reply | Retried, then failed | 4,148 |
| 9 | Same edit failed three times | Three completed model requests | 15,714 |
| 10 | Same unchanged page read four times | Four completed model requests | 18,896 |

All three persisted. The ten-turn totals, 31 requests, 30 cache receipts
and partial counts matched [Edge and CLI](20261217-edit-stop-watch.md).
The test window closed, the driver manifest was removed from the profile
and the authentication pipe was consumed. Normal first-run trust and
other operating systems remain unverified by this exercise.

## Additional diagnostics

Before the changes the native contract failed at CLI stop reason projection
and the UI contract reached a generic error for a provider HTTP failure
without a status. The updated watch and usage schemas include the actual
agent reasons for exhausted budgets, model turn limits and unavailable or
oversized context. The renderer checks all 46 public codes with zero model
requests and ignores private details. A second test failed for the current
tense of a historical port conflict before saved server messages were split
from live guidance.

```sh
node --test extensions/vscode/tests/*.test.js Native/tests/application_session_usage.test.mjs
cmake --build "$build" --target xmind xmind_posix_commands_contract agentflow_repository_contract
ctest --test-dir "$build" -R '^(native_posix_commands_contract|native_application_cli_contract|xlang_repository_contract)$' --output-on-failure
```

All 748 JavaScript tests and the three CTest targets passed on this Mac.
The local 0.1.118 darwin-arm64 VSIX with the expanded messages had SHA-256
461b29407c20d36378d2e1e9e95f6017a2cc25a9fa80fb33fbac65ac935e530f.
Installation and the five file comparisons passed. The interactive VS Code
check above covers 0.1.117. Edge served the updated shared renderer with
native binary 47907037c277396b89fb0d617f39c06d0a2c16ef707a64665039ffb391c9b36c.
In session 4359707cf1123cf6be73a58f3239e8af, expand turns 35, 699 and
704. They identified missing server ownership, browser checks unavailable
during that turn and a failed browser check respectively. Each showed
zero requests. After the update the cinema site displayed 1,593 entries
and the full-width query Ｂａｉ　Ｆａｎ returned Bai Fan alone.

## Mixed-session replay

The first usage check passed at 767 turns. The replay tool refused the
session because it required Edge-only IDs. The separate watch of the
failed browser check correctly exited 1 with `browser_check_failed`.
The new lookup validates the first public watch record for an application
run, detaches only that observer, then attaches from zero using the
validated request ID. The CLI contract covers wrong session, unrelated
request, missing run and extra submission fields. The contract passed
again after the lookup change. No prompt is used in this lookup.

After restoring the preview the session had 770 turns. Set program,
port and workspace to the running Mac CLI, its authenticated API port
and the existing Vue benchmark. Use the host-provided token in memory.

```sh
session=4359707cf1123cf6be73a58f3239e8af
node Tools/check-session-usage.mjs "$program" "$port" "$workspace" "$session"
node Tools/check-session-watch.mjs "$program" "$port" "$workspace" "$session"
```

Both exited 0. Replay took 59.225 seconds and confirmed an unchanged
snapshot. All 467 application-prefixed turns and 303 other turns were
included. The session contained 107 requests, 22 failed turns, 11
cancellations and 18 retries. Edge, CLI and the 104 stored model.usage
receipts agreed on lower bounds of 461,704 input, 10,565 output, 472,269
total and 33,688 cached tokens. The paired cache rate was 7.3%. Model
time was at least 7,684,826 ms over 106 requests. Total turn time was
9,214,235 ms. A zero-request turn counts toward elapsed time and turns.

Twenty-one failures had public reason codes. The remaining historical
run 31fd0132f44f4b5fbaff3ac889570867 stored only
`agent_execution_failed`. Both usage and watch omitted that generic
internal code. The separate saved browser MCP operation was failed with
`backend_authority_unavailable_before_mcp_dispatch`. Its operation record
provides the evidence that dispatch was prevented. No historical event
was edited. Successful replay here measures agreement between clients,
not success of all the underlying tasks.

## Browser authorization failure on turn 642

In the mixed session above, before the fix, expand turn 642 in Edge
Metrics. It showed 6,294 tokens, elapsed time and one completed model
request with no explanation for the failed turn. The initial repository
regression failed with “Missing recorded browser dispatch rejection”.
The renderer test also lacked a label for the new diagnostic.

The original journal still has `operation.failed` at sequence 89657 and
`run.failed` with `agent_execution_failed` at 89658. The diagnostic
projection checks the immediately preceding event in this run and the
matching failed browser operation, including its pre-dispatch rejection.
No database migration or browser action replay is involved.

```sh
cmake --build "$build" --target agentflow_repository_contract xmind
ctest --test-dir "$build" -R '^(xlang_repository_contract|native_application_cli_contract)$' --output-on-failure
node --test extensions/vscode/tests/*.test.js Native/tests/application_session_usage.test.mjs
node Tools/check-session-usage.mjs "$program" "$port" "$workspace" "$session"
node Tools/check-session-watch.mjs "$program" "$port" "$workspace" "$session"
"$program" --port "$port" --workspace "$workspace" watch 31fd0132f44f4b5fbaff3ac889570867 --after 0 --jsonl --diagnostics
```

Both CTest targets and 748 JavaScript tests passed on Apple Silicon.
Coverage includes cursor boundaries, raw journal preservation, unrelated
tools, unrelated servers, stale evidence and unknown dispatch outcomes.
The upgraded local runtime SHA-256 was
9791da747ffcc6586d6e6392105dba743fa51ebaeda15930598e404c668c5963.
The restart comparison found no missing runs, events, inbox or operation
rows. Stopping and restoring the preview added two local turns.

Both usage and full replay exited 0. Replay took 58.796 seconds. All 22
failed turns now have matching public reasons across the 772-turn session.
The direct diagnostic watch reported `browser_dispatch_blocked` and exited
1 as expected for a failed run. In Edge, expanding turn 642 explained
that xMind could not confirm access and did not send the last browser
action. The request still showed Completed, 6,237 input, 57 output, zero
cached and 1m 43.3s model time. The 107-request totals above were unchanged.
The restored site showed 1,593 entries and full-width Bai Fan matched one.

External darwin-arm64 VSIX 0.1.119 installed in the isolated profile.
SHA-256 was e5ebc29409aba6a1a108071d560794942b66fd6735d4157a67270a8b6627d340.
The five file comparisons passed. This revision was exercised interactively
in Edge, with shared renderer tests and an installation check for VS Code.
The check diagnoses an existing failure and does not exercise a fresh
browser permission revocation on another OS.

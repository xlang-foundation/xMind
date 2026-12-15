# R7 · Confirmed provider failures in request history

On macOS arm64, open CLI session `b0867971` in the existing vue-benchmark workspace in Edge. Expand the failed turn in the transcript and Turn 2 in Metrics. Both views read the same persisted CantorServe turn. No inference was repeated.

| Request | Before | After | Input | Output | Cache | Time |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 1 | Retried | Retried | 1,459 | 41 | 0 | 26.61 s |
| 2 | Unconfirmed | Failed · Incomplete reply | 1,570 | 39 | 0 | 26.96 s |

Run `08805cae1d6b4c27a2efda545b85bb70` recorded the matching attempt finish at sequence 36168 and a provider incomplete action at 36169. The session API kept 53,582 ms elapsed and 3,109 tokens across restart. Both tables showed 53.57 s of model time and unknown first-token times. The catalogue returned to 1,593 records after starting its reviewed server command in Edge.

## Repeatable checks

- Run the native repository contract with embedded xlang3. It checks four recognized reasons, unknown reasons, intervening tools, completed replies, missing fields and suppression of private text. The repository, source and synthetic chat contracts passed.
- Run `node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs`. All 199 tests passed.
- Run `node Native/tests/application_cli_contract.mjs <binary> <modules> <stdlib> <ui> <workspace> <packages> <ajv> <web>` with the matching local SDK. The application contract passed, including lost admissions, checkpoint resume, cancellation, approvals and schema validation.

The incremental local binary had SHA-256 `032614f9ee95575cee20dbf03db47bd76fde549aad56cca47775385600d6ee1b`. The build included existing workspace changes. This check covers the shared renderer and live Edge on this Mac. Installed VS Code, Linux and Windows still need independent verification for this change.

## Installed VS Code sidebar

The initial renderer tests constructed a metrics panel that the editor never created. The revised tests use the production webview. The browser keeps its existing Metrics tab. On Apple Silicon, build the local package with `node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" 0.1.93`. Follow the [isolated editor setup](20261215-installed-external-vsix.md) with the existing Vue benchmark and running server. The archive SHA-256 was `b91bf7c543a9dbeee184fb960104573318f26996de51fa7779dcd29cdcd8ef20`. Installed webview, chat JS and CSS matched the tested files byte for byte. This working tree included unrelated edits.

1. In 0.1.92, open Session metrics. The three-turn comparison contained 3,876 tokens. Eight menu entries all said CLI session, preventing reliable selection by name.
2. Upgrade the isolated profile to 0.1.93. Choose CLI session · b0867971 by its new suffix. Open Session metrics and expand Turn 2. Expand the failed turn in the transcript too. Both views showed the retry, incomplete reply and times recorded above. Refresh history retained the session, both expanded views and totals.
3. Independently sum the stored session message response's turn metrics. Four turns, five requests, one failed turn, one retry, zero cancellations, 7,097 input, 672 output, 7,769 total and zero cached matched VS Code. Model time was 196,645 ms and turn time 204,468 ms. No inference was repeated.

The initial all-tests command had 803 passes and 77 setup failures. Supplying the existing browser assets resolved 59 missing-index failures. The embedded ASGI helper was unavailable for 18 tests across the two excluded files. The final focused command passed 844 tests with zero skips.

```sh
XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui" node --test extensions/vscode/tests/*.test.js views/browser/tests/{connection,layout,classic-script,responsive-layout,controller,terminal,launcher-build,mcp-authorization-routes,stream-deadline}.test.cjs
```

Before and after SHA-256 inventories matched for the browser and extension trees, UI assets, Node and npm at `ffba0451350e5fe68779446d259f763bad79991ac231be9e5fa1f2a0cd6b739c`. Both extension hosts exited 0 on manual close. The waiting test launchers returned 1. VS Code logged a policy-context refusal listing installed MCP servers. This check establishes no MCP result. Linux and Windows still need rendered checks.

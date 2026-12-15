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

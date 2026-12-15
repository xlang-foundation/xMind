# Composer acknowledgements on macOS · 2026-12-15

Scope is the shared WebUI and VS Code composer, the browser controller and the VS Code host. This is partial evidence for R2.

## Reproduction

Run from the repository root with the VS Code development dependencies available.

```sh
node --test extensions/vscode/tests/client.test.js views/browser/tests/controller.test.cjs extensions/vscode/tests/extension-host.test.js views/browser/tests/layout.test.cjs views/browser/tests/classic-script.test.cjs extensions/vscode/tests/renderer.test.js
```

The first pass failed two checks. The VS Code harness compared objects across JavaScript realms, and the model selection fixture switched workflows while its synthetic submission still lacked an acknowledgement. Clone the host message before comparing and explicitly reject the outstanding synthetic request before testing the next workflow. The second pass succeeded with 517 checks, no skips. Local logs are in the existing benchmark parent as `send-tests.log` and `send-tests-2.log`.

The tests exercise repeated clicks and Enter, unrelated errors, stale receipts, input edits, attachment changes, rejection and retry, and acceptance in both hosts. The ticket is local to the composer. It does not provide durable reconciliation after losing a network response or reloading.

## External Edge on this Mac

Use the existing Vue benchmark session at http://127.0.0.1:52337/ui/ with CantorServe. Restart the managed cinema directory through the composer and compare the bytes served at http://127.0.0.1:5173/stars.json with the workspace file. Run `3127e453c2556e5d4479352866ce5853` completed and the files matched.

Double-click Send on a question asking for the URL just started. Immediately type a follow-up asking for its port. Check that the second question remains editable, then press Enter while the first is running. Type an unsent third draft and observe the queue. Compare the selected run IDs with the runtime journal.

| Turn | Run | Answer | Requests | Input | Output | Cached | Elapsed |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 54 | 9e47f79de86946779736b760b847212c | http://127.0.0.1:5173/ | 1 | 5,311 | 17 | 0 | 81.7 s |
| 55 | 25aafaf452880e55d5768bf8ba9f1817 | 5173 | 1 | 5,350 | 23 | 0 | 78.9 s |

The first double-click produced one run. Enter queued the second question as `inbox_b47cc33bedd048beae4392d5ad8f07c2`. The third draft remained unchanged after the follow-up started. Clear only that unsent test text. Both answers matched the live server. Edge returned to Send with an empty composer. The displayed times include model execution and do not establish the 30-sample acknowledgement latency target. Actual VS Code, Linux and Windows runs remain open.

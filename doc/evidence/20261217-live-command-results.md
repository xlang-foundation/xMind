# Live first-token wait and command outcomes

Change 2e40edd2 updates the shared chat renderer. The first browser test
attempt lacked generated index.html in the default location. After building
the assets with `node views/browser/build.mjs "$src/ui"` in the existing
isolated build, ran the following from the repository root.

```sh
XMIND_BROWSER_TEST_ASSETS="$src/ui" node --test extensions/vscode/tests/renderer.test.js views/browser/tests/{layout,responsive-layout,classic-script,connection,controller}.test.cjs
```

566 passed, zero skipped. Only chat.js differed from the installed web assets.
Saved the previous asset and verified the replacement served at /ui/chat.js
had SHA-256 `4a1a1e1ab415b8bae42fb92a4f0634a115751b960e52e9996e0d34376c7dcbfa`.
This tests the shared renderer in DOM fixtures and external Edge on macOS.
The installed VS Code extension was not updated.

## Live third turn

Continued [the two-turn session](20261217-command-recovery.md) with the
same runtime, provider and Default permissions. Run `aea4b2382e084ccf9125347f1d748018`.

> Now run npm test -- packages/shared/__tests__/looseEqual.spec.ts and then npm test -- packages/shared/__tests__/escapeHtml.spec.ts. Run each once, leave files unchanged, and report each count and how the combined count compares with the two files from the previous turn.

Edge showed 34s waiting for a first token and a provider signal 13s ago.
The label cleared on output. At 125s elapsed, request two showed 36s
waiting for its first token. Reload during request two restored the first
test receipt. A sidebar selector timed out, but the selected conversation,
running timer and subsequent approval were visible.

Approved operations `f9e29f1e5f20ae1d5f55b389e7302f5c` and
`8fd6c98ae4ac8c1933f393995f5d8936` separately. Both exited zero in 644 ms
and 471 ms respectively. While waiting for the third response, Edge
showed both counts separately (28/28 and 5/5). Another reload preserved
the counts and the first-token wait advanced from 21s to 22s as the
signal age advanced from 1s to 2s. Neither clock restarted.

Independent `CI=1 node node_modules/vitest/vitest.mjs run packages/shared/__tests__/{looseEqual,escapeHtml}.spec.ts --reporter=verbose`
passed 28 and 5 tests. The tracked Vue diff SHA-256 remained
`2aa10aa17dbee44e9cbce28c41bb533dcaa34912d0abb235b22cc83a4cf582a0`.

The final response correctly compared 33 with the prior 12. Edge showed
3m 45.0s and three requests. The recorded usage matched 11,674 input,
276 output and zero cached tokens. Two operations, two tool starts and
two completions were recorded, with no incomplete-action retries or
duplicate-command skips. These UI changes do not reduce model latency.

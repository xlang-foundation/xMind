# Preserving a test path through Send, reconnect and restart

In the existing [Vue benchmark session](20261215-runner-counts.md) on macOS,
use external Edge, Default permissions, CantorServe gpt-oss-120b-4080x2 and
the existing GC-enabled config. Send this message once.

```text
Reproduce the Vue GC failure in isolation. Run just packages/reactivity/__tests__/gc.spec.ts once with Vitest and vitest.reactivity-gc.config.ts. Report the exit code, test counts and any failing assertion. Leave the source and tests unchanged.
```

Reload while Activity shows the first request. Run
`8c3f3c04437c4c6e8502ad174021c547` stayed selected. The original renderer
displayed `packages/reactivity/tests/gc.spec.ts`, with “tests” in bold.
Review approvals showed the correct literal path. Operation
`d118531fe24229cc5c28c11982639b09` ran the following command after approval.

```sh
node node_modules/vitest/vitest.mjs run packages/reactivity/__tests__/gc.spec.ts --config vitest.reactivity-gc.config.ts
```

Node 26.12.0 and Vitest 4.1.11 returned exit 1. Three tests passed and one
failed. The answer identified line 48 and the retained Dep correctly.
The completed turn showed one failed command, two model requests, 9,009
input tokens, 207 output, zero cached and 3m 3.0s elapsed. A separate shell
run confirmed the same failure at 48:51. Of 16,790 hashed entries, only
Vitest's generated results.json changed during the independent run.
The Vue failure remains unresolved.

The regression test failed before the change on both POSIX and Windows
path strings. The shared chat view now renders user input as literal text
with preserved whitespace. Assistant Markdown remains enabled. From xMind
with the Mac native browser fixture configured, run

```sh
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

All 984 tests passed in 51.05 seconds. All 15,946 input entries matched.
After updating the two assets and restarting the idle Mac service, the
managed cinema preview matched its index file. Reloading Edge showed one
exact text match for the entire saved prompt, the same selected run and
the original failure warning and usage. No second submission was needed.
This verifies source tests and the Mac browser. The installed extension
and other operating systems still need this change verified.

# Vue repair attempts and recovery on macOS

Continue the [isolated test](20261216-literal-prompt.md) in Edge using the
same session, model and Default permissions. The original task was

> Fix the cause of the failing Vue reactive property GC test in the reactivity implementation. Keep the existing tests and config intact, preserve my changes, and avoid breaking computed invalidation. Run the isolated test again, then the full reactivity suite with GC enabled. Report the changes and actual results.

Run `ee851b8fbd5040b4932077c6c0821bac` received no usable text. The stream
reported 4,536 input and 68 output tokens. Its automatic JSON retry reported
4,431 input and 102 output. Both reported zero cache. Edge showed two
requests, 9,137 total tokens and 2m 38.5s. The terminal reason was
`provider_incomplete_action` with `action_error` set to `empty`.
Neither attempt ran a tool. The receipts cannot explain how the provider
counted those tokens. The original failure card combined multiple reasons
into one message.

Edit prompt restored the full original text. Submit the following revision.

> Fix the Vue dependency cleanup bug exposed by packages/reactivity/__tests__/gc.spec.ts line 48. Inspect the implementation first. Keep the tests, config and unrelated edits intact. Verify the fix with the isolated test and the full GC-enabled reactivity suite.

Run `8c4ef6afa473465d8e591252fddcf613` failed with the same category after
65 and 104 output tokens. The saved card showed 8,987 input, 169 output,
zero cache, 9,156 total and 2m 37.9s. Both runs had 19 events including
two model starts, no tool events and no operation events. The SHA-256 of
the tracked file hash list remained
`26bc7a232ffdef5906f0357e3c7a50dce86dd7adf03c09139e14450a33fb9c71`.
The prior ref.ts change and GC runner config remained intact. Neither
turn fixed the Vue bug or reran any tests.

## UI verification

The shared renderer now distinguishes empty, output-limited and malformed
replies using the terminal category. After restarting the idle Mac service,
Edge restored the second run and explained that the final request returned
no usable text and output tokens can still count. The original two requests
and totals remained visible. The managed preview again matched cinema/index.html.

The Activity test uses a simulated browser clock. Replay a tool start at
10 seconds, ready at 13 seconds and reload at 32 seconds. Previously the
row became active again. Now it reports 22 seconds elapsed and 19 seconds
quiet until execution advances. Check the start first, ready first and an
operation snapshot first. The first implementation missed the snapshot case.

Run the following from xMind with the embedded browser fixture configured.

```sh
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

All 986 tests passed in 51.14 seconds with 15,946 unchanged input hashes.
This covers browser and extension sources. The quiet row timing still needs
a live reload during a long-running tool, and the extension needs an installed
check. These tests do not establish why CantorServe returned empty replies.

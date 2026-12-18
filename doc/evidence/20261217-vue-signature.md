# Vue public helper in Edge on macOS

Release check remains open. The first generated edit fails the API check.

Used the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44,
default permissions, CantorServe and gpt-oss-120b-4080x2. Both target files
were clean. Before the task, 88 shared tests passed in seven files and the
incremental no-emit type check passed.

> Add a public isNonEmptyString(value: unknown): boolean helper to @vue/shared in packages/shared/src/general.ts. It should accept only primitive strings with length greater than zero. Add unit tests in packages/shared/__tests__/general.spec.ts and run the shared tests. Leave unrelated files alone.

* Run `e1eee148038940b2a7519060d71b6507` received two empty replies and
  executed no tools. The initial file recognizer missed the source path.
* After the recognizer change, the requested source, web stream, web request
  queue, POSIX command and chat provider contracts passed in an isolated build.
  Run `f56ef6901e8a4cf99ea06a535c6ea6a6` read the first 120 lines of
  general.ts before inference. Edit `9f42b407ee1cc376f4d7baee1c6dcfb4`
  added a predicate returning `val is string`.

The independently rebuilt production CommonJS package passed 17 runtime
cases. Check the generated shared.d.ts with a strict TypeScript consumer
using NodeNext resolution and this example.

```ts
import { isNonEmptyString } from './packages/shared'
function demo(x: string | number) {
  if (!isNonEmptyString(x)) x.toFixed(2)
}
demo('')
```

Expected TS2339. The first declaration allowed this with zero diagnostics,
although the empty string reaches the call and raises TypeError. A plain
boolean return preserves the possibility of a string on the false branch.

## First turn outcome

After the edit, create_file on the existing general.spec.ts failed with
`target_exists` (activity `9c81739e1a3a741fe79928b1b3adec30`). The
subsequent reply and its retry were empty. Edge showed the saved edit,
five requests, 17,190 input tokens, 586 output tokens, 0 cached tokens
and 5m 45.6s. The agent neither added tests nor ran them in this turn.

## Isolated adapter checks

Commit 7a9e3500 adds a reminder about explicit signatures and replaces
a rejected create example with a failure summary in the outgoing prompt.
The original journal remains intact. The first test addressed the wrong
message because a prior unanswered turn inserted a status row. After
selecting the proposal adjacent to the result, the requested source,
web stream, web request queue, POSIX command and chat provider contracts
passed in 23.42s on macOS. This checks prompt construction only.

## Assisted follow-up in the same conversation

> Update packages/shared/src/general.ts so isNonEmptyString returns plain boolean as requested. The false branch can still contain an empty string. Add tests in the existing packages/shared/__tests__/general.spec.ts for empty strings, whitespace and non-strings. Run the shared tests.

Run `850b995a43de44adac0b3bf5460a41fe` read the source, received two
empty replies and changed nothing. Edge showed 7,202 input tokens, 263
output tokens, 0 cached and 2m 16.8s elapsed.

The upgraded macOS binary SHA-256 was
`b43d2c6e0b1b68b05e27fcd291b856ef1f8af716ba4d9d4656b7e9fd55e81331`.
The backup passed integrity checking. All 1,907 runs, 8,261 messages,
113,710 events, 1,092 operations and 123 inbox records matched after
restart. The managed preview returned HTTP 200 and Edge rendered 1,593
entries on reload. Repeated the follow-up in run
`4c143f644e6e4ef9903e84e6d772004e`. This request spells out the return
type in prose, so it does not test the explicit signature reminder.

The repeated prose follow-up failed without writes after two empty
responses (7,002 input, 314 output, 0 cached, 2m 17.9s). The stream
and document empty events both require a normal stop in the adapter.
The reason for the missing output is unknown.

## Explicit signature repair

> Fix packages/shared/src/general.ts to match the requested isNonEmptyString(value: unknown): boolean signature. Preserve the runtime behavior. Then finish the missing tests in packages/shared/__tests__/general.spec.ts and run the shared suite.

In run `dcd8ce4b0d204d2585420a906154f0a1`, the first stream was empty.
The document retry proposed a one-line change. Edge approval
`0fab05c32cdd4702ee8d77a8840fce17` changed the return annotation to
boolean. This was an assisted repair. The prompt and history changed,
so the result does not isolate the effect of the adapter change.

Independent checks after the repair, before new tests, passed 17 production
assertions, 88 shared tests and the incremental no-emit type check. Rebuilt
the CommonJS package with `node scripts/build.js shared --formats cjs,esm-bundler`,
emitted declarations with `node node_modules/typescript/bin/tsc -p tsconfig.build.json --noCheck`
and bundled them with `TARGETS=shared node node_modules/rollup/dist/bin/rollup -c rollup.dts.config.js`.
Verified the CommonJS output and declaration only. The negative consumer now
gets TS2339. The unrelated tracked diff still hashed to
`982e919886c03a468fd01e3f73c22fd84121eb99756f6377541211c9fd1f3536`.

The turn then failed with two empty replies. Edge preserved the edit
and identified it in the failure panel. The 88 tests above were run by
the independent reviewer. The agent had not added or executed any tests.

## Test insertion

> Update packages/shared/__tests__/general.spec.ts with tests for isNonEmptyString through the public import. Cover empty strings, whitespace, ordinary strings, non-strings and boxed strings. Keep existing tests and run the shared suite.

Run `7540782d84d54a2b949a409735672004` read the existing test, failed
with too many matches, reread it, then failed with too few and too many
matches. Empty replies ended the run after eight requests, 29,871 input
tokens, 1,554 output tokens, 0 cached tokens and 10m 16.9s. No write
occurred. The next read confirmed all 51 original lines with SHA-256
`a21dabee6993360b9607127cb6edbc8a3895fc9b8df31034401251324f90014b`.

The isolated adapter now offers a focused edit for Update, Change and
Edit after a matching read of a named JS or TS source, including JSX,
TSX, MJS and CJS. Mismatched paths keep the general tools. The same five
focused contracts passed in 23.52s. This change was not in the live
runtime for the next assisted request.

## Assisted insertion and failing test

> Fix packages/shared/__tests__/general.spec.ts by adding isNonEmptyString to the existing import and putting the new tests directly below that import, before the existing suite. Cover empty, whitespace, ordinary, boxed and non-string values. Keep the existing tests unchanged and run the shared suite.

Run `8467be732f084f12a633ef6946dee189` rejected the first draft with
`edit_multiple`. Approved proposal `564f04a316811ac9a900316b12985da2`
added one test with eight assertions. It expected three spaces to fail.
That contradicts the length rule. The independent command
`node node_modules/vitest/vitest.mjs run packages/shared` and the
agent's Edge-approved `npm test -- shared` (operation
`fbc2e84a4914faf46a6ac24539237b14`) both exited 1 with 88 passing
and a failure at general.spec.ts line 5.

xMind then proposed trimming the input. Denied operation
`6b32d870f6572ad33c37d2bf9e499289` in Edge because it contradicted
the original length requirement. The turn became cancelled. The source
SHA-256 remained `dbcb9fe1aa82f183aabfa148cf5a9604e5dc6fc38a4228350640e7273946f3fb`.

The isolated adapter now asks the model to compare assertions and code
against requirements after a failed command on a test task. Matching
receipt, wrong call ID and zero exit checks passed on both formats.
The five focused macOS contracts passed in 23.37s. Live efficacy is open.

## Assisted test correction

> Fix packages/shared/__tests__/general.spec.ts so the whitespace-only case expects true. A string of three spaces has length 3. Keep all other assertions and the implementation unchanged. Rerun npm test -- shared and report the result.

In run `73c116fba1464e688e0086931b7c9eb0`, Edge approval
`e440de3b49ca92216c1054e50d6dfdf9` changed only the line 5 expectation.
Reversing that substitution in memory reproduced the failed test file hash
`5ed2343de997a0ed8b5f408ec14875387036cdea8cac435f425dc7e40c638808`.
The original suite after the import remained byte-identical. The final
test file SHA-256 was
`df0f5f3cd19114a0367ccca2a044ae3e7491caf393bbe94506d1798bca8509f7`.

xMind reran `npm test -- shared` via Edge approval
`cfaa391d054d493cf03f599a5f504687`. Both the live status and the
Activity panel reported 89 tests, 89 passed, 0 failed, exit 0.
The saved process receipt contained 89 passed. Independent Vitest
execution passed 89 tests across seven files. The project no-emit
check, CommonJS rebuild, declaration check, negative consumer and
17 production assertions passed. The source and unrelated tracked
diff hashes were unchanged. This qualifies only an assisted result.

The run completed. Edge showed two recorded actions and seven test
files passing. The final turn used three CantorServe requests, 13,032
input tokens, 186 output tokens, 0 cached tokens and 4m 31.7s elapsed.

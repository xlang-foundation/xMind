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

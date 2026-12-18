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

# Unavailable build tool in a verification turn

Use the [same package verification prompt and Mac session](20261219-package-build-discovery.md)
with Default access, CantorServe gpt-oss-120b-4080x2, 30 minutes and
headless external Edge 159.0.4402.55. Preserve the earlier failed run
`98efc79cfb79467ca6325002d776bbd8`. Its pnpm invocation never started
and the model received only validation_unavailable.

The updated POSIX resolver distinguishes a bare executable missing from
its trusted search from invalid paths and later launch failures. The
provider uses a paired no-launch receipt and matching earlier root
manifest page to request an alternative proposal. It cannot install a
tool or authorize a proposal through this projection. Generic errors,
stale tool IDs, denials, cancellations and ambiguous outcomes do not
select this retry path. The model still chooses its action.

The provider test failed before the fix at “Missing executable lost
manifest recovery”. Check the isolated build with

```sh
cmake --build "$build" --target agentflow_chat_provider_contract xmind_posix_commands_contract xmind -j 4
ctest --test-dir "$build" -R '^native_(chat_provider|posix_commands)_contract$' --output-on-failure
ctest --test-dir "$build" --output-on-failure
```

The two focused cases passed in 24.62 s. Build SHA-256
`27113662e999b4457337cbfea6b51fe781f65bfdeeb85b04a4f44f4b07d0c74f`.
Restart the idle private runtime and send once through Edge.
Run `b87bb26271de4c44b1c35488cf26d067` began at 129968. Preserve
the 17 existing generated files before reviewing a build because an
unfiltered Vue build removes dist directories.

## Live recovery

All 58 native tests passed in 91.01 s. xMind read package.json and
selected pnpm run build. Session message 9336 reported
`executable_unavailable`. With no extra user prompt, the model proposed
`npm run build` in the same workspace. Confirm the workspace identity,
root script `node scripts/build.js` and absence of prebuild/postbuild,
then choose Review pending action and Allow command in Edge. Operation
`62bd3d4529def376d9fd3cd380f594d7` succeeded at 130055 with exit 0.
The three request usage pairs were 441/84, 1940/34 and 1985/56.
The build left 62 files across package dist directories and zero
declaration files. The production shared CJS file SHA-256 was
`5fedf1931d3a51adc604d814382d8ae65d8d7b31ac7f57c4836507b76dfa0065`.

Repeat the [110 consumer assertions](20261219-edge-replayed-wait.md)
from packages/runtime-core using Node with the production condition.
All passed against the new shared.cjs.prod.js. The tracked Vue diff
SHA-256 remained
`d3c6c890b00129a33205f7a468f462ad3685b97a83e4cbcc6b4d0e350956f597`.

The next model requests were empty (4284/45 and 4198/46). Event
130082 recorded a failed turn, even though the command succeeded.
After reload, Edge showed a failed turn, five requests, 12,848 input,
265 output and zero cached tokens in 4m 18.5s.

## Declaration check

Use an in-memory .mts consumer under packages/runtime-core, TypeScript
strict mode, noEmit, NodeNext module and resolution, target ES2022 and
types set to an empty list. Require that the compiler loaded the real
packages/shared/dist/shared.d.ts. After npm run build this produced
TS7016 and TS2578.

```ts
import { isBinaryString } from '@vue/shared'
const x: boolean = isBinaryString('101')
const y: boolean = isBinaryString('101', 3)
// @ts-expect-error strings are invalid widths
isBinaryString('101', '3')
```

Continue through the same Edge conversation in a new browser context,
run `da508f00785f45acade075a236849642`. This is assisted recovery.

> Regenerate the missing declaration files using npm run build-dts. Check the generated declaration for isBinaryString in packages/shared/dist/shared.d.ts and tell me whether the width parameter is optional. No source changes.

This follow-up failed at 130108 after two empty replies (4098/45 and
3963/45) and no command. Send a shorter request in the same session,
run `5cd69be3c03f47489d95cbe2f717e8fe`.

> Run npm run build-dts once and report the exit code. No source changes.

The model proposed exactly the requested command. Verify the script
and workspace, then approve in Edge. Operation
`f7b252da14ea5b9c16f24f7d0d096dc5` exited 0 at 130136. It ran
`tsc -p tsconfig.build.json --noCheck && rollup -c rollup.dts.config.js`.
The packages now contained 74 dist files including 12 declarations.
The regenerated shared.d.ts SHA-256 was
`c4c5107bc9046092bb8e46cf170811b55d84f92b02abed4a6d9aecd4e6df5a5a`.
The declaration has exactWidth?: number. The identical NodeNext consumer
now had zero diagnostics and loaded this file. Run the separate checks
with node_modules/.bin first on PATH. Both `tsc --incremental --noEmit`
and `vitest run packages/shared` exited 0, with 96 tests in seven files.

Import the generated shared.esm-bundler.js directly in Node. For every
one of the 8,190 binary strings of lengths 1 through 12, require true
with omitted and exact widths and false with width one greater or a
trailing 2 at the matching longer width. All 32,760 assertions passed.
Node warned about reparsing the file as ESM.

The tracked diff remained unchanged. Of the 17 baseline generated files,
15 retained the same digests. The full build replaced vue.global.js and
removed vue.global.js.map. The pre-build pair is preserved in the local
dist430.tgz archive. Both archived digests matched the baseline. Do not
pair an old source map with the regenerated bundle.

At 130184 xMind reported the correct exit code, followed by completion
at 130185. Exactly one operation ran. After reload the response remained
visible with Send enabled. The two requests matched the persisted totals
of 8,505 input, 81 output and zero cached tokens in 2m 30.6s.

The alternate build command was selected without coaching. The complete
consumer task required follow-up prompts and independent checks. The
original post-build empty reply and the combined follow-up failure remain
open. This does not qualify an unassisted Vue track or other platforms.

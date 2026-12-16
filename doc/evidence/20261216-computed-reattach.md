# Turn permissions and Vue regression coverage on macOS

On 2026-12-16 the Apple Silicon benchmark used the existing detached Vue checkout at `50aaa3c75d4caed0a73b85e870ed907a76f9ec44` with the prior reactivity repairs. All prompts went through external Edge using CantorServe and Default permissions. The original reactivity sources, existing tests, Git diff, manifests, configuration and selected tool entry points were fingerprinted separately from the new test.

## Command restriction and queued execution

Trial 987 failed to compile before the new turn policy was implemented. Trial 988 passed 11 selected native tests plus the separate POSIX session selection, persistence, isolation, reset and redaction test. Trial 989 installed binary `de0d6d36c24be48ed10324a0c0187f09109e1cdba49ff134f37e3e2b03df4dd7` while idle. The POSIX model loop now captures restrictions at admission. Standalone “No commands” withholds command, validation, server, browser and peer tools throughout that turn. A combined ban on edits and commands leaves source inspection. The existing whole-batch check rejects a mixed response before the first action. Explicit local slash commands follow their separate parser.

> Create packages/reactivity/__tests__/computedReattach.spec.ts with a focused Vitest regression test for the Vue computed reattachment bug. Repeatedly start and stop an effect that reads a computed value. Check that updates still work and that the underlying reactive property keeps exactly one computed dependency link across cycles. Leave existing files untouched. Do not run commands yet.

Run `e6f8440fa26945d9984ff14e7d1c508f` created one new test after approval. No command was proposed or launched. While the second model call was active Edge showed one queued prompt.

> Now run the new computedReattach.spec.ts test with Vitest. Diagnose and fix any failures in that test only, using the actual Vue dependency tracking code. Verify that the reactive property retains exactly one computed link after each stop. Rerun the test and report the result.

The first turn proposed a further edit that treated calling an effect runner as stopping it. It also used a fallback of zero for a missing collection size. Denial cancelled that turn and retained the approved creation. Its SHA-256 was `889a5fd0952fb6cd7852ebe7fbef23b47ee4971975f6ff388690c0a9e986a83e`. The queued request started once as `700e4ef6ed509dc91aad0be8a49eeec6`. One approved Vitest process returned exit 1. Edge showed 0 passed and 1 failed. The test had attempted to spy on an object. A proposed unattached mock was denied. Trial 990 independently saw 462 existing passes and that one failure, two lint errors and a TypeScript diagnostic. Trial 991 reproduced the same spy failure with the old reattachment behavior in memory.

## Guided correction

> Rewrite packages/reactivity/__tests__/computedReattach.spec.ts as one small Vitest regression test. Remove all mocks. Import computed, effect, reactive, stop and toRaw from ../src/index and getDepFromReactive from ../src/dep. Use the Vitest globals. Read the computed once, then for four cycles start an effect, change the reactive property, assert the observed value, call stop(runner), and check that the raw property dependency’s sc is exactly 1. Make one edit and stop.

Run `db285b1deab647bd885c40b1d4e6e2a0` returned empty content twice, recorded 6,550 total tokens and ran no tool. The first build had missed the source target after “Rewrite”. Trial 993 failed before the additional restriction was implemented. Trial 994 passed the 11 selected native tests and the separate POSIX session checks. Trial 995 installed `e5eb1fa367a0340d0a0da863eebbfca4ebd8d2a214c7e7404ed3bc347df8cc83` and restored the managed preview. Native tests also checked that “Leave existing files untouched” together with “No commands” removes the edit tool and keeps creation and inspection. That combination still needs a fresh live creation trial on this second build.

The identical prompt in run `557a939ea6d84b68a5cd9bc73f9c248e` read the saved test with the original SHA-256 at 71668–71669 before the first model request at 71671.

After approval xMind stopped at one edit. Independent trial 997 passed the focused test, all 463 reactivity tests in 18 files with GC enabled, TypeScript and Prettier. ESLint still reported two unsorted imports. The test checked the computed value directly after mutation, so it could not yet establish what the effect had observed. Trial 998 confirmed the new count check detected the old behavior. The only failing test received 2 instead of 1.

## Reproduction

Run the following in the benchmark root. Use a fresh external path for the TypeScript cache. Keep the original failing file and logs separately.

```sh
target=packages/reactivity/__tests__/computedReattach.spec.ts
node node_modules/vitest/vitest.mjs run --config vitest.reactivity-gc.config.ts --maxWorkers=2 --no-cache "$target"
node node_modules/vitest/vitest.mjs run --config vitest.reactivity-gc.config.ts --maxWorkers=2 --no-cache
node node_modules/eslint/bin/eslint.js "$target"
node node_modules/prettier/bin/prettier.cjs --check "$target"
node node_modules/typescript/bin/tsc --incremental --noEmit --tsBuildInfoFile "$cache"
```

Use a negative control after the passing focused run. The following command must exit 1 specifically on the subscriber count assertion. Only the recursive call is changed in Vite's in-memory transform. The source on disk must retain the original hash.

```sh
node --input-type=module <<'JS'
import {startVitest} from 'vitest/node'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const dep=resolve('packages/reactivity/src/dep.ts')
let changed=0
const regression={
  name:'repeat-subscriber-count',enforce:'pre',
  transform(code,id) {
    if(id.split('?')[0]!==dep)return
    assert.equal(code.split('addSub(l, true)').length,2)
    changed++
    return code.replace('addSub(l, true)','addSub(l)')
  }
}
const ctx=await startVitest('test',['packages/reactivity/__tests__/computedReattach.spec.ts'],
  {watch:false,run:true,config:'vitest.reactivity-gc.config.ts',cache:false,maxWorkers:1},
  {plugins:[regression]})
await ctx.close()
console.log('mutated in-memory modules',changed)
assert.equal(changed,1)
JS
```

## Final test and queued suite

> Edit packages/reactivity/__tests__/computedReattach.spec.ts to fix the two ESLint sort-imports errors and strengthen the update assertion. Remove the vitest import since the globals are available. Sort the Vue imports. Have the effect assign double.value to a local variable and assert that variable after each mutation instead of re-reading double.value. Keep the stop and dependency count checks. Make one edit and stop.

Run `e2fd83e6cf1840ad8fa54e79a2592303` read the test and made one approved replacement. It stopped after saving it. The final test SHA-256 was `e67a6bcb6d56ed6d1d4c0d7ae0798f18ccae9de6f6c83efe46b4b4d16ddc583b`. Trial 1001 passed the focused test, all 463 tests in 18 files, ESLint, Prettier and TypeScript. Trial 1002 transformed exactly one module in memory and failed with “expected 2 to be 1” at line 29. The same test passed with the unmodified module. The initial benchmark fingerprint excluding the new file stayed unchanged.

While the edit turn was active, queue this request once in Edge.

> Run the full GC-enabled Vue reactivity suite with vitest.reactivity-gc.config.ts, including the new computedReattach test. Report the actual test counts and any failures. No manual edits.

The queue started run `c1aa0e38244976c26199c9104cdfba2a` once. Edge requested one approval for `npx vitest run -c vitest.reactivity-gc.config.ts` in the benchmark root. Operation `dca9e33bf04b9aab58e03a9578da3a69` exited zero. Output named the new spec and reported 18 files and 463 tests. All passed. Edge preserved the result, recorded action, 2m 31.5s duration and usage after reload.

Attach the Node reference client's `followTurn` to this run at sequence zero with diagnostics and tool receipts enabled in session `d315d0b1a75a934ce48ec5eb29021483`. Detach at the first provider sample (72963), resume from that committed cursor and compare against a fresh replay from zero, excluding observation timestamps. All 154 events matched through terminal sequence 73109. Usage was 3,782 input and 45 output followed by 4,395 input and 100 output. Both had zero cached tokens. Edge matched 8,322 total. A separate `readTurnOutcomes` call returned one exited process, 927 ms and 463 passes with zero failed, skipped or todo. Tool activity elapsed time includes review and is distinct from process duration.

These checks exercised a local Mac build containing pre-existing workspace changes. The live correction was guided. The results do not qualify independent autonomous repair, other platforms or installed editor parity.

# Package export inspection

Repeat the [Vue verification request](20261219-post-build-verification.md)
in the same conversation with Default access, CantorServe
gpt-oss-120b-4080x2, 30 minute budget and external headless Edge
159.0.4402.55 on macOS arm64. The earlier run built both outputs but
received two empty replies. Keep that failure in history.

> Verify that someone importing isBinaryString from @vue/shared can use both forms. Check the public exports and generated declarations, run the production build and summarize any remaining failures. No source changes.

The provider contract failed at “Generated package manifest not offered
for inspection”. Use emitted paths as read hints only. Require the
package name and types path to agree with a new metadata read before
offering a bounded symbol read. Check with a separate @sample/math
fixture, including mismatched names. Use the isolated build and CTest
commands from the preceding evidence. Provider test passed in 3.78 s.

Native SHA-256
`c0e26fae28f84e547606e38debf9c0a7a655e8666f3f2de0a8b80743e814004f`.
After checking for pending work, restart the private host. Confirm the
74 output digests and existing tracked diff match the earlier receipt.
In Edge reopen the session and send once.
Run `f1178dda2db4437da892b70e57d9251a` started at 130782.

All 58 native tests passed in 91.13 s. Verify script and workspace and
approve npm run build (7ff2e80400bc716417c8911e3ff55c10, 130867), then
npm run build-dts (948e069e5378dab8bea96afa2d080f4c, 130892). Both
exited 0. Independently check the strict consumer before and after
declaration generation. It failed with TS7016 and TS2578 then passed.
All 74 dist files matched, all 110 production checks passed, and
TypeScript and the 96 shared tests passed. The model's next response
(530/209) was rejected as an invalid selection. Its retry (564/51)
was empty. No additional tool ran. The turn failed at 130924.

## Separate file selection and reporting

Use a dedicated file selection prompt and avoid carrying file selection
instructions into the final answer. Restrict observed hints to one
unambiguous relative declaration output within a package under a single
workspace subdirectory. Test that the answer receives the actual
declaration and no instruction to select another file. The provider test
passed in 3.81 s on build
`0f89616667c881b9595d0c8491898faba39e20fb93bdd54b79a2a4b53e20fec7`.
Repeat the original prompt in Edge, run `0e69f2cdbc53423aa407236a65b567fd`.

All 58 native tests passed in 91.09 s on the isolated build. In session
`0e1d8473576691509d51d2573006e0a0` the turn started at event 130925.
After pnpm was unavailable, review and approve only npm run build
(bf5b79e73bbd34023446b99c8d669461, 131006) and npm run build-dts
(acfbaebd8e6df31d2e8802746cdb5d83, 131031). Both exited 0.
The first file selection was invalid (131043). The bounded retry
read packages/shared/package.json (131055–131056).

Independent grading used the preceding consumer checks. The strict
consumer went from TS7016 and TS2578 before declarations to no errors.
All 74 output hashes matched the baseline. The production import
resolved to shared.cjs.prod.js and passed 110 assertions.
`tsc --incremental --noEmit` exited 0 and `vitest run packages/shared`
passed 96 tests in seven files. SHA-256 digests follow.

| Input | SHA-256 |
| --- | --- |
| Tracked diff | d3c6c890b00129a33205f7a468f462ad3685b97a83e4cbcc6b4d0e350956f597 |
| packages/shared/package.json | 9f215cdcb6f50db80507d2e30b4b3f2458adb7934b8abbade89ef10b9e9bb084 |
| packages/shared/dist/shared.d.ts | c4c5107bc9046092bb8e46cf170811b55d84f92b02abed4a6d9aecd4e6df5a5a |

Events 131069–131070 read the generated declaration at line 51 with
a four-line limit. Both read hashes matched the independent checks.
The type was `(val: unknown, exactWidth?: number) => boolean`.
While the final request was pending at 09:52:39 UTC, the last assistant
message visible in Edge still referred to missing declarations. That
message predated the successful command. A progress indicator should
distinguish this historical observation from the current state.

The turn completed at 131170. After reload Edge showed Send available,
eight requests, 5,213 input tokens, 1,298 output, 0 cached, 6,511 total
and 7m 21.4s. The eight usage events agree with the UI. Input/output
pairs in order were 434/86, 598/43, 634/40, 1195/72, 472/87, 506/37,
474/32 and 900/901. Every request reported zero cached tokens.

The answer correctly identified both call signatures and successful
builds. It also inferred runtime behavior and module compatibility
without executing consumer tests in this turn. Independently, from
packages/runtime-core using Node with --conditions=production and
--input-type=module, compare the named ESM import with createRequire
from node:module applied to import.meta.url. Both yielded the same
function. CommonJS calls with ('01'), ('01', 2) and ('01', 1) returned
true, true and false. This covers Node production resolution only.
The tracked diff stayed unchanged. Reporting must still distinguish
inference from executed checks. Keep the earlier failed turns in the
record and qualify a fresh uninterrupted sequence separately.

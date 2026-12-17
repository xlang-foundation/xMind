# Planned edits with a single permitted file

Mac arm64, real CantorServe, external Edge and the existing Vue workspace. Session `5be50cb0bab39c6f64bc9974b37dd05e` continues [the prior multi-turn trial](20261216-long-session-edit.md). The checkout includes other ongoing changes. These observations apply to the integrated build.

## Reproduction

> Start with a plan. Then read lines 86-100 of packages/shared/src/normalizeProp.ts and lines 213-232 of packages/shared/__tests__/normalizeProp.spec.ts. Add a short comment explaining why the object identity matters. Only change this file.

The two named files make “this file” ambiguous. Expect planning and the requested reads followed by a question, with neither edits nor command execution. Preserve the existing 19 added test lines.

## Failure and changes

- Trial 1403 failed the native assertion binding a single planned file to its source page. Trial 1404 passed after sharing the direct source selector. Trials 1405–1407 passed 12 native contracts, 1,017 client tests and the session model checks.
- Trial 1408, run `b781e300f16c46fd969178f22b3c8539`, failed with `model_response_invalid`. Events 87450, 87452 and 87454 recorded a plan and reads of 13 and 20 lines respectively. The second HTTP 200 response recorded usage but failed validation. The generic diagnostic cannot establish the specific reason. Neither file changed. The run remains in history.
- The POSIX agent now asks for the path locally after required planning and explicit reads. A unique target still goes through the normal model, tool scope and approval checks. Four action validation failures now have distinct content-free codes. The existing-file restriction removes the edit tool even with commands enabled. Commands still require their own controls and can have filesystem effects.
- Trial 1410 passed 13 serial native tests in 48.36 seconds, including source selection, mixed action rejection, model stream diagnostics, command checks, CLI and HTTP. Source, runtime and executable checksums were verified. Local logs are under `.agentflow/macos-web-capability/` with prefixes `cli1403` through `cli1405` and `cli1410`.

## Live replay

Trial 1411 passed all 1,017 browser and VS Code tests. Trial 1412 passed POSIX model persistence, isolation, conflicts, reset and redaction, backed up the prior executable and deployed SHA-256 `75ca641d507166002f7ca628c928bcdadbdd0c9e7695c0987b9a564c4dfe4cd6`. The UI and previously approved preview were checked after restart.

Trial 1413 repeated the exact request through Edge. Run `8c004fa3640345c2b7f367605060cff2` recovered from an empty planning response with a JSON retry. Events 87516–87522 show the plan, both reads and the local clarification. No further provider call, operation or workspace change occurred. Edge displayed “Which single file should I edit?” and two requests with 7,189 input, 99 output and zero cached tokens over 2m 9.7s. These match the two reported token counts, including the failed attempt. The test file digest and the other 32,885 inventory entries were unchanged.

## Follow-up with a unique file

> Plan first. Then read lines 213-232 of packages/shared/__tests__/normalizeProp.spec.ts. Replace the comment “should return the original object” with a short explanation that callers rely on in-place mutation. Only edit this file. Make one edit and stop.

Trial 1414, run `f13dee0f0cb041db8490fcccc592e1be`, ended as completed after a prose plan without any receipt for a plan, read or edit. The original digest still matched. Count this as a failed task. A required plan without a tool call on a normal stop now enters bounded recovery with a distinct `missing_plan` diagnostic. The retry requests the structured action without enabling workspace tools. An explicit refusal does not trigger this recovery.

Trial 1415 passed all 13 serial native tests in 48.33 seconds, including the new checks for prose, optional plans, refusal, a submitted action and the one-retry bound.

Trials 1416–1417 passed all 1,017 client tests and the POSIX session model checks, backed up the previous build, and verified the restarted UI and preview. The deployed executable SHA-256 is `4816db503fd39250c9ba79ffa97ab46dd34698b912ec4b07421ae11b44af9cb8`.

Trial 1418 repeated the follow-up in the same Edge conversation. Run `0619879d08924c7cb3b9e996e827eda2` recovered an empty planning stream via JSON. Events 87697–87700 recorded inspect, a 20-line read at 213 and advancement to edit. Edge showed operation `ac1286fdc24d4653ddd00198eec6a223` waiting at step 2 of 3. After approval, the only difference from the pre-1414 snapshot was the reviewed replacement on line 221. The resulting SHA-256 was `5b3267104a4cb4cd6fcfae9cf5a4ebea704b2b775f68f8fc69f3e375033946e8`. The rest of the inventory matched before and after the independent checks.

From the existing Vue checkout with dependencies installed, repeat the independent checks with an unused external build info path in TS_INFO.

```sh
git diff --check -- packages/shared/__tests__/normalizeProp.spec.ts
node node_modules/typescript/bin/tsc --incremental --noEmit --tsBuildInfoFile "$TS_INFO"
node node_modules/vitest/vitest.mjs run --project unit --no-cache packages/shared/__tests__/normalizeProp.spec.ts
```

TypeScript exited zero without diagnostics. All 31 tests in that file passed. Edge showed 3 requests, 10,789 input, 202 output, 0 cached, 10,991 total and 3m 27.9s. CLI session usage covered 18 turns and 36 requests, with 34 token reports. Seven turns were classified as failed and one cancelled. These counts exclude the semantic failure in 1414 from the failure tally. Trial 1418 exercised empty-stream recovery, so the new prose-only retry branch has native coverage but still needs live confirmation. Linux and Windows remain unverified by these trials.

# Returning to a long Vue session after a repair

On 2026-12-16 the original [Vue edit session](20261216-vue-suite-edit.md) on macOS arm64 ended with two failed repairs. The identical three-line prompt used 3,126 input tokens and then 3,066 on retry, against 764 on a successful fresh fork. This difference alone does not explain the empty replies.

The text adapter previously formatted historical tool proposals as executable examples even during a scoped edit. Focused edit requests now label earlier calls as data, retaining their arguments and result records. Rejected proposal redaction still takes precedence. The native tool list and persisted journal remain unchanged. Separately, an explicit “only change this file” constraint now uses the initial source range, compiler location or read list where available. Multiple paths under that singular restriction permit inspection only. Other requests still require normal permission checks.

## Verification

- 1398 passed native_requested_source_contract, native_application_cli_contract, native_chat_provider_contract, native_cli_output_contract and native_http_cli_contract serially. Both streaming and complete-reply paths exercised prior command arguments, an earlier edit, a denied proposal, a current read and the edit format. Range coverage includes a spaced path, repeated ranges for one file, a compiler location and two ambiguous targets.
- 1399 passed 1,017 client tests. 1400 passed POSIX session model persistence, isolation, conflict, reset and redaction checks. Verified source and runtime inventories, kept the previous binary, and installed the integrated Mac build with SHA-256 `74ca23b491474c10ebf76eef9ef2b7a1894d3bf75f3d79b16f33eff3c7cdae4b`. The restored cinema preview matched its index.
- External Edge, CantorServe gpt-oss-120b-4080x2, Default permissions, session `5be50cb0bab39c6f64bc9974b37dd05e`. Same Vue checkout at `50aaa3c75d4caed0a73b85e870ed907a76f9ec44`. The existing six failed turns and one cancellation were retained.

## Turn 13 · trial 1401

> Read lines 213-229 of packages/shared/__tests__/normalizeProp.spec.ts. Strengthen this normalizeProps test by including an unrelated id property and asserting that it stays unchanged. Preserve the existing assertions. Only change this file. Make one edit and stop.

Run `91bc27dc57114c3c9fdb6e602bdcfa3a` read exactly the requested 17 lines with SHA-256 `14627f3d033907eec2b3d60608a16ae438575224712cc108443a514f78d9ce2f`, matching the intervening fork's repair. One model request took 178,439 ms with first token at 132,540 ms, 3,358 input, 801 output and 0 cached. Call, first output, idle and root limits were 480, 300, 60 and 600 seconds.

Reviewed operation `586678e62e76b2c0326e312389000bc4` in Edge and allowed one edit. The agent stopped on save. The diff added id 123, one comment and an assertion that props.id remained 123. Removing only those lines in memory produced the exact starting bytes. New SHA-256 `eb56d64ac91ecbf7e4d9fc1f106d157812ed2daccf3fbbea3a79ae11abb3a0e9`. All 32,885 other inventory entries compared equal. Independent TypeScript and Vitest exited 0 with 31 tests passing. D is the existing Mac capability directory outside the Vue checkout.

```sh
node node_modules/typescript/bin/tsc --incremental --noEmit --tsBuildInfoFile "$D/props-1380.1401.tsbuildinfo"
node node_modules/vitest/vitest.mjs run --project unit --no-cache packages/shared/__tests__/normalizeProp.spec.ts
```

## Turn 14 · trial 1402

> Now run node node_modules/vitest/vitest.mjs run --project unit --no-cache packages/shared/__tests__/normalizeProp.spec.ts and tell me how many tests passed. No edits.

Run `21e0d813e7074af4b52fa8fde03a4a34` requested approval for the same Vitest invocation in the Vue working directory with a 120-second timeout. Allowed operation `deaacc5492a541a822f546173c366d7a` once. Edge showed exit 0 and 31 passing tests while the model was still responding. The final answer correctly reported all 31 tests passed. The file and inventory stayed unchanged. The journal recorded one successful file replacement on turn 13 and a single successful process on turn 14.

| Turn and request | Input | Output | Cached | Model ms | First token ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 13.1 | 3,358 | 801 | 0 | 178,439 | 132,540 |
| 14.1 | 4,198 | 91 | 0 | 77,798 | 72,545 |
| 14.2 | 4,029 | 35 | 0 | 63,994 | 61,427 |

After reload, Edge and schema-validated CLI usage agreed on 14 turns, 28 requests, 8 retries, 6 failures, 1 cancellation, 2,466,575 ms model time and 2,601,613 ms elapsed. Only 26 requests supplied counts. The UI showed partial totals of at least 78,002 input, 4,307 output and 82,309 total. Cache was zero for the 26 reported requests. The last two turns had complete totals of 4,159 and 8,353 respectively.

This demonstrates successful work after returning to a long conversation. The new request differs from the earlier failed repair. Neither repeatability nor a causal explanation for empty content has been established. Windows and Linux remain unverified by these trials.

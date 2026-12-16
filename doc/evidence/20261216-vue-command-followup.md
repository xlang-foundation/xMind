# Vue callback edit and follow-up command recovery

On December 16, 2026 in external Edge on macOS, use the [existing read-only conversation](20261216-read-only-orders.md) with CantorServe gpt-oss-120b-4080x2 and Default approvals. Keep the prior test source and hash the remaining workspace inputs before approval.

> Read packages/reactivity/__tests__/computedReattach.spec.ts. Now apply the change we discussed to that file. Count callbacks per iteration and check the count immediately after registration and after the mutation. Keep all existing assertions. No commands. Stop after one edit.

Run `8d9aec9a916d4faea820ec0b243025b1` read the original, proposed one replacement, and stopped after approval. Operation `651d2e9f84dcddc1412ad5d06292a9e4` added six lines and removed none. The file SHA-256 changed from `e67a6bcb6d56ed6d1d4c0d7ae0798f18ccae9de6f6c83efe46b4b4d16ddc583b` to `f5430e066093f860bcad9d0ad3a121657d4af4c0a4b2e199a525e4c19b0a25e0`. The CLI watcher detached at 75799 and reproduced all 268 records through 76057.

> Now run only the updated Vue test with node node_modules/vitest/vitest.mjs run --project unit packages/reactivity/__tests__/computedReattach.spec.ts --maxWorkers=2 --no-cache. Report the test count and exit code from the command result. Do not edit any files.

Run `aec74fd191744e70b99e278fb610bcf5` failed at 76182 after two malformed proposals and no command. The original Activity notice described a generic incomplete reply. Trial 1098 showed the follow-up opening “Now run” missed the literal RUN protocol used for “Run”. The parser retains only the rejection class, so the exact malformed text is unknown.

## Checks

- Trial 1099 passed the focused request contract. Trial 1100 passed all 16 selected native checks. Command guidance depends on the authorized tools and leaves the submitted message unchanged. A source-only request cannot use this command path.
- Both client regressions failed in trial 1101 and passed in trial 1102. Trial 1103 passed 999 of 1,000 tests. Restoring the existing invalid action label preserved the previous contract. Only fixed descriptions appear in recovery and failure notices.
- Trial 1105 passed 1,000 of 1,000 extension and browser tests with the embedded xlang3 fixture. Input manifests matched. Trial 1106 verified the idle restart, managed preview and deployed Mac binary `fb70b00b9d1f7abe762c3ebd747de4711d0633a0b5ef814a17019f0198cc7ddf`. Edge reload showed the specific invalid action format and final skipped proposal on the original failed run.

## Repeat the same test request

Run `67c8680f588843e79e04cfe32199fa0a` recorded an empty first stream with 65 completion tokens. It retried in JSON mode. Review and allow the single proposal only after checking that the program is the workspace Node 26.12.0 binary and all seven arguments match the requested command. The approved operation `3ea427e170dc379f75b75d929a63c339` reported a 444 ms process, exit 0 and one passing Vitest test. The final model reply agreed. Edge showed three requests, 13,314 input, 184 output, 0 cached, 13,498 total and 3m 51.6s elapsed. CLI outcomes matched the command result. Watch detached at 76206 and replay matched all 46 events through 76244. This confirms one recovered run. The provider still produced an unusable initial response.

## Independent checks

From the existing Vue workspace, run these sequentially.

```sh
node node_modules/vitest/vitest.mjs run --project unit packages/reactivity --maxWorkers=2 --no-cache
node node_modules/vitest/vitest.mjs run --config vitest.reactivity-gc.config.ts --maxWorkers=2 --no-cache
```

Trial 1108 passed 459 tests and skipped four. Trial 1109 exposed garbage collection to forked workers and passed 463 of 463 across 18 files. Vite warned that the extensionless import of ./vitest.config will be incompatible with its future native loader. No configuration was changed. The 18,062 other inputs including packages, packages-private, scripts, Node, dependencies and configuration matched the pre-edit inventory. The updated test digest held across both runs. These are reactivity checks, not a full Vue distribution build.

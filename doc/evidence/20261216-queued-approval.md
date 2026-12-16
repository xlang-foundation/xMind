# Approval state across queued turns and Vue cleanup

## macOS, external Edge, CantorServe, 2026-12-16

In the Vue benchmark, edit 7dc270a0 succeeded at event 68143 and finished at 68147. Two seconds into queued turn 2626f099 the Activity tab again offered approval for that edit. The session approval list and run snapshots refresh separately. Browser and extension clients now remember up to 4,096 decided operations by session, run and operation ID. Browser admission also clears the previous run's operation list. This is a display safeguard. The runtime still owns permission decisions.

Six regression cases failed before the fix. All six then passed, including approved, succeeded and denied states. The serial client suite passed 991/991 (counts-views-891 and again with refreshed assets in counts-views-899). After refreshing Edge with the updated assets, approving 11cff82a showed ready and then completed. At three seconds into queued test turn fa4f95b9 the new run was selected with no old approval visible. This samples one transition.

## Guided edits

The focused retry can present up to four matched read results as untrusted excerpts alongside the original task. Native requested-source coverage and the other selected contracts passed (11/11). Retry input on 8ecb4734 fell from 2,215 to 2,057 tokens. The reply was still empty. Runs c3d36f1e, 33f8b6f7 and 2626f099 also failed after retry with no successful write. All reported zero cached tokens. There is no demonstrated recovery rate improvement.

Through Edge, xMind created the weak registration helper (2ac89fb2), simplified it (3e6d4a44), wired hard removal (5c206a59 and 100278e4), imported registration (7dc270a0) and registered new computed property links once (11cff82a). The operator narrowed the edits and reviewed each proposal. This is guided multi-turn evidence.

## Independent verification

In the existing vue-benchmark workspace run

```sh
node node_modules/vitest/vitest.mjs run --config vitest.reactivity-gc.config.ts --maxWorkers=2 --no-cache
```

The prior run had one failure in 462. Trials 894 and 900 each passed 462 tests across 17 files. All 16,791 input hashes matched before and after both runs. Manifest SHA-256 was bb8315a94f073b4a40ecdc5b7fef8d4d6fc1367057f670aaf7ae66da2fd2c808. TypeScript returned no syntax, semantic or declaration diagnostics for dep.ts, effect.ts and linkCleanup.ts using the project configuration. Additional local probes 895–898 passed for missing APIs, live and abandoned siblings, repeated detach, explicit removal, weak references and replacement entries. These checks cover reactivity on this Mac. Performance and other platforms remain unverified.

## Command and report

The queued request asked for execution and counts, followed by a separate instruction to avoid edits. Both attempts were invalid actions (68321, 68372). No command ran. For ec24f466 the operator sent only the Run instruction and exact command above. The first call was empty (68381). The retry produced one command. After checking the executable, literal arguments and directory in Edge, the operator approved it. Operation ef253ba8 succeeded at 68397. Activity showed 462 passed, zero failed and the raw log showed 17 files passed. The input manifest still matched after execution. This demonstrates a successful reviewed command after rephrasing. It leaves the compound-request failure open.

The turn completed at 68411. Edge showed exit 0 and a three-request turn. The final answer matched Vitest with 17 files, 462 passed, zero failed and zero skipped. Validation used the existing local working tree, including pre-existing unstaged changes. The benchmark edits remain in the separate benchmark checkout.

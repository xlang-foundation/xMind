# Read-only source review in Edge

## Baseline and scope

[Trial 1426](20261216-plan-recovery.md) used three model calls. The first two consumed 163,446 ms to select an inspection plan before the source read. Its prompt ended with “Read only. Do not run commands.” No mutation occurred, but the original parser only enforced the command prohibition in this order. Trial 1427 added a regression with this clause sequence and reproduced the missing inspection restriction in native_requested_source_contract, line 204. The failed log is retained in `.agentflow/macos-web-capability/cli1427.log`.

The POSIX agent now recognizes a standalone read-only instruction at the beginning or end or accompanied by a command or edit prohibition. It does not interpret “make this field read only” as a workspace restriction. For a plan-first inspection with explicit source pages, xMind can publish its own inspect, review and report sequence before reading. The sequence grants no permissions. The first transition still requires a successful read batch. Open-ended planning and editable tasks retain provider planning. Repeated planned source requests now use the same stale-answer suppression as other explicit reads.

Trial 1428 passed 13 serial native contracts in 48.48 seconds. Tests include the instruction order, field text, pending plan without a known source, editable work, duplicate publication, empty observations and receipt-driven progress.

## Comparison request

Use external Edge on the Mac, Default permissions and CantorServe gpt-oss-120b-4080x2. Continue Vue session `5be50cb0bab39c6f64bc9974b37dd05e` in the existing benchmark.

> Plan first. Then read lines 213-232 of packages/shared/__tests__/normalizeProp.spec.ts. Review the new test. Which assertion would fail if normalizeProps returned a shallow copy, and why? Cite the line number. Read only. Do not run commands.

Trial 1429 passed 1,019 browser and VS Code tests. Trial 1430 verified POSIX model selection, isolation, persistence, conflicts, reset and redaction before restarting the backed-up local service and approved preview. The deployed integrated executable had SHA-256 `883ff98ce6d47d61d9429b958e10e510f57aff02221fc8b405ea37980b61cf1b`.

Trial 1431, turn 20, run `716100c17a4b4aaba6496db19cb387b1`, published intent at 87992, read the specified 20 lines at 87994, advanced to review at 87995, started the only model call at 87997 and advanced to report at 88235. Edge showed Review before model output. No operations were proposed. The source inventory and test digest matched the baseline.

| Metric | Trial 1426 | Trial 1431 |
| --- | ---: | ---: |
| Model calls | 3 | 1 |
| Input tokens | 11,462 | 3,894 |
| Output tokens | 554 | 305 |
| Cached tokens | 0 | 0 |
| Model time (ms) | 271,451 | 107,869 |
| Elapsed in Edge | 4m 31.5s | 1m 47.9s |

Both answers identified line 222 correctly. This is a single paired observation in a growing conversation. Timing includes provider variability. The second answer additionally assumed that returning a copy would prevent mutations, which is not guaranteed.

## Independent check and follow-up

Trial 1432 initially omitted Vue's compile-time __DEV__ flag and could not run. Trial 1433 used esbuild with __DEV__ defined as true, platform node, ESM format, bundle enabled and write disabled. From packages/shared/src/normalizeProp.ts, compare the original with only line 97 replaced in memory by `return {...props}`. Pass the literal props from test lines 215–219 to both. The original returned the same object. The variant returned a different object. In both cases the input had normalized class and style and retained id 123. No benchmark files were edited.

Trial 1434 continued in Edge with this request.

> Plan first. Then read lines 86-98 of packages/shared/src/normalizeProp.ts and lines 213-232 of packages/shared/__tests__/normalizeProp.spec.ts. Recheck your last claim. If only line 97 changes to return { ...props }, which assertions would pass or fail if evaluated individually? Explain briefly. Read only. Do not run commands.

Run `57c086369e9e499183ce01daa74775af` read 13 source lines and 20 test lines before the sole model call at 88247. Report revision 3 preceded the answer at 88684. The four outcomes agreed with trial 1433. Edge showed 4,156 input, 559 output, zero cached and 2m 33.3s. The original test digest and the other 32,885 inventory entries still matched. No operations appeared in the run journal. Both interactive trials used the same integrated Mac checkout with other ongoing work. These runs do not qualify Linux, Windows, edit recovery, or latency across workloads.

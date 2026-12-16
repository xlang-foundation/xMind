# Multi-sentence command requests in external Edge

## Reproduction on macOS, 2026-12-16

In the existing vue-benchmark session, submit the following text through Send with CantorServe selected.

> Run node node_modules/vitest/vitest.mjs run --config vitest.reactivity-gc.config.ts --maxWorkers=2 --no-cache and report the file and test counts including failures and skips. Do not edit anything.

Before the change, run fa4f95b9 rejected two invalid actions without executing anything. A second sentence routed the task to generic workspace instructions, including a sample read and competing edit guidance. The synthetic test reproduced that routing (grouped-902). We cannot attribute the model's exact malformed output to the example alone.

Command-led requests now retain literal RUN argument guidance across sentence breaks. Command history uses the same format. The multi-sentence retry keeps other tool schemas available for additional steps, including diagnosis and repair, subject to permissions. No parser or approval rule changed.

## Checks

- The focused contract passed (grouped-903). After adding history coverage, all 11 selected native tests passed (grouped-904, 41.61 seconds), with matching native source inventories. Coverage includes newline boundaries, a follow-up repair request, prior command history and inspection without command permissions.
- The idle Mac runtime was updated to SHA-256 70fdcd31343cd0b085edcad7609bfe9e3f20aef807ec47ed9849be1f2adf194d. The browser assets matched their sources. The existing cinema preview was restarted and its response matched its index file. The deploy-905 input hashes matched.
- Session messages 2520 and 2529 matched by session ID and content. The second submission was direct, while the earlier one had been queued. The session had acquired more history in between.
- Run 0e0e80e4 returned an empty stream on its first request (68436). The retry proposed the exact command. The first two call durations were 83.754 and 77.277 seconds from budget events. Edge displayed one approval for d6924f4e. After review of the workspace, executable and literal arguments, the operator allowed it. The only recorded operation was run_process, exited 0 at 68452. Vitest reported 17 files and 462 tests passed in 1.10 seconds. All 16,791 entries of the reactivity-894 input manifest verified before and after execution.
- Turn 68466 completed with a correct report of 17 files, 462 passed, zero failed and zero skipped. The three usage events gave 4,874 + 4,906 + 4,595 input tokens and 54 + 55 + 81 output tokens, each with zero cached. Edge showed 14,375 input, 190 output, zero cached and 14,565 total over 4m 15.0s. Reload restored the final report, totals and recorded command with exit 0.

This single successful replay does not establish consistent first-attempt execution. Empty responses and latency remain open.

# Activity settlement and reload on macOS

## Reproduction

On December 16, 2026, open the existing Vue benchmark in external Edge with CantorServe and Default permissions. Select the completed [Vue command follow-up](20261216-vue-command-followup.md). Reload and expand Finished in Activity. Check the single row for Node, exit 0, 444 ms of process time, 15,486 ms overall and one passing Vitest test. Then send the following follow-up.

> Read packages/reactivity/__tests__/computedReattach.spec.ts again. What exactly does it assert about callback counts and dependency tracking after stop? Use the file as evidence. No edits or commands.

Run `61236903e94045698689096e8b46e881` showed one read of lines 1–38 through EOF. At 17 seconds the display reported 15 seconds without an update. After a live reload the same run showed 22 seconds elapsed, 20 seconds without a reply update and fresh provider traffic. The model request counter remained at one. The single read at event sequences 76279–76280 reported the same SHA-256 as the local file, `f5430e066093f860bcad9d0ad3a121657d4af4c0a4b2e199a525e4c19b0a25e0`.

The answer started streaming at about 75 seconds. At completion Edge showed one static read, retained after another reload, and one CantorServe request with 3,847 input, 355 output and zero cached tokens. The journal confirmed one model start, one finish, one read pair, one assistant message and no operations. The source and dependency inventories matched after completion. The CLI verifier counted 73 turns and 110 requests, 106 with reported totals.

The answer correctly identified the two callback counts (1 and 2) and dependency count (1) on lines 21, 25 and 35. Its opening assertion count was imprecise. There are four assertions in the loop when including the observed-value check on line 27. The dependency count alone cannot establish the identity of the remaining link. A completed run does not guarantee every claim in the reply.

## Regression coverage

- Trial 1127 reproduced a live row after terminal status. Trial 1128 passed the focused cases and 1129 passed all 31 layout tests.
- Trial 1130 exposed stale MCP input waits and cross-run operation ID collisions. Trials 1131 and 1132 passed 31 layout checks including replay with only an operation ID. Trial 1133 passed all 1,002 extension and browser tests with matching input manifests.
- The renderer checks cover completion, failure and cancellation before or after a tool start, delayed evidence updating one interrupted row, stale running snapshots, approvals and child input. Edge exercised actual reload and recovery. The event reordering cases used renderer fixtures.

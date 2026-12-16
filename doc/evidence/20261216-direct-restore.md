# Direct restore and Vue replay on macOS, 2026-12-16

The previous [Vue edit](20261216-plan-edit.md) was saved by operation `073f36b10744342fb33a06d6d5b0806f`. Restore was registered only with a graph owner. Separately, re-rendering a completed operation disabled every button after the original approval expired.

The direct runtime now checks the session, workspace, saved replacement and outcome. It derives a reverse replacement from stored bytes and validates the current file before review. It uses normal edit permissions and the existing parent, file and content checks at application time. No provider is captured for this action. The graph path retains its existing contract. On the direct runtime this covers saved replacements only. File creation and patch reversal remain open.

## Edge exercise

Use Default permissions and a successful replacement in the active workspace. In Activity select the recorded run and open Tools and changes. Reload after the original approval expires. Restore saved change must still be enabled. Review the inverse before deciding. Select the original operation again for each attempt.

| Run | Decision and independent observation |
| --- | --- |
| `afcb1803043a53f46abd16959e65c913` | Denied. The operation recorded denial and the file matched the saved backup byte for byte. |
| `a742c35d03a740ffbb47c48d59ebf0c9` | Allowed the four-line reversal. The result matched the original 38-line file and its SHA-256 digest. |
| `0799df5260a4705c2271dc926e0aa365` | Repeated the original restore. The file no longer matched the operation. The owner returned `file_version_conflict` without creating a write operation. |

No model calls occurred in any restore. The separately inventoried Vue inputs matched the pre-restore snapshot after each decision. The original and edited digests are recorded in the previous evidence.

## Exact original request

In a fresh Edge conversation inside the same Vue workspace, send the opening request from [the earlier exercise](20261216-plan-edit.md) unchanged. Use CantorServe gpt-oss-120b-4080x2 under Default permissions. Review the test addition and command separately. Run `55e15afbb71749069fd8bae45adabaac` recovered an empty stream through the document retry. Plan revisions at 78801, 78804 and 78821 bracketed a single read and the approved save. The approved command was `npm test -- packages/reactivity/__tests__/computedReattach.spec.ts`. The package script invoked Vitest. It reported one pass, exited 0 and the run completed at 78955.

The five new lines store the call count, mutate state with a distinct value on every iteration and check the count after the mutation. The final digest is `e4eb334aea5c4dfceb7ca0909efe566fa7de12f8258159bb3fc415f5476d582d`. The 18,062-entry input digest reproduced the pre-command digest when substituting only the saved Vitest results cache bytes in memory. The independent no-cache checks used the actual post-command inventory and matching before and after hashes.

Repeat the [Vue independent checks](20261216-computed-reattach.md) and the missing-stop transform in the previous exercise. All 463 reactivity tests, TypeScript no-emit, ESLint and Prettier passed. The in-memory removal of `stop(runner)` failed specifically at the new assertion on line 35 with three calls instead of two. Logs check-1230 and check-1231 retain both results.

Edge displayed five requests, 8,116 input, 531 output, zero cached tokens and 249.1 seconds. Replay these checks from the repository with the authenticated owner environment.

```sh
node Tools/check-work-plan.mjs "$XMIND_PROGRAM" "$XMIND_PORT" "$VUE_WORKSPACE" 55e15afbb71749069fd8bae45adabaac
node Tools/check-session-usage.mjs "$XMIND_PROGRAM" "$XMIND_PORT" "$VUE_WORKSPACE" 539f33a2a5cdf5383d6bd07458c81c68
```

Both checks passed without changing counts. All five requests reported usage. The Mac binary digest is `f9cdc1d47205a069799dad8259caee8e551b3eb67b7e91fbedaa2cac42150d5c`. The first build failed at a JSON comparison and was corrected. Local logs grouped-1223 and grouped-1224 retain both attempts. The corrected build passed 16 selected native checks and the session model test. The shared client and renderer passed 1,012 browser and extension tests including repeated rendering after approval expiry. Installed VS Code restore, production builds and other platforms remain unverified here.

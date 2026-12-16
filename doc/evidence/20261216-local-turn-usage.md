# Turn metrics without model requests

On December 16, 2026, reload the [desktop status conversation](20261216-desktop-status.md) in external Edge. Expand the last completed desktop check in chat. Open Metrics and expand turns 62 and 63. Compare the session ledger against the run clock, model call events and usage. The observed integrated chat.js SHA-256 was `657642bad1e44ff38fcae72f5be99a77d4bd2ab3daa52d7fd88d859df1d450a5`. Loading /ui/ refreshed the server asset cache. Fetching chat.js by itself initially returned the earlier build.

| Run | Recorded evidence | Edge after reload |
| --- | --- | --- |
| 1bca52c5b668461199610c9edc795bc3 | One approved desktop operation, zero model calls, 4,176 ms | Both summaries showed 0 model requests and 4.18s. Expanding explained that elapsed time includes tool execution and approval waits. |
| f52ddb7f39f94a5c87be08b11c4725ef | One CantorServe call, 54,376 ms elapsed, 54,339 ms model time, 50,771 ms to first token | 54.38s elapsed, 54.34s model time, 50.77s to first token. 3,237 input, 49 output, 0 cached, 3,286 total. |

An empty request list documents no recorded requests. The UI does not assign zero tokens to a missing usage report. A legacy reply with its own usage retains those counts. A malformed request entry remains an unknown request.

## Checks

- Trial 1078 failed on the prior placeholder footer. Trial 1079 passed the focused case. Trial 1080 passed 225 renderer tests.
- Trial 1081 ran `node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs` with the embedded xlang3 fixture and [browser runtime setup](20261216-command-recovery.md). All 999 passed. Input manifests matched before and after the run.
- Trial 1082 loaded the staged renderer and staged renderer test file from the Git index using Node, retaining working-tree dependencies. All 219 cases passed. This separates the change from other edits to those two files. Edge used the integrated working tree. A new VS Code installation was not tested in this check.

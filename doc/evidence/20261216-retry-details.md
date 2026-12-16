# R7 · Saved retry details on macOS

In external Edge, open the existing vue-benchmark session `b8d6a38da0763af4c6f0df71a9082fe1` and expand turn 30 in the transcript and Metrics. The historical CantorServe run `46ad8459273b467c994b632eaead82e0` is a failed turn and must stay failed.

Before this change the first request said Retried without a reason. The new renderer and command evidence assertions failed on the previous code. An initial passing native selection still missed ID-only retry records. A read-only inventory found 43 such markers in the whole database. A regression using this shape failed before the compatibility fix. No schema migration or replay of a submitted prompt was needed.

## Check the saved record

On Mac runtime `c760a56631046bbfa359d1d064aea3bab2eba32505a1dec68ce861183070c4f8` with chat.js `2266e91c3230ba11e725d0d792a3083bd5a47b51e6b9a9926a38121a281f3813`, the two views showed “Retried · Empty reply · JSON retry” on request 1. Request 2 remained failed with an incomplete reply. The session total of seven matched five empty replies, one invalid action and one older retry with an attempt ID only. The managed preview was restored after restart.

Use [followTurn](../../Tools/application-client-v1.mjs) with diagnostics enabled, a validator compiled from [watch v1](../watch-v1.schema.json) and a checkpoint at sequence zero. Use the session ID above and the saved run ID for both request_id and run_id. Supply no input. The CLI returned 21 validated records and exit 1 for run.failed. The retry's rejected_attempt matched the immediately preceding finished attempt. The diagnostic fields were empty (action_error) and json (retry_format).

| Request | Input | Output | Cached | Total |
| --- | ---: | ---: | ---: | ---: |
| 1 | 3,953 | 38 | 0 | 3,991 |
| 2 | 3,985 | 41 | 0 | 4,026 |
| Turn | 7,938 | 79 | 0 | 8,017 |

## Test scope

Build agentflow_repository_contract in addition to the [native selection](20261216-read-only-followup.md#absolute-citations). The 10 focused tests passed in 41.35 seconds. The repository fixture checks attribution, unknown fields, intervening work, legacy markers and usage. The application CLI fixture verifies the host snapshot across a page boundary, with 24 input, 8 output and 12 cached tokens. This fixture is separate from the live saved turn above.

With the embedded Mac fixture configured, run `node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs`. All 983 source tests passed in 52.21 seconds and 15,946 input hashes matched before and after. This does not qualify an installed VS Code package or the Windows and Linux releases.

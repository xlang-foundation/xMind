# R7 · Input and cache accounting on macOS · 2026-12-15

## Existing CantorServe sessions in Edge

Reload the local xMind UI in external Edge, select each saved session and open Metrics.
Compare with the session journal by grouping model usage by request, ignoring
assistant copies. Count retries as distinct attempts. A lower bound means
some requests lack usage. Divide the sum of cache reads by the sum of input
for requests reporting both values.

| Session | Turns | Reporting requests | Input | Output | Total | Cache reads | Hit rate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| C++ test coverage · `3d0573ef8d9175829290c10f45999d73` | 14 | 16/20 | ≥55,521 | ≥2,073 | ≥57,594 | ≥0 | 0.0% |
| Server status · `4359707cf1123cf6be73a58f3239e8af` | 240 | 79/82 | ≥364,516 | ≥9,418 | ≥373,934 | ≥33,688 | 9.2% |

Both views matched the journal. These are saved receipts. No new inference was required.

## Application replay

Use [followTurn](../../Tools/application-client-v1.mjs) with diagnostics,
the [schema](../watch-v1.schema.json) and a checkpoint at sequence zero for
the server status session. Set both request and run ID to
`d221db8f03a445aa88d53367c71ee7d1`. Observe the existing run without submitting.
The CLI returned two model usage records at sequences 29360 and 29419.
Input was 4,748 + 4,518 = 9,266, output was 44 + 48 = 92, and cache reads
were 4,254 + 0 = 4,254. The terminal event was `run.completed` at 29424.
The schema and sum assertions passed.

## Controlled coverage

The repository and renderer tests use separate counts for 2 uncached input,
13 cache writes and 21 cache reads. Expect 36 input and 41 total with 5 output.
Omitting writes gives ≥23 input. The mixed session uses only two complete
requests for its weighted rate of 101/136 (74.3%). The application contract
checks the optional scope field, unknown values and default compatibility.

Seven native contracts and the [application suite](20261215-command-replay-cli.md)
passed. The [UI suites](20261215-parent-stream-recovery.md) passed 750 tests.
Local logs are `refactor-383.log` and `layout-384.log` under
`.agentflow/macos-web-capability`. The integrated Mac build included existing
workspace edits. Live Claude receipts, installed VS Code, Linux and Windows
remain unverified by this check.

## Offline host snapshots

Run the [application CLI contract](../../Native/tests/application_cli_contract.mjs)
with Node 26, SQLite and Ajv as in the [CLI procedure](20261215-command-replay-cli.md).
The first fixture sent 110 events in a single response. The CLI rejected it
with code 5. The corrected fixture serves 32, 32, 32 and 14 events. The Mac
suite passed with this change. Both logs remain in the existing capability
directory as `usage-host-387.log` and `usage-host-388.log`.

The host starts one request, receives a cumulative update across the host's
100-row page boundary and sees a retry. The second attempt starts with
partial totals. At completion the two requests each have 12 input, 4 output
and 6 cached. The [store](../../Tools/application-store-v1.mjs) returns
24 input, 8 output, 12 cached and 32 total. Reopening and reading again
makes no backend call. A different caller cannot read the snapshot.
Controlled changes to the second saved receipt exercise missing writes,
complete split counters and overflow.

For a separate replay, load the validated CLI records from the server status
turn above into an in-memory host store with diagnostics enabled. Reading
`store.usage(request_id)` twice returned the same two attempts and 9,358
total tokens at sequence 29424, including a reported zero on the second
cache read. This replay used existing Edge history and no new model call.

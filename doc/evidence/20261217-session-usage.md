# R7 · Session metrics in the reference host on macOS arm64

Using Node 26.12.0 and the extension's installed Ajv, run
`node --test Native/tests/application_session_usage.test.mjs` from the
repository root. Two tests initially failed because sessionUsage was absent.
All three tests passed after implementation. They validate watch records
against the published schema before inserting them into a memory-only host
database. Coverage includes duplicate identities, scope checks, an active
request, missing timing, split input, a retry, true zero, cancellation and
overflow. A failed turn and a cancelled turn both count even if they have no
usage. The existing application_cli_contract.mjs also passed against the
installed Mac executable using the [CLI procedure](20261215-command-replay-cli.md).
Trial session1611 verified the same executable, client, store and contract
hashes before and after the run.

## Independent comparison with a saved Edge turn

Use the [direct test in Edge](20261215-edge-node-cli.md) from session
4359707cf1123cf6be73a58f3239e8af. Open each existing host-store-157.sqlite
and host-store-158.sqlite read-only. Copy the host request, observation and
event rows into separate in-memory host stores under their original scope.
Pass the same request ID twice to sessionUsage. Each copy reached cursor
29481 and counted one turn and two requests. Both matched Edge with 9,581
input, 58 output, 4,516 cached and 9,639 total tokens. The weighted rate was
47.1%. The older records lack model timing, so model_ms was null. The 98.0 s
turn time shown in Edge cannot substitute for model time.

This checks stored receipts for one real turn and controlled sessions with
multiple turns. It does not verify a complete live session across clients,
wall time over CLI watch, or Linux and Windows. No model call was replayed.

## Complete Edge session and watch replay

Run the two checks with Node 26.12.0 and the configured local CLI owner
environment. Use the existing vue-benchmark workspace and an idle, visible
session composed of browser turns. Do not submit the prompts again.

```sh
node Tools/check-session-usage.mjs "$PROGRAM" "$PORT" "$PROJECT" "$SESSION"
node Tools/check-session-watch.mjs "$PROGRAM" "$PORT" "$PROJECT" "$SESSION"
node --test Native/tests/application_session_usage.test.mjs
```

Trial 1613 in session 1ef86f4bea0a34285dded58786050d3b matched total
usage, but watch omitted the rejected request's first token at 100,689 ms
on turn 9, request 3. The retry receipt carried the measurement. Both
projection layers now negotiate rejected timing with diagnostics. The
fourth host test failed before the change, then all four passed. The
native test verifies the prior shape without negotiation, bounded timing,
no private metadata and stable second projection on retry and failure.

Trial br1614 verified 2,924 tracked inputs against the index. The before and
after inventory hash was dd3e4c5667361df94f4eefaa7251d9cdfef5677f2f0f2446dca6b91c627122dd.
The [ten native checks](20261217-edit-conflict.md#verification) passed in
48.66 s. The installed xmind SHA-256 was 9d90d99a68807570f542c4371ff3f11f59f4a37e02d5ec87f494348ae9ded336.
All earlier runs, operations, events and inbox rows survived restart.
Trial 1615 matched the above conversation. A second ID belonged to a
deleted session and the CLI correctly returned 1. It stayed deleted.

Trial 1616 compared the complete ledger and watch receipts on this Mac.
No changes to the 94,428 event count and high-water mark, 1,476 runs or
763 operations occurred during the reads. The first session matched all
22 requests, with 14 turns, 5 failures, 3 retries, 65,585 input, 2,921
output, 68,506 total and 22 measured cache zeros. Model time was
1,634,392 ms. The separate session ledger reported 1,663,732 ms total
turn time. External Edge showed the matching rounded totals and the
expanded failed turn 9 showed request 3 as retried with TTFT 1m 40.7s.
The separate preview session restarted the cinema server after explicit
review. The reloaded Edge site showed 1,593 entries.

Two older sessions exposed compatibility gaps. Both matched token sums
and partial flags. In cab586fbfd4ef8603ea9c2f77d8b7bbd, the 31 watch
requests summed to 2,104,435 ms versus 2,104,409 ms from the ledger.
For b8d6a38da0763af4c6f0df71a9082fe1, 76 requests yielded 4,675,246 ms
versus 5,559,051 ms and nine retries versus ten. The old finish events
lack response durations, and one retry records only the rejected attempt
ID. The session ledger retains more information. These comparisons used
existing history without new inference. The tests cover the installed
Mac checkout only.

## Historical watch compatibility on macOS

The two discrepancies from trial 1616 were reproducible with persisted
events. None of the 107 finish events in the two older sessions contained
elapsed_ms. Sixty matching assistant receipts held a response duration.
One older Vue retry had only a rejected attempt ID.

Trial br1617 verified 2,924 tracked inputs against the Git index. The
before and after inventory SHA-256 was
19b1607ea5b6a2753493d6ff1f98eb214cebca8a88869448659538eee4498d90.
The previous ten native checks plus xlang_repository_contract passed
serially in 48.97 s. In a disposable repository fixture the test removes
both timing fields from a completed event. Diagnostic replay recovers
80 ms and 3 ms from its own response. Ordinary paging still returns the
original record and no assistant content enters the enriched event.
The native projection test distinguishes an identity-only retry from a
malformed newer retry. The four host tests passed as well.

Trial 1618 installed xmind SHA-256
905be8b32b475668032d5b41ae60ac99df32f948990671d37425c1ad02331ce4.
The backup comparison found no missing or altered prior runs, events,
operations or inbox rows. Repeat both commands above for the same three
visible session IDs used in trial 1616. The watch checker also compares
retry positions, cache rates and each turn's model time and coverage.

| Session | Turns | Requests | Retries | Model ms | Total turn ms | Reported tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cinema 1ef86f4b | 14 | 22 | 3 | 1,634,392 | 1,663,732 | 68,506 |
| C++ cab586fb | 8 | 31 | 10 | 2,104,409 | 2,252,556 | ≥106,693 |
| Vue b8d6a38d | 45 | 76 | 10 | ≥5,559,051 | ≥4,775,143 | ≥195,954 |

Fresh diagnostic watch and the usage ledger agreed across 129 requests.
Each ledger was unchanged after observation. Before and after readings
showed 94,444 events with maximum sequence 94,444, 1,478 runs and 764
operations. Edge Metrics for the C++ and Vue sessions matched before and
after restart. Vue has model durations for 67 of 76 calls and wall times
for 31 of 45 turns, so these lower bounds cover different subsets.
C++ had token counts for 30 of 31 calls and Vue for 45 of 76.

The managed preview was separately stopped and started through Edge.
After command review, HTTP 200 and 1,593 displayed entries were verified.
No provider requests were made by these checks. Already saved host events
were not rewritten. Use the ledger for a fresh full report. This does
not qualify other platforms or a signed release.

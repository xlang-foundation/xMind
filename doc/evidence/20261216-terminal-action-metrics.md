# R7 · Terminal action failure details on macOS

Apple Silicon, external Edge, Default permissions, vue-benchmark, CantorServe gpt-oss-120b-4080x2. Commit 47b63301. The original prompts, approvals and failures are in the [browser receipt](20261216-browser-upgrade.md#browser-only-json-retry). No prompt resubmission was necessary.

## Reproduce from saved history

Open session 4359707cf1123cf6be73a58f3239e8af, open Metrics and expand turns 655 and 654. Before the change, the second request of 655 showed “Failed · Incomplete reply” despite the failure card identifying an invalid action. After the update both first requests still read “Retried · Empty reply · JSON retry”. The final requests now distinguish the two outcomes.

| Turn | Run | Final request | Input | Output | Cache | Time |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 655 | 3f64b6dfb2f54ac689b416321eba4ac4 | Invalid action | 1,084 | 58 | 0 | 26.29 s |
| 654 | 60c142859e0e411981cac5aec491dd44 | Empty reply | 1,030 | 55 | 0 | 22.57 s |

TTFT remained unavailable for these two attempts. Neither output count establishes usable text. The final request had a five-minute call and idle limit. The first request had an eight-minute call limit, five-minute first output limit and one-minute idle limit.

Compare all rendered session request labels to the failed events for that session in a read-only database connection.

```sql
SELECT json_extract(e.payload,'$.action_error'), count(*)
FROM events e JOIN runs r ON r.id=e.run_id
WHERE r.session_id='4359707cf1123cf6be73a58f3239e8af'
  AND e.kind='run.failed'
  AND json_extract(e.payload,'$.reason')='provider_incomplete_action'
GROUP BY 1;
```

Both sources gave eight empty replies, two invalid actions and one unspecified failure. The legacy row retained the generic label. After two local preview commands, turns rose from 659 to 661. Both Edge and the event counts gave 105 started requests, 17 retries, 18 failed turns and 11 cancellations. Summing only the 102 model.usage receipts gave 451,943 input, 10,487 output and 33,688 cached. Edge showed lower bounds and a 7.5% cache rate for the reporting subset.

## Validation scope

- br1517 passed 16 focused native checks in 49.68 s including repository attribution, CLI session usage against a controlled peer and provider contracts. The visible Edge controller exercise passed. Input manifest SHA-256 ce21528e5ab539195c2710f7ae5c547797e6f566b26f70ef17bfd1f6366f6bf6 matched after testing.
- both1518 passed 732 extension and 257 browser tests with zero skips. Manifest cc7f645192970fbd28a7231177f8257ba70337aac744ac9a44fd707230efe0ca matched afterwards.
- upgrade1519 installed 7b7fe6c14c344f57c498b6d670dfe7107f6c96e7debe45d485289a31be99db71 after a clean preview stop. Prior runs, events, operations and inbox rows were preserved. The approved preview restart served HTML identical to the benchmark file. Workspace Git status digest stayed 08146e53ff07a00005dc7fffb6c637290467dcd374a8e69fe94b1e789ca9feb7.
- The existing session usage schema supports action_error. The live watch protocol remains unchanged. Installed VS Code and live CLI comparison of these historical labels remain open, as does the underlying intermittent response failure.

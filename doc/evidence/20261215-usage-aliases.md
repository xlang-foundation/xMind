# Usage counters across clients · 15 December 2026

On Apple Silicon, rebuild and run xlang_repository_contract and native_posix_commands_contract with CTest. Run Native/tests/application_cli_contract.mjs as in the application CLI checks and the [editor and browser suites](20261215-workspace-retry.md). The repository fixture initially aborted on missing stream counters. Seven native contracts and the application CLI suite passed after the fix (refactor-517). Integrated editor/browser results were 689/245 and staged view results were 683/244 with zero skips (ui-518 and staged-view-519).

Synthetic inputs cover stream-only Gemini usage, provider totals that include additional tokens, alternate cache fields, unsafe values, zero precedence and replay. The direct hit count projects into the existing cached_tokens field. Historical events that already discarded a count cannot recover it.

The integrated local build included other working changes. Binary SHA-256 f1e9ad0cf75289a2dcc4ff371885b72f68131371e3c18b8373f4c54a836e20b0. Reload the local UI in external Edge, select Metrics on the intervals_test.cpp session, switch to /server status 5173, then return to the original session. Recorded after the managed preview restart. These are saved CantorServe results, without new provider calls.

| Session | Turns | Requests with cache / started | Input | Output | Total | Cached |
|---|---:|---:|---:|---:|---:|---:|
| C++ | 42 | 72 / 79 | 331629 | 9911 | 341540 | 0 |
| Server | 322 | 79 / 82 | 364516 | 9418 | 373934 | 33688 |

All counts shown as lower bounds matched the last event per attempt independently in vue-benchmark.sqlite. Later turns change totals. This leaves live alternate-provider coverage, installed editor verification and other operating systems open.

```sql
with attempts as (
select session_id,run_id,seq,kind,payload,sum(kind='budget.model_call.started') over(partition by run_id order by seq) as attempt
from events join runs on runs.id=events.run_id where session_id in ('3d0573ef8d9175829290c10f45999d73','4359707cf1123cf6be73a58f3239e8af')
and kind in ('budget.model_call.started','model.usage')),
last_event as (select session_id,run_id,attempt,payload,max(seq) from attempts group by session_id,run_id,attempt)
select session_id,count(*),count(json_extract(payload,'$.prompt_tokens_details.cached_tokens')),sum(json_extract(payload,'$.prompt_tokens')),sum(json_extract(payload,'$.completion_tokens')),sum(json_extract(payload,'$.total_tokens')),sum(json_extract(payload,'$.prompt_tokens_details.cached_tokens')) from last_event group by session_id;
```

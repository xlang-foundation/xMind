# Installed Mac editor and Edge usage reconciliation

Use the [isolated editor procedure](20261216-installed-handoff.md) with the existing Vue workspace and local owner `cffe561c66e80a292afafa77f52fcee484513b7c7dd46ccb228a62cc01cd7f3e`. On December 16, 2026 the unsigned darwin-arm64 VSIX 0.1.104 had SHA-256 `b24435029d3273078c6e957833da0d60728ac15e0bc3331014ce4eb62ab94103`. The integrated browser and extension input checksums from trial 1081 matched before and after packaging. All 25 installed entries matched the archive after removing installation metadata. The prior 0.1.103 archive was retained. The sidebar used the installed client in an isolated extension development host.

## Exercise the same session across clients

Select session `d315d0b1a75a934ce48ec5eb29021483` under Default permissions with CantorServe gpt-oss-120b-4080x2. Open Session metrics in VS Code and Metrics in Edge. Expand [turns 62 and 63](20261216-local-turn-usage.md). Both clients reported 4.18 seconds with zero model calls for the local check and 54.38 seconds with 3,286 tokens for the next answer.

From VS Code send the following.

> Read packages/reactivity/__tests__/computedReattach.spec.ts. Quote the line that triggers a reactive update and the assertion for its observed value, with their line numbers. No edits or commands.

Run `a46776ce99004453b74898df6e7258c3` appeared in Edge without a reload. The editor and browser quoted lines 19 and 21 correctly. Both showed 3,705 input, 112 output, 0 cached and 3,817 total. Disconnect the CLI watcher at 74503. Resuming to 74541 reproduced all 48 events compared with a fresh replay excluding observation timestamps.

Continue from Edge without refreshing the editor.

> Using that same test, trace all four loop iterations. Give the four expected observed values in order and explain why checking them does not prove exactly one callback per mutation. No tools.

Run `e42bf1258e774ca18ba2ae1ca522b77a` appeared live in VS Code. It ran no tools and correctly returned 2, 4, 6, 8. Its claim that zero callbacks could also pass was incorrect. No assignment would replace the zero initializer. The CLI resumed at 74549 and matched all 167 events through 74708. Both clients showed 2,682 input and 226 output.

At this checkpoint the two clients agreed on 65 turns, 99 calls, 19 failed turns, 6 cancellations and 16 retries. Only 95 calls had usage receipts. The displayed lower bounds matched the sums of recorded input (339,949), output (12,303), total (352,252) and cached input (0). The cache rate covered 95 calls. The following independent read-only query applies to this specific session and its provider format.

```sql
WITH roots AS (
 SELECT DISTINCT t.run_id FROM task_messages t JOIN messages m ON m.seq=t.message_seq
 WHERE m.session_id='d315d0b1a75a934ce48ec5eb29021483'
 AND m.execution_run_id IS NULL AND m.role='user'
)
SELECT count(distinct run_id) AS turns,
 sum(kind='budget.model_call.started') AS calls,
 sum(kind='agent.incomplete_action_retry') AS repairs,
 sum(kind='run.failed') AS failed, sum(kind='run.cancelled') AS cancelled,
 sum(kind='model.usage') AS receipts,
 sum(case when kind='model.usage' then json_extract(payload,'$.prompt_tokens') end) AS input,
 sum(case when kind='model.usage' then json_extract(payload,'$.completion_tokens') end) AS output,
 sum(case when kind='model.usage' then json_extract(payload,'$.total_tokens') end) AS total,
 sum(case when kind='model.usage' then json_extract(payload,'$.prompt_tokens_details.cached_tokens') end) AS cached
FROM events JOIN roots USING(run_id) WHERE seq <= 74708;
```

## Correct the unsupported inference

> Read packages/reactivity/__tests__/computedReattach.spec.ts again. You said zero callbacks could pass. Trace the first iteration with zero callback executions, then with two executions after the mutation. What would line 21 see in each case? Correct any mistake. No edits or commands.

Sending from Metrics admitted one run. The test observer initially timed out looking for the Activity run selector in the other tab. The live clock and the editor already showed progress. There was no resubmission. Run `05da690b614f403db622c8293878e9aa` read all 32 lines again. Both read receipts at 74497 and 74712 matched the file SHA-256 `e67a6bcb6d56ed6d1d4c0d7ae0798f18ccae9de6f6c83efe46b4b4d16ddc583b`. The first iteration starts with 0 at line 14. No callback leaves 0 and fails the assertion. Two callbacks after the mutation assign 2 twice and pass. Both clients displayed this correction, 3,911 input, 209 output, 0 cached and 4,120 total. The CLI resumed at 74718 and matched all 112 events through 74820.

Change the query cutoff to 74820. Both clients and the query agreed on 66 turns and 100 requests, with 96 usage records and recorded totals of 343,860 input, 12,512 output, 356,372 total and 0 cached. The four missing receipts remain unknown. Both clients showed 125m 48.8s elapsed and at least 114m 48.0s model time. The editor observer recorded running then completed for each of the three new IDs.

The benchmark source checksums matched afterward. Manual Quit returned launcher status 1 with extension host exit 0. The one-use pipe and temporary development manifest were absent afterward. This workflow covers a local unsigned Mac package and read-only code questions. It does not qualify other platforms, release signing or unattended changes.

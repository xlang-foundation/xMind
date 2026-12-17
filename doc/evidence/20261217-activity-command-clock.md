# Command timing and reviewed history in Edge on macOS

The [timeout benchmark](20261217-process-timeout.md) left a reproducible disagreement in session `d051db182184130e8c124e8414d876d1`. Reopening run `f254cea732614918abe3429edd55c398` showed “Uncertain” in Finished even though the operation had been reviewed and the detailed command card said “Timed out”. The event and snapshot had equal terminal priority. The browser now recognizes a matching reconciliation receipt for the same run, operation and profile with a complete output artifact and an acknowledgment timestamp. After reload the single Finished row showed Timed out, exit 137 and 120025 ms. This rendering change does not perform reconciliation or permit execution.

## Follow-up on the same workspace and session

Using Default permissions and CantorServe gpt-oss-120b-4080x2, send “Run /bin/sleep 30 once.” Wait at review, check the literal executable, argument and foreground limit, and approve once. Reload Edge while the command is running. Compare the Activity row, finished tool evidence and final response. Avoid resubmitting the request.

Run `9f1d3d77875947c5b7317c89ec01f744`, operation `5fcc2509edad582e7a5be76952db04e4`, events 99568–99633 recorded one approval request, one execution, one success and one completed run. Activity showed 6 seconds waiting for approval. The running row showed 2 seconds observed with a 120-second limit, followed by 5 seconds before reload and 6 after. At 18 seconds the row retained the Running label with motion paused. The header showed the time since the last event. The provider clock reappeared for request 2.

The browser stores bounded local observation times by run and sequence. The observed time can be shorter than execution if the tab joined late. The limit is the proposal's configured ceiling. A shorter remaining turn budget can apply. Use the saved receipt for final process time. The command exited 0 after 30225 ms. The tool took 37802 ms including review. The assistant correctly reported exit 0. The two model calls took 89361 and 90738 ms. Edge showed 218.1 seconds elapsed and 11783 tokens for this turn. Session metrics kept both turns, one failure, three requests, 17495 input, 110 output, zero cached, 17605 total and no retries.

## Checks and limits

Run from xMind with XMIND_BROWSER_TEST_ASSETS set to a built browser assets directory containing index.html.

```sh
node --test views/browser/tests/{layout,controller,connection,classic-script,responsive-layout,stream-deadline}.test.cjs
```

Both added regressions failed before the change. One existing assertion expected review time in the command clock. It now checks that execution observation starts at zero. An initial expanded run lacked the test asset path. Using the existing staged UI, all 264 tests passed. Logs are under .agentflow/macos-web-capability in activity57red.log, layout57.log, activity57.log, activity57b.log and activity57c.log.

The first live build showed a stale approval label in the Edge accessibility snapshot until reload despite the visible Running text. The final revision explicitly names the running command and limit in the accessible label and tests its stability during timer ticks. The final scripts were served and reloaded during request 2. The revised live accessible name was tested in the DOM suite only. A separate screen reader check is still open. No backend restart, desktop editor or other OS testing in this step.

| Served file | Final SHA-256 |
|---|---|
| browser.js | db8a23516af3e924e90d689acfa4a8a2eb0820e601ac1e8f152c51a6ce2ce572 |
| layout.js | 736340ec6e61854d528b74b7af6e4b48c4b9cb81d55e59b1a4442d8a5efd87a6 |

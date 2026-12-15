# Cancellation and queued follow-ups on macOS · 2026-12-15

Scope covers parts of R2, R5 and R7. The WebUI ran in external Edge on the Mac at http://127.0.0.1:52337/ui/ with Default permissions in the existing Vue benchmark. Only the existing cinema project was used. CantorServe provided the follow-up response.

## Live checks

The baseline approval cancellation `487a9a734782409197841e46c1fa1215` settled without launching the process. After 581 ms, the interface still showed an enabled Stop and the approval wait. The revised composer disables Stop locally and sends the displayed run ID. The browser and editor handlers check ownership and send Stop independently of the normal view queue. A late result cannot target a subsequently selected run.

Time from initiating the Edge click to the first observed Cancelling label includes browser automation overhead. The second measurement ends on a cancelled run or the return to idle confirmed by the recorded run. Each row is one observation.

| Phase | Run | Feedback | Settlement | Independent observation |
| --- | --- | ---: | ---: | --- |
| Waiting for approval | 7c74ec40e0914b09a462bce9cbf5f5dd | 560 ms | 809 ms | operation.cancelled and run.cancelled, no operation.executing |
| Process executing | ac0948c37fdd4fd18acc12d30a42f0c0 | 688 ms | 1,267 ms | PID and process group 33833 absent, port 5174 free, process_tree_retired true |

To reproduce, start a session-owned server on unused port 5174 and click Stop when the approval appears. For the running case, send the following command in the same conversation.

```text
/server start 5174 / node -e "setTimeout(()=>require('http').createServer((q,r)=>r.end('ready')).listen(5174,'127.0.0.1'),12000)"
```

While awaiting approval, queue a question asking for the requested port with no tools or restart. Approve only the delayed local command. Click Stop as soon as the command shows executing. Inspect Activity and the journal, then check the process group and listener. Do not repeat the start if the first outcome is unknown.

The queued item was claimed once as run `d22268ead11b32ebc7269110e97e81d6` in the same session `4359707cf1123cf6be73a58f3239e8af`. CantorServe answered 5174 in one request, with 3,571 input, 70 output, 3,336 cached and 3,641 total tokens. The UI reported 16.66 s. This is a same-session check. Dispatch across a workspace change still needs a separate test.

The original operation journal recorded successful dispatch and retirement of the managed service, a failed readiness check, and a cancelled run. The first WebUI showed the dispatch state as command success. After the presentation fix, reopening the same saved run in Edge showed Cancelled on the activity row, Command · cancelled in the operation header, and Cancelled · exit 137 in its outcome. The journal was preserved. The original site restarted in its owning session as `65dbd8e13122454faf3d623ee5f49435` and served identical stars.json bytes at http://127.0.0.1:5173/.

## Controlled tests

Use the six-suite Node command in [the composer checks](20261215-send-receipts.md) and the incremental build and CTest commands in [the recovery checks](20261215-recovery.md). The final run passed 530 client, renderer, controller and extension-host tests. The three native contracts passed in 9.48 seconds. Under the benchmark parent the logs are cancel-ui-1.log through cancel-ui-3.log, cancel-1-build.log and cancel-1-native.log. The native inventory hashes before and after matched. The xmind SHA-256 was `c862b3386804e290ad8668887621f36d41c27c697f7947b3cc67d37bdd4b5e00`.

The POSIX contract cancelled a pending command, then approved a separate command that created a child. It waited for the child's PID before requesting cancellation, verified retirement of both PIDs and the process group within five seconds, and checked that possible effects of the ordinary interrupted command remained uncertain.

The [CLI contract](../../Native/tests/application_cli_contract.mjs) uses the actual executable with redirected pipes. A native backend covers discovery, missing runs and access failures. A controlled HTTP peer covers pending, cancelled, already terminal, completion racing Stop, dropped responses with and without confirmation, mismatched IDs and denial.

## Live CLI cancellation during Edge streaming

On macOS ARM64 under Default access in session `4359707cf1123cf6be73a58f3239e8af`, Edge submitted one turn to CantorServe gpt-oss-120b-4080x2. The existing Vue checkout was at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. The workspace fingerprint remained unchanged.

> Describe twelve property-based checks for a C++ interval union function. Include a numerical example and expected result for each. Answer in chat only without using tools, running commands or changing files.

For a fresh test, verify the session, exact prompt, new run ID, one started attempt, HTTP 200 and no tool calls or operations. After at least four model.text events, time a single CLI invocation and poll the same run until terminal. Supply local authorization via the environment. Do not target the historical run.

```sh
xmind --port "$PORT" cancel "$RUN" --json
xmind --port "$PORT" status "$RUN" --json
```

Turn 125 was `8dc335e8069a4ae5bcc2066ab76bbdfb`. Edge showed the first-token wait at 26 seconds. Attempt `09368b98075612ddc732407d37f0f24c` produced five fragments through 31491. The CLI returned pending with confirmed false at 30 ms. Polling the session run list observed cancellation at 224 ms from invocation, including subprocess overhead. Event 31492 finished the budget reservation and 31493 recorded run.cancelled. There were zero operations and no model.usage event. The local result cannot establish remote billing or cancellation.

Edge returned to Send and Activity showed Cancelled without a reload. The original collapsed transcript omitted this outcome. After updating the renderer and restarting while idle, Edge showed Cancelled · 1 request in chat and Metrics. The expanded row explained the unconfirmed provider outcome. The updated renderer also labels failed and cancelled turns without requests. The local preview was stopped in 8c9dec4f981f41f7a433678aedc0b9f3 and restored by reviewed command 5028d452b3034c45a4efdfcd8959613d. Edge displayed 1,593 entries and the served stars.json matched disk.

At turn 127 the CLI session run list gave 108 completed, 11 cancelled and 8 failed. Counting budget.model_call.started and agent.incomplete_action_retry in every run's events gave 78 requests and 9 retries. Summing the 75 model.usage records gave 344,587 input, 8,888 output, 353,475 total and 33,688 cached. Edge matched all counts and displayed partial token totals.

The extension npm test suite passed 626 tests. The browser classic-script, layout and connection suites passed 83 with XMIND_BROWSER_TEST_ASSETS set to the deployed ui directory. The combined inventory covered Git-listed tracked and nonignored untracked views/browser and extensions/vscode files, deployed UI, extension dependencies and Node. Packaged VS Code, Windows and Linux still require their own live cancellation checks.

| Artifact | SHA-256 |
| --- | --- |
| Native executable | 6aae8f1c156e28768e925c60f5d3875e4e2cfd3d510c3e37ea11b9be52f3f514 |
| Original chat.js | 108460f23075e3e4c0c1c326be780ad66de75a61b519401fef57e5ce5b25f5e2 |
| Updated chat.js | 03b4fe3b53ca8f351b477ffb1f94b83fa22b5f584800a399566ce0421c6a5956 |
| Matching pre/post suite inventory | 2332655e8ed6638e0e5aba0dcd05b39af4df66098598c3acf9428ed7e52d36da |

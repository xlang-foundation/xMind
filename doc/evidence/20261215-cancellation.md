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

The [CLI contract](../../Native/tests/application_cli_contract.mjs) uses the actual executable with redirected pipes. A native backend covers discovery, missing runs and access failures. A controlled HTTP peer covers pending, cancelled, already terminal, completion racing Stop, dropped responses with and without confirmation, mismatched IDs and denial. A live CLI-to-Edge cross-client cancellation, packaged VS Code, Linux and Windows remain unverified.

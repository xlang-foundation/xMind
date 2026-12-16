# R2 · Dropped replies, Edge activity and application cancellation

The Mac benchmark used the existing vue-benchmark workspace, session
`3d0573ef8d9175829290c10f45999d73`, 14 existing runs, CantorServe
`gpt-oss-120b-4080x2` and external Microsoft Edge. The integrated Mac build
included existing workspace changes. The model service and host network
configuration stayed unchanged.

## Lost responses

[The test client](../../Tools/check-native-receipts.mjs) uses the browser's
BackendClient against the native API. Its Node transport destroys the HTTP
response before reading the body on both POST and the first status GET.
This isolates failure to the test client. Edge itself used a normal connection.
The run and inbox each returned 202, then 200 on lookup. Each became
unconfirmed. A new client sharing the receipt map recovered each original ID
by GET. Across the two recoveries there were two POSTs total. The recovered
queue item was cancelled by DELETE and confirmed by point lookup.

For a new billable test choose an idle benchmark session without these
prompts and pass its current run count. Use the authenticated native API port,
with XMIND_AUTH_TOKEN in the environment. Run once and preserve the IDs.
The saved script adds preflight guards to the transport used in the live test.

```sh
node Tools/check-native-receipts.mjs --start "$PORT" "$ROOT" "$SESSION" "$PRIOR"
```

Queue the printed follow-up once in Edge while the first run is active.
Reload. The follow-up stayed visible with Cancel queued prompt. The native
dispatcher claimed it once. When both runs finish, use the read-only audit
with the original count, xMind executable, run and two queue IDs. The original
session can be audited again without billing.

```sh
node Tools/check-native-receipts.mjs --audit "$PORT" "$ROOT" \
  3d0573ef8d9175829290c10f45999d73 14 "$XMIND" \
  a13c7926fda24b428a0c0b3109628c32 \
  inbox_08a42c43d3414a81a29722c44ae02e38 \
  inbox_968304be0da04ba18de7e5e46eb61784
```

The first audit observed the second user message before its answer existed.
After completion the audit passed, including empty replay beyond both terminal
cursors. The cancelled prompt never became a message. The claimed run was
`3b693bdf4bf2ce8ed762e3b77a5a7523`.

| Turn | Result | First token / elapsed (ms) | Input / output / cached |
| --- | --- | --- | --- |
| Integers in [2, 5) | 3 integers, 2 through 4 | 59900 / 64020 | 3792 / 40 / 0 |
| Extend right by two | 5 integers, 2 through 6 | 83855 / 89483 | 5276 / 76 / 0 |

## Activity selection and Stop

Before the fix, Edge still selected completed run `84bb2c1fc1a946b489177db9b56cca63`
while the second run was active. Activity showed Completed and the composer
offered Queue without Stop. The controller now records explicit history
inspection separately. Older saved selections lack that flag and follow the
active run or newest result on reload. Selecting history explicitly pins it.
Acknowledging a local queued prompt releases that pin.

Use [followTurn](../../Tools/application-client-v1.mjs) with diagnostics and tool
receipts in the same session, workspace revision 1. The following two
application submissions used separate request IDs.

1. `reconnect_interval_392` asked for the remaining integers after excluding
   the first. Reloading Edge selected the running application turn, showed
   Waiting for first token, elapsed time, last update and Stop. The answer was
   4 integers, 3 through 6. The CLI returned 0 at sequence 41910 with 5341
   input, 96 output and 0 cached.
2. Load the updated browser script once before starting
   `reconnect_interval_394`, asking for the sum. Without another reload, Edge
   selected the new running application turn at elapsed 4 seconds. Press Stop
   while waiting for the first token. The click call returned in 651 ms.
   Activity showed Cancelling then Cancelled, Send returned and the original
   CLI watcher returned 130 with run.cancelled at sequence 41919. The click
   duration does not measure settlement latency. No usage was reported.

The session reached 18 runs. The four new runs recorded zero operations.
The existing Cinema preview still matched its file. The nine suites in
[the browser test procedure](20261215-edge-draft-recovery.md) passed 756
tests without skips in layout-393.log. The served browser.js SHA-256 was
`3d36a1e07e187f5bc84b33e93c6732e552e06cb114a8e7bae545701bbec5f452`.
The history pin and races with Send and selection were covered by controller
tests. This check covers one Mac development deployment.

## Capacity rejection in the browser and VS Code

A full follow-up queue used to leave the client checking an ID that did
not exist. The [repository](../../Native/src/repository.cpp) checks the
pending count and UTF-8 byte budget before insertion. The [inbox service](../../Native/src/session_inbox.cpp)
returns the saved item even if scheduling later fails. The [HTTP handler](../../Native/src/http_server.cpp)
maps RunBusy to HTTP 503 with a single detail field equal to
`Agent queue is full`. Both clients now recognize this response for
Send and Queue. They clear only the matching receipt. A different 503
preserves the receipt and permits observation only.

On the integrated macOS arm64 checkout, rebuild
`agentflow_repository_contract` and run
`ctest -R '^xlang_repository_contract$' --no-tests=error --output-on-failure`
in the existing build tree. The [native test](../../Native/tests/repository_contract.cpp)
filled 32 slots, verified RunBusy and a missing rejected ID across two
SQLite connections, replayed an existing ID at capacity, cancelled one
entry and admitted one retry. It passed in capacity-454.log.

Repeat the [nine Node suites](20261215-edge-draft-recovery.md). All 768
tests passed without skips in layout-454.log. The initial DOM assertions
missed the arrow on both action labels. The corrected checks exercise
two explicit clicks with different IDs and preserve the draft for reload.
The VS Code host fixture admits a single follow-up after capacity returns.
HTTP 408, 425, an empty 503 object and a contradictory 503 body each
produce one POST across two attempts for each action.

The local UI served the three tested JavaScript files byte for byte.
The Cinema preview matched its index. These are separate persistence,
client and deployment checks. No live user queue was filled. Interactive
Edge, installed VS Code and other platforms remain separate checks.

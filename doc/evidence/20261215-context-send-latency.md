# Send and Stop with background context observation · 15 December 2026

## Regressions and scope

Both host command queues awaited optional context reads. With the first refresh held open, the next queued Send produced no acknowledgement in the browser fixture and the extension host fixture timed out. The shared controller now starts optional observations outside the serialized command path and combines bursts into one trailing read. Context compaction still awaits a fresh observation and checks the selection and revision. No mutation is retried by this change.

From the repository root with installed dependencies run

```sh
node --test --test-name-pattern='optional context refresh is stalled' views/browser/tests/controller.test.cjs extensions/vscode/tests/extension-host.test.js
node --test extensions/vscode/tests/client-context.test.js
```

Both hosts recorded exactly one inbox item and accepted Send before release. Additional controller checks exercised 30 observation requests, explicit reads, obsolete generations, disposal and rejected observations. The [full suite commands](20261215-workspace-retry.md) passed 688 editor and 245 browser tests on the integrated tree (ui-511). In the existing mirror using the six staged client and test files they passed 682 editor and 244 browser tests (staged-view-512). Zero skips. The held-read fault is simulated. The following timing runs use the real local runtime under normal conditions.

## Local Send in external Edge

Mac arm64, Default access, existing Vue benchmark, cinema managed at http://127.0.0.1:5173/ from session `4359707cf1123cf6be73a58f3239e8af`. Select its existing `/server status 5173` conversation at http://127.0.0.1:52337/ui/. Record all picker IDs under Activity → Run details. There were 290 at the start.

Fill `/server status 5173` in the empty composer. Start the clock immediately before the real Send click. Stop when the submitted text clears. Before each subsequent send require a new completed selection, enabled Send and the last answer showing HTTP 200 for the correct server. Include computer-use overhead and all consecutive attempts. This checks local acknowledgement separately from inference.

```text
708 351 440 446 418 488 509 541 516 336
354 553 542 587 605 546 523 575 530 616
352 529 565 603 624 351 582 535 646 360
```

Nearest-rank p95 was 646 ms (29th of 30 sorted). Maximum 708 ms. All 30 IDs were new, unique and present as completed after reload, bringing the picker to 320 runs. The first was `5b3ce2cacf4240d9aee0d76aaa807199` and the last `27d829c7b20a4d38a2d040d196da7f30`. Their order matched the database. All 30 assistant records contained HTTP 200. The independently fetched page matched cinema/index.html byte for byte.

## Stop in external Edge

In idle session `3d0573ef8d9175829290c10f45999d73` submit this prompt to CantorServe `gpt-oss-120b-4080x2`.

> Explain why shell command substitution removes final newlines and how to test this in a Makefile. Answer from general knowledge. No tools.

While waiting for the first token, confirm that the selected running ID still matches before clicking Stop. On run `c7154e2ea3334ea299b071bbe448c802` the first snapshot after the click showed Cancelling and a disabled Stop control at 474 ms. The cancelled selection and enabled Send were both visible by 1,019 ms. Reload retained the cancelled state. The 12-second turn duration includes time before the click. Usage was unavailable and displayed as dashes. The native log recorded one HTTP 200 and first body before cancellation, one finished attempt, no workspace operations and no retry. Limits were 300 s per request, 60 s idle and 600 s per run. This measures local cancellation, with no assertion about remote billing.

## Independent journal and CLI verification

The local read-only query below returned 30 of each of six kinds (queued, running, tool started, tool completed, assistant and completed). The next nine events, 45419–45427, belong to the cancelled request. The application CLI also verified all 31 IDs, states and sessions. For replay use the existing benchmark database, service port, executable and authenticated child environment.

```sql
SELECT kind, count(*), count(DISTINCT run_id)
FROM events WHERE seq BETWEEN 45239 AND 45418 GROUP BY kind;
```

```sh
export p="$PWD/.agentflow/macos-web-capability/Native/xmind"
export port="$PORT" sid=4359707cf1123cf6be73a58f3239e8af
db="$PWD/.agentflow/macos-web-capability/vue-benchmark.sqlite"
sqlite3 -readonly "$db" "select run_id from events where seq between 45239 and 45427 and kind in ('run.completed','run.cancelled') order by seq" |node -e '
const {execFileSync}=require("child_process"),assert=require("assert/strict"),ids=require("fs").readFileSync(0,"utf8").trim().split("\n");
assert.equal(ids.length,31);assert.equal(new Set(ids).size,31);
for(const [i,id] of ids.entries()){
const info=JSON.parse(execFileSync(process.env.p,["--port",process.env.port,"status",id,"--json"]));
assert.equal(info.id,id);assert.equal(info.state,i===30?"cancelled":"completed");
assert.equal(info.session_id,i===30?"3d0573ef8d9175829290c10f45999d73":process.env.sid);
}console.log("CLI confirmed 30 completed and one cancelled in the correct sessions");'
```

The integrated development deployment included local changes. Runtime SHA-256 `c8b41dfa52dff0c7d070ffa9edb8061d17861e99ef22de178727d4dfb6c23bcf`, client.js `3b61fcf46e1506d7715d77d34b6b7474aa7df1b7f2223e6744f4c6de6b4abcb8`, browser.js `29e08ddeb90c5ca677e3e085d503ba5b8169297d35fa1d9732255a2927283732`. This does not qualify a 30-turn mixed session, installed VS Code latency or other OS releases.

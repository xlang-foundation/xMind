# Lost Send and Queue replies in Edge

External Edge on macOS drove Linux ARM64 in the local VM. The Linux xMind
binary SHA-256 was `77811633500e8d0549ab3538fd4c4c2b1e009f7f3450a86e4ea0a4585e21e5cb`.
Use the [Vue guest procedure](20261219-linux-vue-live.md#reproduction)
with `--receipt`, Default permissions and CantorServe gpt-oss-120b-4080x2.
The test proxy runs in the guest and truncates the accepted HTTP 202
reply and first successful HTTP 200 lookup for each action.

1. Send “Run node --check scripts/build.js once and report the exit code. Do not edit files.”
   Check that the draft remains visible. Click Check run and verify the
   same run ID and cleared composer.
2. While the run is active, queue “Did the syntax check pass? Answer from the previous result in one sentence. Do not use tools or run anything again.”
   Verify the retained draft, click Check queue and require one queued
   prompt and an empty composer. Refresh before granting approval.
3. Review and allow only `/usr/bin/node --check scripts/build.js` in
   `/tmp/vue-benchmark`. Wait for both replies. Reload and check history.
   Revoke the disposable credential, then stop the guest via the host
   SIGTERM handler to run the read-only journal checks.

## Observed on December 19 Pacific time

Session `67b89fb1f4debc6c778acb1aea2b705c` preserved the active run and
one queued item across refresh. The first model reply was empty. The
automatic retry reached approval. Operation `9ec508090b7c4c170115c23137c85361`
exited 0 in 429 ms. The follow-up answered “The syntax check passed with
exit code 0.” Both answers and usage remained visible after reload.

| Run | Requests | Input | Output | Cache | Time |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1bf6d6a036a84a0d8f1d90b5b2a77393 | 3 | 3354 | 93 | 0 | 72.9 s |
| 95cced8c024a206dbd2575b91e2f6574 | 1 | 1682 | 36 | 0 | 30.38 s |

Guest console `vue-live-20261220T032358Z-56968` recorded all four
interruptions, one accepted POST per action and 55 run and 48 queue
lookups including polling. SQLite confirmed exactly two user messages,
two completed runs, one claimed inbox item
`inbox_6bb91f66312b442f98057a3f4ff078fd` linked to the second run,
one approved process with matched start and completion events, complete
output and a retired process tree. Vue source digest remained unchanged.
Both guest and input integrity checks passed. CantorServe showed Revoked.

After this run the proxy gained an attempted POST counter and excluded
run list polling. On macOS Node 26.12.0, with the guest stopped,
`node --test Tools/check-receipt-fault.test.mjs` passed both loopback
tests, including detection of a duplicate rejected with HTTP 409.
The live run establishes accepted counts only. Repeat with the stricter
counter and separately exercise the Mac runtime under reply loss.

## Strict attempt counter replay

The [second guest receipt](20261219-linux-edge-retry.receipts) records
the same Linux binary and Vue digest in `vue-live-20261220T033327Z-57749`.
The setup and prompts above were unchanged. This time the proxy counted
requests before forwarding, including attempts that might fail. It
recorded one attempt and one acceptance each for Send and Queue.
There were 51 successful run lookups and 48 inbox lookups including
polling. The first successful lookup of each type was truncated.

Edge kept both drafts until their respective Check actions and recovered
run `ae017fa1c54a4e19931428c31cfd4340`. Refresh preserved one queued
prompt. After an empty streamed response, the JSON retry reached approval.
Operation `20c49ba6b5cf008012bd46317fc84f1c` ran once in 443 ms and
exited 0. Inbox item `inbox_9bdafb2e39034f1fb2708101cb5d099b` became run
`967bd011024dbc803c51e3dfcd317952`. Its answer confirmed the previous
result without another tool call.

| Edge request | Input | Output | Cache | Total | Model time |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.1 Retried | 1036 | 36 | 0 | 1072 | 22.21 s |
| 1.2 Tool | 1083 | 35 | 0 | 1118 | 21.76 s |
| 1.3 Reply | 1236 | 23 | 0 | 1259 | 22.74 s |
| 2.1 Reply | 1684 | 52 | 0 | 1736 | 32.89 s from SQLite |

The first three rows were expanded in Edge. The second turn was checked
using its single-request summary. Both summaries persisted after reload.
The first showed 3355 input, 94 output, 0 cached, 3449 total and 1m 13.2s.
The second showed 1684 input, 52 output, 0 cached, 1736 total and 32.90s.
These match the guest journal including elapsed times of 73172 and
32898 ms. The empty request contributed 1072 tokens to the first total.
CantorServe showed the temporary credential as Revoked before shutdown.
Guest and input integrity checks passed. This closes the attempt-count
gap in the first run for this scenario only.

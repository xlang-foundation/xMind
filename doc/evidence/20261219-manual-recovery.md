# Manual recovery after a queued request fails

Three consecutive fresh Linux ARM64 boots passed this controlled test in
external Edge on the Mac. A local HTTPS fixture returned an HTTP 503 and
then a synthetic answer containing the target from the Vue workspace.
Its second response required a request containing that target. These
trials exercise recovery and accounting. They do not establish live model
quality, live provider recovery or unassisted release qualification.

Follow the [cleared draft exercise](20261219-linux-edge-receipt.md#clearing-the-composer-after-lost-replies)
with `--cleared-retry` instead of `--cleared`. Use the same prompts and
Default access. After the queued read fails, choose Edit prompt. Verify
that the composer contains only the read request. Click Send once. Wait
for “The TypeScript target is es2016.” Then stop the server as before.
Reload and expand turns 2 and 3 in Metrics. Close the guest tab and send
TERM to the printed host PID. The scoped CLI check runs before shutdown.
The SQLite and workspace checks run after the guest service exits.

| Turn | Expected result | Requests |
| --- | --- | ---: |
| 1 | One approved Node server start | 0 |
| 2 | Claimed queued read, HTTP 503 with no usage | 1 |
| 3 | Manually resubmitted read, HTTP 200 with usage | 1 |
| 4 | Stop confirmed and process retired | 0 |

All three boots showed the failed request and the successful reply after
reload. The successful request had 135 input, 5 output and 80 cached
tokens, or 140 total with a 59.3% cache hit rate. Edge showed ≥135 input,
≥5 output, ≥80 cached and ≥140 total for the session. One cache count was
unavailable. The CLI reported the same partial totals, one failed turn
and zero automatic retries. The journal checked both read digests and the
answer. The proxy counted three direct submissions (start, manual retry,
stop) and one queued submission. Both lost acknowledgements were recovered
without duplicate actions. The Vue source digest stayed unchanged.

The [guest receipts](20261219-manual-recovery.receipts) cover three sessions
on the same image. The second and third trials relaunched the verified
first archive and VM with Tools/linux-build-host.mjs in vue_live mode.
The image SHA-256 was 6672ad0f866bc69c33666bd938a7d7094ac7d106dc76d1089748f30f64450f65.
Keep the temporary guest archive private. It contains disposable test TLS material.

## Live Mac comparison

In session 765b5669, Edit prompt restored the question about tsconfig.json
target and module. Manually sending it once on CantorServe with
gpt-oss-120b-4080x2 produced another 503. The journal showed 30,125 ms and
30,095 ms for the two requests, no automatic retries, two completed reads
and no operations. Edge retained two failed turns and two unavailable
cache counts after reload. A successful live retry remains unverified.

## Delayed HTTP error body

The updated `--cleared-retry` peer flushes a 503 header without a request
ID and waits 20 seconds before sending the JSON error. Repeat the exercise
above with Activity open. On Linux ARM64 session
`b132ae443548b62b21928546ab2d6488`, Edge on the Mac showed “Provider HTTP
503 · Waiting for backend…” at 0 seconds. At 15 seconds Activity retained
the status and showed “Request 1 · No update for 15s”. Queue was still
available. At 20.01 seconds the failed turn displayed the recovery message
and the last read. Edit prompt and one manual Send returned the synthetic
es2016 answer. After stopping the server and reloading, Metrics retained
both attempts and partial usage. The guest independently verified CLI usage,
the original 503, unchanged Vue source and process retirement.

The following focused tests failed before the UI change and passed after it.
All 1,223 browser and editor tests passed on macOS with the native fixture.

```sh
node --test --test-name-pattern='Activity separates connection|pending HTTP error' extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
```

After deployment the Mac served both updated scripts and both workspace
journal snapshots matched. Live CantorServe attempt `f9fd1d10` in session
`765b5669` showed a first-output wait at 21 seconds, then HTTP 503. The
journal recorded a single call lasting 30,157 ms and zero operations.
There was no provider error code or retry hint. The Linux delay was
controlled. No prolonged gap between headers and body was established
for the live service.

The subsequent Mac Edge check used the Vue benchmark and the saved
default provider. The first two UI scripts targeted hidden new-session
controls and submitted nothing. Using /new and Send opened session
54e3e12b. Run e4409a4e read the root tsconfig.json. Its recorded SHA-256
matched the independent file digest
ec07c33b85f392eaedbb0126bd8bd186ecb775b25a2f6f0f950504277ec96427.
There were zero operation rows. The provider returned HTTP 503 after
52,058 ms (request 1dab31f06c19408ea11fef11f3eba2eb). Edge could still
open Metrics. The run stayed failed. See live966.log through live968.log
and the run events in the Mac benchmark journal.

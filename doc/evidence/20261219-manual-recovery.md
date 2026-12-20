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

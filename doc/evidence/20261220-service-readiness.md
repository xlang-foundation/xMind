# CantorServe readiness and HTTP 503 diagnostics

On December 20, the public service answered GET /health/live with
HTTP 200 in 66 ms. GET /health/ready returned HTTP 503 after 30,464 ms.
A second readiness request confirmed the structured error code
`service_unavailable`. Both endpoints were called without credentials,
outside xMind. No project quota or provider configuration was changed.
The portal sign-in button stayed disabled in Edge, so the last inference
request could not be traced through the portal.

To repeat from the Mac without loading personal curl configuration,
run the two checks separately. The second command prints a fixed label
and omits the upstream message.

```sh
curl -q --max-time 45 -sS -o /dev/null -w 'live %{http_code} %{time_total}\n' https://serve.cantorai.com/health/live
curl -q --max-time 45 --max-filesize 8192 -sS -w '%{stderr}ready %{http_code} %{time_total}\n' https://serve.cantorai.com/health/ready |
  node --input-type=module -e '
    let body = ""
    for await (const chunk of process.stdin) body += chunk
    const data = JSON.parse(body)
    console.log(data.error?.code === "service_unavailable" ? "service_unavailable" : "other")
  '
```

The local CantorServe checkout at 0199291 defines separate liveness
and readiness handlers. Readiness requires serving pipeline and database
role checks. The response did not identify a specific failed component.
The local checkout cannot establish the deployed revision. Keep this
observation separate from the previous Vue failure, which recorded a
503 without a code. No historical record was rewritten.

The transport and public protocols retain the exact code only on 503.
Native worker and Windows transport source changes still require their
own builds. The Mac application CLI contract (mac1733) passed the
additional offline replay case as well as the prior model-specific
failure, rate limit and mismatched-code cases.

## Restored editor and pending work

Use the [installed editor queue procedure](20261220-installed-editor-queue.md)
with EDITOR_TEST_QUEUE=restart and development extension 0.1.174.
The controlled provider replies with 503 and a private diagnostic after
the first editor closes. Verify that the reopened failure card and CLI
usage diagnostics agree on `service_unavailable`, omit the private text
and keep both queued writes held. Cancel each item and send a new
question in the same session. Require two runs, no effect operations
and no queued file on disk.

Mac trial editor1737 passed the outage checks but read the selection
too early when switching sessions. The test now waits for a different
selected option after the old inbox clears. Keep the initial log.

| ARM64 runtime | Trial | Failed run |
| --- | --- | --- |
| Mac | editor1739 | 5ebc73f641bc4525b0c5df63b2a10e8e |
| Linux guest | sidebar-20261220T172712Z-1719 | f5dc0a0042b94487ba9e6f30a1d855db |

Both passed. Linux also verified upgrade, rollback and removal. The
Mac install used the isolated benchmark profile and emitted Node
DEP0169. The Linux x64 extension was packaged only. All 1,286 UI tests
passed with zero skips (suites1734). Mac handoff binary SHA-256 was
`282f30350e2d0fef4027db9bf11f0eaef7b5fa77a802ece4fbcf789faaa3a83b`
and the Linux guest used
`feeea4f730f810b4d4a7964a4720b836b7796eaecd2218329a454a5519fe3459`.

## Live Vue check in Edge

After backing up both databases and verifying idle state, the Mac
service restarted with the regular build xmind1731, SHA-256
`5e1f6ece9cea9f6f7b479c16c67d7b076c0b2446013d494bae5d73aa00a2d16f`.
Recorded table counts matched the backups. In live1741 headless
Edge 159.0.4402.72 submitted the read-only package question in
session `99e95f266e9abcbe6527f214ccc69603` on gpt-oss-120b-4080x2.
Run `5d2d0f6363ac487ea5f50b45d8dc449e` had zero effect operations.
CantorServe request `e1afdeb957354d8295c3ec90b51a0666` returned 503
after 30,084 ms. After reload the failure notice and recorded code
matched the SQLite event. The Vue diff and working tree status were
unchanged. This verifies error handling only. Inference failed and
the dependent follow-up was skipped.

# Selected run failure notice

## Real Mac session

In external Edge, open Vue session `fad1fe8261583181da2570e431b35811`.
The original question asked for the exact target and module from the
root tsconfig.json. On the first failed turn choose **Edit prompt** with
an empty composer. Edge restored the original text exactly and left the
run count at one. A single explicit Send admitted one more run.

| Saved run | Request duration from the model attempt | HTTP responses | Operations |
| --- | ---: | --- | ---: |
| 8063e5dd559d4de6a2da17b0b6766c52 | 30,096 ms | One 503 | 0 |
| ef21624d98254c2493d42f6afe80c41f | 30,100 ms | One 503 | 0 |

Both runs recorded a read of tsconfig.json before the model call.
Both failed with provider_http_error. Neither answered the question.
Vue Git diff and status hashes were unchanged. The manual retry check
(1059) predates the notice update and retains the failed attempts.

After deployment, both runs showed **Service unavailable · HTTP 503 ·
Request 30.10s** in the pinned notice. Review failure scrolled to the
detailed card, which showed the last read and the UTC completion time.
The first replay tried to select a run in the collapsed picker (1060).
The next left the Activity overlay open over the chat on mobile (1061).
For the successful check (1062), inspect the latest run at 1480 pixels,
open Activity → Run details to switch to the original run, resize to
390 pixels and close the right sidebar before clicking Review failure.
The notice fit its available width in both layouts. Two runs remained.

## Controlled Linux replay

The retry-time case in Tools/check-linux-web.zsh --contracts uses a
loopback provider that returns 503 with model_unavailable and a 120-second
Retry-After header. External Edge 159.0.4402.72 on the Mac drove the
ARM64 Linux guest (1060). Before and after reload, the label read
**Model unavailable · HTTP 503 · Request 0.00s**. The duration rounded to
hundredths and matched the failure card. The detailed card and both
request tables agreed on the retry time. Only one inference call occurred.

Renderer tests exercise quota and concurrency limits, malformed statuses,
unknown codes, mismatched attempt receipts and replacement of stale
labels. The full Mac run passed 1,256 tests across 38 files with the
[embedded browser fixture](20261220-model-discovery.md#slow-single-response-catalogues-on-mac-and-linux).

Local Linux VSIX 0.1.160 passed 558 tests on ARM64 and 558 on x64
under QEMU user emulation. No tests were skipped. The Darwin package
was built without replacing the installed extension.

| Target | Local VSIX SHA-256 |
| --- | --- |
| darwin-arm64 | d9c6c9567e1bebd28ce3151afbba7e00e4780807962c7e20b38f00079f6e1faf |
| linux-arm64 | 4b703488a959674dbef72a4150e62fe430732c305d44c10dc7ed449d42331a31 |
| linux-x64 | 9583552fc0407206785ef08f0222512e50ae24db8fc88ce5d9a753b4ecee5c40 |

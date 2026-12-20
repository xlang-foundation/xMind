# Linux Vue recovery with live CantorServe

External Edge on macOS sent one question to the ARM64 Linux guest
through port 56385 with Default permissions. The guest used CantorServe
gpt-oss-120b-4080x2 and Vue at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44.

> Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.

The [guest journal and usage receipts](20261220-linux-live-recovery.receipts)
record one read of tsconfig.json, no operations and one answer retry.
The relay deliberately withheld 23 frames on the first connection after
HTTP 200. The 60-second network idle limit fired after 60,450 ms.
The relay's 49,984 ms measurement starts later at the first withheld frame.
This is an induced interruption of a live request. The separate
[300-second first-output exercise](20261220-timeout-draft.md) used a local peer.

Edge showed the file and line range, a working elapsed timer, Stop and
then a retry from the saved read with tools disabled. The answer gave
target es2016 and module esnext. Both matched an independent read on the
Mac and the guest source digest. The answer and both expanded request
records survived reload.

| Request | Duration | First token | Input | Output | Cached |
| --- | ---: | ---: | ---: | ---: | ---: |
| Interrupted | 60.452 s | unavailable | unavailable | unavailable | unavailable |
| Completed | 38.734 s | 33.105 s | 787 | 58 | 0 |

Edge displayed ≥845 tokens and 1m 39.2s for the turn. Missing usage
on request one prevents an exact token total. The temporary key was
verified Revoked in CantorServe before stopping the guest.

## Reproduce

Follow the [network stall procedure](20261219-network-stall.md) with
Tools/check-linux-vue-live.zsh and --stall. Use the existing verified
Vue image and current staged browser assets. This run used a local
copy of the script pointing to the already built clock1954 Linux binary
instead of invoking Ninja again. Its SHA-256 is pinned in the receipts.
The first preflight compared the generated patch viewer to its unbundled
source and failed before starting a VM. The corrected preflight checks
the generated parser bundle and HTML and the first-party scripts and CSS.
The script appends the current UI in every mode. Previously only the
cleared-draft exercises received this overlay.

The archived UI matched a fresh overlay byte for byte. The served chat
script matched the staged file. The input manifests matched before and
after the exercise. Local evidence stem was vue-live-20261220T220344Z-46294.
Only --stall was exercised in this run.

## Which time limit expired

The live test above showed the configured limits and retry, but neither
request view identified which limit expired. The renderer now uses the
retried request's own timeout and matching dispatch limits. Incomplete
or contradictory receipts retain the generic retry explanation. The
successful answer keeps its own clock. No token counts are estimated.

- Mac layout1960 reproduced the missing explanation. The focused rerun
  passed and layout1962 passed all 730 browser and renderer tests.
  Run `node --test --test-concurrency=1 extensions/vscode/tests/renderer.test.js views/browser/tests/*.test.cjs`
  with the native browser fixture configured. The tested chat.js digest
  was `790ea9c5e53e37607df25683ed4bfe59c75a328d81e86461f64726473f6c660a`.
- Run the handoff-empty-read-idle case in Tools/check-linux-web.zsh with
  the Linux ARM64 binary from the receipts above. Read1963 used a local
  TLS peer with a silent response after one read. The CLI watch resumed
  after disconnect. The guest checked one tool read, no operations,
  one idle retry, missing usage on the first request and 12 input, 4
  output and 6 cached on the second. Mac Edge verified both request
  views before and after reload in session 7385191bb2693623f8540a2bda460283.
  The journal and Edge agreed. Both test input manifests matched.
- Mac Edge reopened saved CantorServe session 0e1d8473576691509d51d2573006e0a0,
  turn 30, run f59b7ccacfb74ac6b48cb0fb99319bd9. The original stream
  expired after 300,040 ms with no output. Both expanded views showed
  the first-output limit on request one and completion on request two.
  Edge showed 8m 17.0s and ≥1,897 tokens. The only receipt reported
  1,626 input, 271 output and zero cached. Run and operation counts
  remained 2,521 and 1,439. This inspected history without resubmission.

The new label was verified on a saved live turn and a controlled Linux
replay. The original live Linux interruption preceded the UI fix.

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

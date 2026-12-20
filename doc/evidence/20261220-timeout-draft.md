# Recovering a first-output timeout

The [ISSN demonstration](20261220-issn.md) timed out before any tool
proposal. To reproduce, reload the failed turn in the Mac Edge UI with
an empty composer. Select Draft retry and check the original message
before choosing Send separately. The report button only copies timeout
details and timing. The renderer tests inspect the outgoing copy payload
without touching the system clipboard.

## Shared renderer

Run the following from the repository with the browser fixture configured.

```sh
node --test --test-concurrency=1 extensions/vscode/tests/renderer.test.js views/browser/tests/*.test.cjs
```

Both arrival orders initially failed (layout1944). The first combined
run passed 728 of 729 (layout1946). When both the prompt and draft key
were absent, comparing their keys could succeed and dereference a missing
prompt. Requiring a prompt fixed that failure. The rerun passed all 729
with matching input manifests (layout1950). The tests check existing
draft protection, no automatic submission, late operations, mismatched
metrics, and exclusion of prompt text and provider messages from the report.
The shared chat.js digest was
`f0f7c1437ff261d932f968d9128144d8aeaef1f00aeab8fd6faf44218c0e30c7`.

## Linux ARM64

Mac Edge connected to a Linux 6.12.115 ARM64 guest running xMind
`3902379da11e6d702a590e682a7395950175348e7d9e331736e517de0bdaaf64`.
The handoff-empty-build scenario from Tools/check-linux-web.zsh used
a scripted provider. Both the Edge checks and guest journal checks
passed for run 29a1b2f8979d39440e5bb812cbb6719d. The retry1949 input
manifests matched. This covers recovery after recorded build actions.
It does not verify a live Linux timeout or a Linux desktop browser.

## Live Mac retry

The idle server restarted with verified backups and matching counts.
The served JS matched the tested file. Edge restored the timeout card for
930e21ea34074ee683ff9bc3aec636c9 with both new buttons. Draft retry
restored `Run ./issn 2434561X and show the output.` and left the primary
database at 2,520 runs and 1,438 operations. One explicit Send created
4947dd3c91244fdd83844218f7c83221 in the existing session.

After review, operation 468dcaf0d186f89d3e97ec869de9f25a ran the checked
benchmark executable with the single argument 2434561X. The only
operation printed valid and exited 0. Edge displayed valid and marked
the turn complete in 3m 5.1s. The two CantorServe usage receipts
(4,517 in and 45 out, then 4,880 in and 5 out) match the displayed
9,397 input, 50 output, 0 cached and 9,447 total. Both receipts explicitly
reported zero cached tokens. The retry1948 manifests matched including
issn.cpp, issn_test and issn. Recovery succeeded with human approval.
The original attempt remains failed and provider latency remains high.

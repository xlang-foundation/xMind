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

## Linux first-output deadline

The Linux test now includes `handoff-empty-timeout` in the contracts
loop of Tools/check-linux-web.zsh. Build the VM driver from
Tools/linux-contract-vm.swift so that only this scenario gets a
360-second watchdog. The original 90-second VM watchdog terminated
time1951 before the application deadline. Its observer was stopped
after verifying the guest had exited. No application result was claimed.

Time1952 used the same Linux binary as the empty-build run above.
The isolated TLS peer returned a stream comment every ten seconds
without model output. The CLI exec observer disconnected after the
request started. A CLI watch resumed at event 5. The server recorded
a first-output timeout after 300,015 ms. The original run stayed failed.
After reload, Mac Edge showed Draft retry, Copy timeout report and the
300-second limit. Draft retry restored the original prompt. Send created
run efe453bfb0c540a4a771c3fd070d5491 in session
493989ed15b31090e7f28d8e8969b1d9. The reply persisted across reload.
The guest checked two turns with one request each, no operations and
a second receipt of 12 input, 4 output and 6 cached tokens. Both the
Edge and journal checks passed. Input hashes matched. These were
controlled faults with a real Linux runtime and the production timer.
A live upstream timeout on Linux remains unverified.

## Human CLI diagnostics

Native/tests/application_cli_contract.mjs drives the real chat executable
against a controlled event feed. Run it with the application CLI contract
on Mac and the application_cli guest target on ARM64 Linux. The five
new /watch cases require read-only calls, failure exit 1, and no private
payload leakage. Only a matching, finished request with a shorter
first-output limit and a silent stream gets the specific label. A later
request, mismatched finish ID, full deadline or prior output retains
the general deadline message.

Both full application contracts passed with matching input manifests
and JSONL validation against watch-v1.schema.json. The CLI changes
were tested with these incremental binaries, separately from the
running Mac web server.

| Trial | SHA-256 |
| --- | --- |
| Mac clock1953 | `10d04a1f9b9c7e8e38fe7389034bd6dd2ee9061d40ebbaa1c86f593f76d9f7e9` |
| Linux clock1954 | `992c6a28e5640e6982f95855575412f389a3ae3fba40fade27f4e195c7f2fdbf` |

A separate controlled Linux C++ regression on clock1954 exposed an
Edge harness race. Clock1955 stopped at request five of seven because
the next command's approval button appeared while the test waited for
the previous button to disappear. The driver now binds review, click
and completion to one operation ID. Clock1956 and clock1957 passed.
In each run the four IDs reviewed in Edge matched the guest journal
in order. The compiler, test and example all exited 0, the example
printed 42, and the duplicate test proposal was skipped. Request
metrics survived reload. Neither replay used a live provider.

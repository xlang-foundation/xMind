# Repair a failing test across the CLI and Edge

[Recorded session, operations and test results](20261220-repair-handoff.receipts)
from repair1019 on Linux ARM64 6.12.115-0-virt with external headless
Edge 159.0.4402.72 on Mac. Default permissions were in force. The guest
used a disposable loopback HTTPS provider with scripted decisions. It
required actual tool results before it would continue. Native xMind ran
the commands and edited the file. This test measures execution and
recovery, not model reasoning.

## What happened

The CLI submitted a request to create clamp.cjs. Edge reviewed the
proposed source and approved creation. A second turn from Edge ran the
original five tests successfully. The third turn asked xMind to handle
reversed bounds, rerun the focused test and then run both suites.

| Action in turn three | Exit | Passed | Failed | Parent test status |
| --- | ---: | ---: | ---: | --- |
| node --test reversed.test.cjs | 1 | 0 | 1 | failed |
| Replace the expression in clamp.cjs | — | — | — | — |
| node --test reversed.test.cjs | 0 | 1 | 0 | passed |
| node --test clamp.test.cjs reversed.test.cjs | 0 | 6 | 0 | passed |

The initial process operation recorded successful dispatch despite exit
1. The Node client now derives a [test status](../native-interactive-cli.md#inspect-a-finished-turn-from-an-application)
from each validated summary. The editor kept the failed attempt and
showed that one of three test reports preceded the edit. Edge checked
the reviewed argument vectors, all four rows after reload, and request
counts of 2, 2 and 6. The CLI and Edge reconciled all six approval IDs.
The submitted token counts came from the fixture.

An independent Node process ran both suites. A second process checked
101 integer inputs for each of three bound pairs against the middle of
three numerically sorted values. The 303 checks passed. Both test files
matched the original bytes. All project changes were inside the VM.

## Reproduce

Run Tools/check-linux-web.zsh with --contracts as in the
[earlier two-turn check](20261220-linux-cli-edge.md). The handoff
scenario now requires all three turns. Verify the recorded IDs alone
from the repository root with the following command.

```sh
record=doc/evidence/20261220-repair-handoff.receipts
node Tools/handoff-edge.mjs --verify "$record" "$record"
```

The incremental run used cli1014.cpio and retry1013.ui with the current
guest scripts and application client. The separate Mac and Linux
application_cli_contract.mjs runs passed, including zero tests, a
nonzero exit despite passing assertions, a failed assertion despite
exit zero, a cancelled test and partially skipped tests.

| Input | SHA-256 |
| --- | --- |
| Linux service image | 07966e23a77d3d2032810071a65749c37532a03b48f617c9f832e20e7145be05 |
| UI overlay | dd094b83ea5a8a61b206fdcf8772f029c0fd7fcd6819b793d539f37215b5ff75 |
| Linux application test image | d4f3fc22026611343d648af2fb32d927b5b9f028a68371ea02f9f6f801e7c165 |
| Mac CLI | 7c2f31554f6e334ecc690f979791df258905dc3a84fa4490e28e67c959428271 |

In repair1015 the fixture looked at the last tool message and missed
the failing command. It now matches the specific tool call ID.
In repair1016 the driver saw the previous approval before it retired.
It now waits for that operation's control to disappear. Runs 1017 and
1018 passed before adding the parent status checks. The separate live
Mac lookup in discovery1018 returned 504 after 10,061 ms. Live
CantorServe repair and a Mac-native replay remain unverified.

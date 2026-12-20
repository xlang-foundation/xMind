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
CantorServe repair remains unverified.

## Mac and Linux replay 1023

[macOS 26.7.3 ARM64](20261220-mac1023.receipts) and
[Linux 6.12 ARM64 guest](20261220-linux1023.receipts) each passed
three turns in external headless Edge. The same scripted model required
the failed test name, the exit code and structured counts for the exact
preceding tool call. Both retained the failed command before the edit.
The independent six tests and 303 numerical comparisons passed on both.

Mac attempts 1020 and 1021 exposed an incorrect test assumption.
The 847-byte stdout had a 768-byte tail starting at offset 79. It omitted
the summary line. The structured result still contained one failure.
Both runs stopped before repair. Run 1022 passed after correcting the
assertion. Run 1023 repeated the check after fixture error handling changes.
The existing Vue checkout had identical Git diff and status hashes before
and after. Live model discovery in Edge returned HTTP 504 in 10,030 ms.

The Mac test executable uses the existing native build with a test-only
libcurl transport restricted to loopback HTTPS and a disposable CA.
Peer and host verification stay enabled. The installed runtime and system
trust settings are unchanged. Run from the repository with absolute paths
to the trusted Ninja build, SDK bin and existing benchmark state directory.
The latter contains ui, vue-benchmark and playwright-core in node_modules.
Use OpenSSL 3 and keep the three clamp fixture paths free.

```sh
repo=$PWD
zsh Tools/build-mac-stall.zsh "$build" --handoff
(
  cd "$state" || exit 1
  export OPENSSL=/opt/homebrew/opt/openssl@3/bin/openssl
  node "$repo/Tools/check-mac-handoff.mjs" "$build/Native/xmind-handoff-only" \
    "$sdk" "$repo/views/browser" >mac.result 2>mac.console &&
  node "$repo/Tools/handoff-edge.mjs" --verify mac.console mac.result
)
for platform in mac linux; do
  record="doc/evidence/20261220-${platform}1023.receipts"
  node Tools/handoff-edge.mjs --verify "$record" "$record"
done
```

Linux reused cli1019.cpio (the Linux application test image above)
and retry1013.ui. Mac executable SHA-256 values follow.

- Original 7c2f31554f6e334ecc690f979791df258905dc3a84fa4490e28e67c959428271
- Test 6dba2b6d97d8e61d217da5ba007eff22bcfd8c65831406d9b926147d27052e71

## Undo and redo on macOS and Linux

[Mac receipts](20261220-mac1028.receipts) and
[Linux ARM64 guest receipts](20261220-linux1028.receipts) extend the
same repair scenario and use the same binaries and UI as replay 1023.
Run the Mac command above or the handoff scenario in
`Tools/check-linux-web.zsh --contracts` with the updated scripts.

1. Edge reviewed the exact proposed text under Default access. After
   the three coding turns it opened Activity and chose Restore previous
   contents on the repair, then repeated that action on the inverse.
   Each action required its own review. The UI snapshots and the native
   before and after hashes matched the expected contents in both directions.
2. The CLI reported two additional completed turns with zero model
   requests. The session remained at 1,155 tokens. All eight approval
   identities matched SQLite. Both independent test checks ran after redo.
3. The harness appended a developer comment to the same fixture file
   and submitted another restore through the native API. HTTP 202 meant
   accepted. The terminal event recorded file_version_conflict with zero
   operations in that run. The full modified contents remained intact.

Mac trials 1024 and 1025 expected a patch approval. The POSIX backend
used replace_file. Trial 1026 expected an immediate HTTP 409. The
revised test reads the terminal event. The positive paths used Edge,
the conflict check used the API, and the model replies were scripted.
This covers one edited file. It leaves create, delete, move and
concurrent changes after a proposal for separate qualification.

```sh
for platform in mac linux; do
  record="doc/evidence/20261220-${platform}1028.receipts"
  node Tools/handoff-edge.mjs --verify "$record" "$record"
done
```

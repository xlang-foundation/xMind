# Denying a restore and changing the file during review

[macOS ARM64](20261220-mac1032.receipts) and
[Linux ARM64 guest](20261220-linux1032.receipts) passed using external
Edge 159.0.4402.72 on the Mac. These runs extend the
[three-turn repair and restore workflow](20261220-repair-handoff.md).
The model decisions were scripted. The file operations, SQLite history,
Edge interactions, terminal events and CLI were real.

After redo, Edge reviewed the proposed inverse and clicked Deny under
Default access. The terminal notice explained the denial both immediately
and after reload on the same run. A second restore was denied from the CLI.
Neither changed the file. A third proposal showed the same saved contents.
The test appended a comment before approving that proposal. The CLI
returned ready. Execution failed with file_version_conflict and the
developer's full modified contents survived. A further restore failed
before creating any operation.

The two CLI decisions matched their respective reviews. Default watch
omitted the terminal reason. Diagnostic watch and session usage agreed
with the database on both reasons. The restores used no additional model
requests. The original ten calls still totaled 1,155 tokens. The existing
Vue workspace had unchanged Git diff and status hashes after cleanup.

## Reproduce

Use the [Mac and Linux instructions](20261220-repair-handoff.md#mac-and-linux-replay-1023)
with rebuilt native binaries, current chat.js and both current v1 schemas.
Use the following command to recheck the recorded identities and outcomes.

```sh
for platform in mac linux; do
  record="doc/evidence/20261220-${platform}1032.receipts"
  node Tools/handoff-edge.mjs --verify "$record" "$record" --decisions
done
```

For each platform the verifier rejected missing Edge denial, missing
reload evidence, missing CLI replay and a falsely successful stale write.
The separate application CLI contract passed on both platforms including
schema validation. All 329 VS Code renderer tests passed on macOS.

| Executable | SHA-256 |
| --- | --- |
| Mac local runtime | 58ad5198a2e8609e4f9ffaaa989caedb1ad05c0bde41eba422afa0447512e625 |
| Mac loopback fixture | 919efdff2efc0662ed7ea6c450fd391cbd6bb7607c37bdd70d460b911f96a85e |
| Linux ARM64 | 240bff85b80b06ea42d73e57c097ebc973302ac89dfea84ebb817aab5b59e50d |

The isolated Mac test used a disposable test CA. The local runtime used
the normal provider transport. The live Edge catalogue request after the
Mac update returned HTTP 504 in 10,054 ms. Live model execution remains
unverified for this revision.

## Changes during deletion and recreation

In replay 1040 the test paused after Edge inspected a pending operation
under Default access. The test driver checked the exact saved proposal
and changed only the isolated clamp.cjs fixture before clicking Allow.
The Linux guest acknowledged the change over the test console. The browser
could supply neither file paths nor file contents to that console.

| While waiting for approval | Expected outcome | macOS ARM64 | Linux ARM64 |
| --- | --- | --- | --- |
| A developer appends a line to a file marked for deletion | The full modified file survives | [Delete](20261220-mac-delete-1040.receipts) | [Delete](20261220-linux-delete-1040.receipts) |
| A developer creates a file at a path marked for recreation | The new file survives byte for byte | [Recreate](20261220-mac-recreate-1040.receipts) | [Recreate](20261220-linux-recreate-1040.receipts) |

Each case required a failed operation with no successful change reported,
a matching CLI diagnostic watch and session usage reason, and the same
activity warning immediately and after reload. Edge displayed the target
and identified whether creation or deletion stopped. Uncertain outcomes
remain distinct. The two scripted calls totaled 223 tokens and the
restore required no model request. Both native backends also ran the
[successful workflow](20261220-file-lifecycle.md) using the same binaries
as that test. The new chat.js SHA-256 was
189c2c97c56496f8ebae45819be0e4c1d12f632f33d62ad39ca4b904690b0213.
The separate live discovery check returned 504 in 10,009 ms.

To reproduce, append either `delete` or `recreate` to the Mac driver
invocation in the [setup instructions](20261220-repair-handoff.md#mac-and-linux-replay-1023).
The Linux web contract suite includes both scenarios. To check the saved
approval identities, outcomes and final file hashes, run

```sh
for platform in mac linux; do
  for action in delete recreate; do
    record="doc/evidence/20261220-$platform-$action-1040.receipts"
    node Tools/handoff-edge.mjs --verify-conflict "$record" "$record" "$action"
  done
done
```

## Restoring a previous version after a repair

Replay 1077 used external headless Edge 159 on the Mac, Default access
and the controlled TLS model from the [repair exercise](20261220-repair-handoff.md).
In the restore trial xMind created the function, removed and recreated
it, ran the tests, reproduced the reversed-bounds failure, fixed it and
ran all six tests successfully. Edge opened Restore previous contents.
The driver checked both snapshots, appended a developer comment while
approval was pending and only then allowed the restore.

| Action | Mac ARM64 | Linux ARM64 guest |
| --- | --- | --- |
| Restore the version before the repair | [Receipt](20261220-mac-review-restore.receipts) | [Receipt](20261220-linux-review-restore.receipts) |
| Delete a created file | [Receipt](20261220-mac-review-delete.receipts) | [Receipt](20261220-linux-review-delete.receipts) |
| Recreate a deleted file | [Receipt](20261220-mac-review-recreate.receipts) | [Receipt](20261220-linux-review-recreate.receipts) |

All six attempts preserved the exact developer bytes. The failed run
identified the action and file. Activity explained why the operation
stopped, both live and after reload. CLI diagnostic watch gave the
conflict reason without a filename in its terminal payload. The restore
trial recorded nine operations in six turns, ten model calls and 1,155
fixture tokens. The final undo made no model calls. A separate Node
process passed all six tests against the preserved file on each system.

Use the same Mac invocation with the final argument `restore`. Linux
contracts now include `handoff-restore`. The renderer SHA-256 was
5c3ecaec06cdb930a83cbcfe4883bd27b502fac87d3095ab098406dba72c20fa.
To verify the recorded IDs, counts, outcomes and digests, run

```sh
for platform in mac linux; do
  for action in delete recreate restore; do
    record="doc/evidence/20261220-$platform-review-$action.receipts"
    node Tools/handoff-edge.mjs --verify-conflict "$record" "$record" "$action" || exit 1
  done
done
```

## Regression and live Stop check

Mac browser and extension suites passed 1,259 tests. The 0.1.163 editor
checks passed 561 tests each on Linux ARM64 and emulated Linux x64. No
tests were skipped. The first Mac renderer assertion checked the entire
operation including its raw receipt. The corrected check verifies that
the warning excludes arbitrary receipt text while keeping the original
receipt available for inspection.

In external headless Edge on the Mac, Default access, Vue benchmark,
CantorServe gpt-oss-120b-4080x2, session `a701478eb7fb523a298d8bf05c913fe3`:

- Run `493e14bd081e4b269bb7b38269b756f0` asked for a Vue explanation
  without tools. Send to cleared draft took 132 ms. After the call started,
  the driver waited 1.4 s and verified the selected run was running.
  Stop to disabled or hidden took 16 ms. Stop to hidden took 798 ms.
  Reload confirmed the same selection. Events 137930–137936 recorded one
  call and cancellation. This single local measurement establishes
  neither a percentile nor remote cancellation.
- A fresh Edge context reopened the same session. Run
  `a10022d2bcf94f9a904e43826de21394` requested the root TypeScript target
  and module. Events 137937–137944 recorded one new model call, HTTP 503
  and failure. Edge displayed 44.99 s. Neither run created an operation.
  The benchmark status and diff hashes were unchanged.

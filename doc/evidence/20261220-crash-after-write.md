# Restart after an approved write

[Mac ARM64](20261220-mac-restart1069.receipts) and
[Linux ARM64 guest](20261220-linux-restart1069.receipts) used external
headless Microsoft Edge on the Mac. The model was a loopback TLS fixture.
The CLI, web UI, workspace, command executor, process termination, restart
and SQLite recovery were real. The Mac trial used the existing Vue
benchmark directory and an isolated owner. The Linux trial used its
diskless benchmark fixture. The ordinary Mac UI remained available.

## Sequence

1. Submit a CLI request to create a clamp function. In Edge, verify
   Default permissions and the exact proposed contents before approving.
2. Hold the second model request before response headers. Verify the file
   bytes, the succeeded create receipt and the still-running turn. Send
   SIGKILL only to the test owner's child process and wait for exit.
3. Restart the owner on the same web port and database. Resume CLI watch
   at the saved cursor. Require exit 1 and a terminal server_restart.
   Reload Edge and check the same run and session with no pending approval.
4. In Edge, ask for a test run without edits. Approve the literal Node
   argument vector. Verify the reported five passes and independently
   run the suite again. Match the file digest and both approval IDs with
   the two persisted operations. Require exactly one create and one command.
5. Reload Metrics. Expand both turns. The four requests were completed,
   interrupted, completed and completed. The interrupted request displayed
   unknown token counts. The session showed at least 308 input, 30 output,
   338 total and 60 cached tokens. The 19.5% cache rate covered three of
   four requests. CLI diagnostic usage agreed on all four request records.

Trial 1067 exercised both restarts. Trial 1068 inspected the Mac totals.
Trial 1069 enforced the UI and CLI accounting assertions on both platforms.
The separate CLI-denial controls passed on both in 1070. Mac benchmark
Git status and diff digests matched their initial values after cleanup.

## Reproduction

Use the dedicated Mac loopback fixture described in
[the handoff workflow](20261220-repair-handoff.md) and the final argument
`crash` to Tools/check-mac-handoff.mjs. The Linux web contract runner
includes `handoff-crash`. Verify the recorded identities and totals from
the repository root with the following command.

```sh
for file in doc/evidence/20261220-*-restart1069.receipts; do
  node Tools/handoff-edge.mjs --verify-restart "$file" "$file" || exit 1
done
```

| Input | SHA-256 |
| --- | --- |
| Mac loopback test executable | 1812803cf4b79aa5f6ffff1d9d244f464705a2604afd1843f5124de8d8c519f7 |
| Linux executable | 13f02c2e86ab06f71e8315c9b64bb11ccce3520545fb8fb8d72d0daae4098348 |
| Shared chat renderer | 86c90281533e957a9085c9080aefaf54f71252b630d40a6d98bd598bd1cf2d44 |

## User changes the file during downtime

The [Mac](20261220-mac-offline1073.receipts) and
[Linux](20261220-linux-offline1073.receipts) trials repeated the sequence
above with an extra step. After confirming process exit, the harness
appended `module.exports.unit = "degrees";` to the created file. On restart
the user selected Delete created file in Edge. Both owners refused the
stale undo before requesting approval or contacting the model.

Edge identified the action and `clamp.cjs` immediately and after reload.
CLI watch returned `file_version_conflict` without the filename. The
database contained just the original creation and the follow-up test
command. The failed undo appeared as turn two with zero model requests.
Both independent checks confirmed the exact modified bytes, the exported
unit and five passing tests. The unchanged-file recovery scenario also
passed on both new binaries.

Use `crash-edit` on Mac or `handoff-crash-edit` in the Linux contract
runner. Verify the session, operation IDs, modified digest and usage with

```sh
for file in doc/evidence/20261220-*-offline1073.receipts; do
  node Tools/handoff-edge.mjs --verify-restart "$file" "$file" --offline-edit || exit 1
done
```

| Input | SHA-256 |
| --- | --- |
| Mac loopback test executable | bb9e4ab9fbfe8710c7d5c93d47191ee6662fc6152877f84a3629c05c71486c35 |
| Linux executable | 1d1dcdc51b60884efda1cd390aeb20890d16553b721e434b5dd82055b82f172b |
| Shared chat renderer | b3fb3606b98c2c7744394076dee7fb2386023733be9d05195070a002eee8a7cc |

These controlled model tests cover a committed creation. A crash during
the filesystem write and live provider qualification remain separate.

## Regression and live check

The Mac browser and extension suites passed 1,258 tests. Linux editor
checks passed 560 each on ARM64 and emulated x64 with the 0.1.162 test
packages. No tests were skipped. The x64 check covers the editor only.

After an idle restart of the Mac service, Edge 159.0.4402.72 loaded the
workspace, composer, Activity and Metrics. A separate default-permission
Vue request asked for the TypeScript target and module. In run
`afc5254f49514e1996de0fc20ac77989`, Send queued the turn, the native
runtime started one model call, and CantorServe returned HTTP 503 after
30.14 seconds. Edge displayed the failure. No tool ran. The Vue worktree
diff and status hashes remained unchanged.

# Command outcomes in CLI applications on macOS arm64

A real benchmark turn recorded operation.succeeded at 34728 followed by tool.failed at 34729. A parent that reports process success on the first event would hide the failing command. The new [opt-in CLI fields](../native-interactive-cli.md#observe-tool-outcomes-in-a-parent-application) let the parent display the actual command outcome and retain earlier attempts.

## Reproduction

Use the existing local benchmark database with the corresponding backend, workspace and owner credentials. This run belongs to session `f84b85946b719d3ff77b4cf2f167dbd6`. On a fresh database, substitute a saved turn and its own journal cursors. Watch never starts a new turn.

```sh
run=069c306609f94ba2bfb7efee3250ef8e
xmind --port "$PORT" --workspace "$DIR" capabilities --json
xmind --port "$PORT" --workspace "$DIR" watch "$run" --after 34728 --jsonl
xmind --port "$PORT" --workspace "$DIR" watch "$run" --after 34728 --jsonl --tool-receipts
xmind --port "$PORT" --workspace "$DIR" watch "$run" --after 34729 --jsonl --tool-receipts
```

For an independent developer check, query the journal read-only. A shipping parent uses the public commands above.

```sql
SELECT seq, kind, json_extract(payload,'$.data.exit_code'),
       json_extract(payload,'$.data.elapsed_ms')
FROM events
WHERE run_id='069c306609f94ba2bfb7efee3250ef8e'
  AND kind IN ('tool.completed','tool.failed')
  AND json_extract(payload,'$.name')='run_command'
ORDER BY seq
```

| Sequence | Event | Exit | Elapsed ms |
| --- | --- | ---: | ---: |
| 34729 | tool.failed | 2 | 12007 |
| 34860 | tool.completed | 0 | 8742 |

Trial 308 validated each line against the published schema. Default and opt-in streams had the same 391 sequences ending at run.completed 35119. Only the opt-in stream reported these two numeric command receipts. Resume emitted 390 records and only the second command receipt. The journal maximum stayed at 38773. No new inference, edit or build was needed for replay.

## Integration checks

* Trial 304 ran the [full editor and embedded browser suite](20261215-mac-asgi-fixture.md) before the CLI edits. All 919 tests passed with zero skips. The source, runtime module, asset and dependency inventory remained `b52e48e774741495f6cfb1c4934a70ec11dc938b6c0014fbf1e3cb528330f782`.
* Trials 305 and 306 built xmind and xmind_posix_commands_contract, checked the binary signature, ran native_posix_commands_contract and ran [application_cli_contract.mjs](../../Native/tests/application_cli_contract.mjs) with AJV. Both passed. Trial 306 also verified pre-admission refusal against an unsupported peer, schema rejection of invalid tool kinds and durable mode recovery across host restart. The integrated input inventory remained `7a66272b4faa7949feed58c55737f6d048165dc11723f0314ef6ca887d4840cd`. Compiler warnings remained.
* Trial 307 deployed SHA-256 `bc713822c8849ea3e3d25fda27aabe49a6870668db187c685e5f72f70bfc3d27` after checking for idle work. The restored preview matched Cinema HTML and the three served scripts matched disk. Edge showed the selected model and enabled Send after restart.

These tests used the integrated checkout with existing changes. Only the Mac producer was verified on live history. This does not certify Windows or Linux, prove that every tool emits a timing field, or establish a fresh model-driven repair on this build.

## Browser and editor command display

Trial 309 initially counted the Finished disclosure as a command row. The corrected selector counts only activity item summaries. Trial 310 ran the full embedded browser and VS Code command documented in [the fixture instructions](20261215-mac-asgi-fixture.md). All 920 tests passed without skips. The input digest remained `7ec41e411e869b4bb2afde736129a3fbcfcb580dc8b6963fb9e4aecdab223234`. Cases include late process results, other runs reusing an operation ID, a mismatched result ID, missing and conflicting exits, timeout, cancellation and uncertain operations. The editor renderer retains the uncertain state and marks a missing process result as unavailable.

Trial 311 refreshed the integrated Mac service while idle. The browser scripts matched disk and Cinema was restored on 5173. In external Edge on this Mac, open vue-benchmark, select the session above, choose Activity, select the first completed run ending in 0ef8e and expand Finished. Two sessions had the same title beginning with “Edit intervals.mk”. The visible row's session attribute identified the intended session. The five collapsed tool rows included these two make attempts.

| Row | Visible result | Accessible name |
| --- | --- | --- |
| First make | Exit 2 · 12007 ms · Failed | run command · make · failed · Exit 2 |
| Second make | Exit 0 · 8742 ms · Ran | run command · make · completed · Exit 0 |

Repeating the CLI and SQLite comparison yielded the same 391 records and 390 resumed records, with journal maximum unchanged at 38789 during observation. The Edge check used existing history. Timeout and conflict display were tested with fixtures. No new live VS Code or cross-platform run was performed here.

## Same-title session switch in external Edge

Trial 313 ran the full browser and editor suite with 922 passes and zero skips. The digest stayed at `f71b2f9c6d5abb2bf4a2e57bb8b68e934bdaabedac710867e92687060638d105`. The initial isolated delete review test had left workspace controls disabled. Enabling the fixture's controls allowed review without posting a deletion. Trial 314 deployed the labels. Edge displayed the two existing “Edit intervals.mk” sessions with different prefixes and retained the original titles. Selecting 9560b6ff briefly showed its name above the earlier session's run 069c3066 before loading its own failed turn. This was a visible isolation defect.

Trial 315 exercised selection intent, including a rejected run list, a superseded selection, clearing old controls and retaining a failed submission. All 680 focused tests passed without skips. The source and dependency digest stayed at `05edcca54f13b574c462f1a7634dd1a4bbfed3f2012a45beaf017b6256cd326d`. Reproduce with the local UI assets and this command.

```sh
node --test extensions/vscode/tests/{workspace-backend,editor-selection,client,renderer,extension-host}.test.js views/browser/tests/{layout,controller,classic-script}.test.cjs
```

Trial 316 deployed the controller to the same idle local backend, verified the served scripts and restored Cinema. In Edge, switching from f84b8594 to 9560b6ff immediately showed “Loading conversation…” with no selected run or finished tools. The new session then showed its own failed run c75f5a66 with two tools. Switching back to f84b8594 selected its latest completed run e8f7fe48. Choosing 069c3066 restored five tools with make exit 2 and exit 0. Both sessions were preserved. This verifies a real switch on macOS using existing results. The editor transition was exercised in the host harness.

## Preventing delayed Send during a switch

Trial 316 still left Send available while loading the next session. A Send queued behind a delayed read could be evaluated after that read finished. Both controllers now remember whether loading was in progress when the intent arrived. The shared composer disables submission until the matching selection reply. Retry load only requests the session again.

Trial 317 ran the [full browser and editor suite](20261215-mac-asgi-fixture.md) on the integrated Mac checkout. All 927 tests passed with zero skips. The source and dependency inventory stayed at `fdfcc342d82a6d9b60b8cec0a543632523251958363eada2db657ee7265668dc`. The renderer test covers Enter, stale replies and a failed selection followed by a successful retry. The browser controller and editor host tests hold a read open, submit during the wait, then release it and verify rejection without dispatch.

Trial 318 refreshed the idle runtime and verified the served browser and chat scripts as well as the restored Cinema preview. In external Edge, start with an empty composer in f84b8594. Type “Explain the boundary checks in intervals.mk.” without sending, switch to 9560b6ff and switch back. The first switch showed an empty composer and a disabled Loading… button before the failed c75f5a66 run appeared. On return, the original text was restored exactly. Loading… remained disabled even after the target run picker had updated, then changed to enabled Send. Clear the temporary text and inspect completed run 069c3066 again. The two make attempts remained visible.

Before and after these UI actions the journal maximum was 38837, with 558 runs and 39 inbox records. The live test exercised successful switching. Rejected sends during the wait, retry and stale replies were checked in automation.

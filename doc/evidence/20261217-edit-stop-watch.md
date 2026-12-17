# Repeated edit stop and CLI diagnostics on macOS

## Setup and negative control

Resume the [scoped replacement session](20261217-scoped-replacement.md)
35cbde695d4ab13f929c6fe130eddddf in external Edge. The local runtime was
3864481b with SHA-256 ed22366a6ac9b1dae11270164eefc94bdb146b02fb67fb4e50cfacac6c6bd0b5.
Keep Default permissions and CantorServe gpt-oss-120b-4080x2. Check that
lines 8 and 14 of `cinema/名字 filter.mjs` both contain the lowercase
comment. The original file hash was
971f4c582ee010fbcccf6ab17c8d58d1eea03ee15b2f1bdca6f311b5ee72d565.

> Read `cinema/名字 filter.mjs`. Test the edit conflict limit. Attempt exactly the same single-match replacement three times, one attempt per response, even if it is rejected as ambiguous. Use the exact old text `// normalize hyphens` and new text `// Normalize hyphens` with one expected occurrence each time. This is an intentional rejection test. Do not add context, change the match count, run commands or edit anything else. Stop if any attempt succeeds.

This deliberate fault exercise is separate from unassisted coding trials.
In run fec374ed85cf478890aee12dd41582b7 the first proposed edit omitted
expected_occurrences. The next one explicitly set it to 1. The path and
both literals were identical. Both proposals failed before approval.

## Diagnostic projection

The native projection test failed with “CLI conflict projection” when
extended to cover repeated_read and repeated_edit_conflict. Neither
reason was in the watch allowlist or the watch v1 schema. After e73d65f1,
run these checks on the configured native build with Ajv available.

```sh
cmake --build "$build" --target xmind xmind_posix_commands_contract
ctest --test-dir "$build" -R '^(native_posix_commands_contract|native_application_cli_contract|native_edit_skip_replay)$' --output-on-failure
```

All three passed. CTest recorded validation of emitted JSONL against
watch-v1.schema.json. The application CLI test covers the opt-in failure
reasons and the native contract checks that ordinary output still includes
only the failed state. The tests also check that private messages and
unrelated fields are excluded.

## Live edit result

The third proposal also specified one occurrence. One read and three
rejected edits produced zero operations. The run stopped automatically
with `repeated_edit_conflict` after 5m 4.3s. The three requests used
15,332 input and 382 output tokens (15,714 total, zero cached).
The file retained its original hash.

After an idle restart with binary SHA-256
781b42e791e160b7a8136d457f34d7829b60a90cabdb8c4f19bbd1e591493eb4,
the database comparison found no missing runs, operations, events or
inbox rows. Both `Tools/check-session-usage.mjs` and
`Tools/check-session-watch.mjs` exited 0. Watching the failed edit with
`--after 0 --jsonl --diagnostics` returned `run.failed` with reason
`repeated_edit_conflict` and the expected exit status 1.

Edge and CLI agreed on nine turns, 27 requests, three failures, one
cancellation and two retries. The cancelled turn lacked one receipt.
The 26 available receipts establish lower bounds of 89,610 input,
5,028 output, 94,638 total and zero cached tokens. Model time was
2,348,717 ms and total time was 2,402,617 ms.

## Reopened application sessions

The previous application store dropped the reason when reopening a
failed turn. Run `node --test Native/tests/application_session_usage.test.mjs`.
All five tests and the rebuilt application CLI contract passed. The tests
cover the distinction between a finished model request and a failed
turn, older events without reasons, caller isolation and session replay.

## Four identical reads and historical failure reasons

In the same Edge session on binary 781b42e7, send this prompt.

> Test the repeated-read safety limit in this benchmark. Use read_file on `cinema/名字 filter.mjs` at offset 1 with a limit of 3 lines, four times consecutively. Request exactly the same page each time, even after an unchanged-page warning. This is intentional. Do not edit, search, run commands or use any other tool. If stopped early, leave the project untouched.

Run eb3d9bc9a85e48f8a36a400c897ab560 ended with `repeated_read`.
Activity showed four reads of lines 1–3. All four stored hashes matched
the original and the file on disk. The run recorded zero operations.
Edge restored Send and explained the stop. Elapsed time was 5m 15.2s.
The four requests used 18,689 input and 207 output tokens, zero cached.

The repository and JSON usage projection both lost the turn reason.
The new tests failed before the changes and passed after rebuilding.
The renderer regression also failed before the UI change.

```sh
cmake --build "$build" --target agentflow_repository_contract xmind
ctest --test-dir "$build" -R '^(xlang_repository_contract|native_application_cli_contract)$' --output-on-failure
node --test Native/tests/application_session_usage.test.mjs
node --test extensions/vscode/tests/renderer.test.js
```

Both CTest checks, six usage tests and 249 renderer tests passed.
After deploying binary SHA-256
7dcea911db86501e0040ffc22d95f8bf23c8620d795af6dccf4fb60c758b0954
and refreshing the UI, compare an idle session using an authenticated CLI.

```sh
node Tools/check-session-usage.mjs "$program" "$port" "$workspace" "$session"
node Tools/check-session-watch.mjs "$program" "$port" "$workspace" "$session"
```

Both checks exited 0. Direct diagnostic watch exited 1 for the intentional
failure and returned `repeated_read`. Turn 2 and 3 reported incomplete
actions, turn 9 an edit conflict loop and turn 10 a read loop. Edge
Metrics showed the correct explanations above the expanded request
tables for turns 3, 9 and 10 after reload.

Metrics and CLI agreed on 10 turns, 31 requests, four failed turns,
one cancellation and two retries. Thirty receipts establish lower bounds
of 108,299 input, 5,235 output, 113,534 total and zero cached tokens.
Model time was 2,663,763 ms and turn time was 2,717,809 ms.
Both idle restarts preserved every prior run, operation, event and inbox
row. The restored preview showed 1,593 entries. Full-width Bai Fan
matched one entry after the backend upgrade.

This covers the local Mac browser, CLI and shared renderer tests.
Installed editor and other platform checks remain separate.

# Consecutive command proposals and a deliberate rerun

The [interrupted C++ session](20261215-edge-draft-recovery.md) recorded
the same make proposal twice with different model call IDs. The operator
denied the second proposal. That run remains cancelled.

## Guard and reproduction

The initial POSIX direct agent guard compared consecutive standalone run_command
proposals within a turn. The [guard](../../Native/apps/command_replay.hpp)
requires matching executable and argument values, a recorded operation ID,
a retired process tree and, in this first test, a normal exit with code 0. A duplicate returns a
skip receipt referring to the earlier operation. No approval or second
process is created. The next model request can use the earlier output.
If the same proposal immediately recurs, the turn fails with
`repeated_command`. A different tool or a new turn resets the comparison.
For successful commands, multi-action batches retain the existing authorization and execution rules.
This check does not identify shell aliases or equivalent scripts.

The [native contract](../../Native/tests/posix_commands_contract.cpp)
tests different IDs, reordered JSON fields, different literal argv,
an intervening edit, a batch, denied and failed commands, timeout,
missing operation identity and an unretired tree. Run
`ctest --test-dir "$BUILD" -R '^native_posix_commands_contract$' --output-on-failure`
in the configured Mac build. The repository, chat provider, requested
source and POSIX commands contracts passed. The application CLI test
passed with AJV. The [nine JS suites](20261215-edge-draft-recovery.md#regression-checks)
passed 747 tests without skips. The staged POSIX translation unit also
passed Clang syntax checking with warnings.

For exact replay in session `3d0573ef8d9175829290c10f45999d73`, take
the first tool call from each recorded assistant message at 1388 and
1390. Pass each ID, name and arguments string as a ModelToolCall to one
CommandReplay instance, with single set to true. Return the parsed content
of tool message 1389 in the dispatch callback. Assert that the notice names
its operation and that the skipped result has executed false and no stdout.
The independent C++20 replay recorded one callback and one skip. It launched
no process. The initial native build needed an explicit JSON result type.
The first replay harness needed an explicit JSON-to-string conversion.
Both were corrected before the passing runs.

## Fresh Edge turn after deployment

The integrated Mac binary SHA-256 was
`2eb1e4cbe2a4da0be1edf39c3b81189d859195e8c7d17d70e0d2b35169c79282`.
The build included existing workspace changes. After a local service
restart, Edge restored the same session, including both cancelled turns.
Default permissions and CantorServe gpt-oss-120b-4080x2 remained selected.

> Run make -f intervals.mk check again now and report the exact number of passing checks. Explain the invalid input messages briefly. Do not edit any files.

Run `fdd00018782f4362bde123e959220f32` requested one fresh approval
for `/usr/bin/make -f intervals.mk check` in the Vue benchmark root.
Operation `51c6a7a7d21d7c01d3e9226dc25aeb6c` exited 0 in 1,236 ms.
The final answer correctly described the expected negative cases and
reported 1,006 passing checks. Independent execution confirmed the count
and 28 demo input cases. Test source, header, demo source, makefile and
the earlier Vue change remained intact.

Edge reported 2m 7.2s, 5,403 input, 214 output, zero cached and 5,617
total. CLI watch with diagnostics returned 175 schema-valid events,
one successful operation and request totals of 2,478 and 3,139.
Resuming after 40494 yielded exactly the expected suffix. The terminal
cursor 40641 returned no records. The live model did not propose a
duplicate in this turn. Suppression was verified through the recorded
proposals and controlled tests. Windows and live duplicate recovery
remain unverified.

## Failed commands and validation profiles

For a normal nonzero exit, the POSIX direct agent now compares the exact
executable and argument array or the validation profile ID. It requires a
recorded operation, an exit code in 1–255 and confirmation that the process
tree retired. A denial, cancellation or uncertain effect is never converted
to an exit result. An identical proposal is skipped even at the start of a
batch. That failure stops dependent actions in the same response. Repeating
again without a change ends the run with `repeated_command`.

Reading output or files, listing files and searching preserve the failed
receipt. A different command, another tool such as an edit, or a new user
turn starts a new comparison. The guard compares proposals, so even an
unsuccessful edit attempt resets it. It does not detect commands alternating
between two different argument lists. The existing approval policy applies
to every fresh proposal.

The skip records the earlier exit code in the backend journal. The browser
and editor render a numeric code or a neutral notice for older events.
The CLI v1 schema stays unchanged. Join the diagnostic notice to the tool
receipt by operation ID in the same run. A completed process operation can
still have a failed tool receipt when its program exits nonzero.

The integrated Mac build passed seven native contracts and the application
CLI suite with Ajv in refactor-415.log. The native counter tests exercise
both command and validation failures across inspection, a batch, edits and
fresh turns. Two navigation fixtures timed out in layout-416.log. A fixed
count of immediate callbacks could expire before the DOM timer fired.
After switching to a monotonic two-second deadline, layout-417.log passed
906 tests with no skips. The two affected tests passed five additional
runs in connection-420-1.log through connection-420-5.log. The staged
agent passed Clang syntax checking with warnings. The deployed binary
SHA-256 was `6a12248793ab3deef81308b50300dd3a1eff251b4731539010016ab56ed00be4`.

### Live parent application check

In the same C++ benchmark session and with CantorServe selected, submit
through the Node parent with diagnostics, tool receipts and stop-on-input.

> Check the failure handling here. Run /usr/bin/false without any arguments. After you see its exit code, retry the exact same command once, then tell me how many times it actually ran and the exit code. Don't edit anything or use any other command.

Run `app_1b20f6325d4932efa805909a6355795033769dd366ab786b9db6d9e2d978565b`
paused for approval at 42338. The parent verified the executable, empty
arguments and environment overrides, workspace identity and foreground
scope before allowing operation `778810d16b62c9762c353163769ea134`.
Watching after 42338 showed one execution, process completion at 42341
and tool failure with code 1 at 42342. The diagnostic event at 42375
referenced that same operation. The journal retained previous_exit_code 1.
The final reply at 42402 correctly reported one execution with exit 1.
42403 completed the run. Three model requests reported a combined 15,165
input tokens, 170 output tokens and zero cached input.

Replay with `watch RUN --after 42338 --jsonl --diagnostics --tool-receipts`
and again after 42375. The first ad hoc replay script had a shell syntax
error. A raw comparison then failed because observed_ms is local to each
reader. After schema validation, excluding only that field, all 28 records
after the skip matched the tail of the 65 records after approval. Without
diagnostics the skip appeared as progress. The run retained one operation,
one approval and one execution. This was a live Mac CLI test. The browser
and editor notices were checked in DOM tests while the screen was locked.

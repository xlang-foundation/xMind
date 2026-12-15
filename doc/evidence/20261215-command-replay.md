# Consecutive command proposals and a deliberate rerun

The [interrupted C++ session](20261215-edge-draft-recovery.md) recorded
the same make proposal twice with different model call IDs. The operator
denied the second proposal. That run remains cancelled.

## Guard and reproduction

The POSIX direct agent now compares consecutive standalone run_command
proposals within a turn. The [guard](../../Native/apps/command_replay.hpp)
requires matching executable and argument values, a recorded operation ID,
a retired process tree and a normal exit with code 0. A duplicate returns a
skip receipt referring to the earlier operation. No approval or second
process is created. The next model request can use the earlier output.
If the same proposal immediately recurs, the turn fails with
`repeated_command`. A different tool or a new turn resets the comparison.
Multi-action batches retain the existing authorization and execution rules.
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

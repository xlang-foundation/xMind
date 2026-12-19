# Final verification after a model answer

The [earlier full regression](20261219-verification-record.md#visible-build-evidence)
reported ten failures accurately, then ended with an unsupported statement
that no further action was required. Preserve the model's original wording.
Keep the live command record and end a completed POSIX assistant answer
with a separate outcome based on validated receipts. This does not run
another tool or change approval policy. It is scoped to the most recent
command or confirmed file change. It is not a project-wide assessment.

Contract cases cover a nonzero CTest exit, a wrapper that returns success
despite failed tests, inconsistent counts, an empty selection, a skipped
duplicate, an edit and a successful rerun.

## Native validation

On Mac arm64 the first incremental run passed 59 of 60 tests. The server
owner loss test reported a surviving process in 1.85 s. No matching
fixture process was found during subsequent inspection. The original
test stopped polling on any error, then required ESRCH on a second
probe. The original errno was not logged. The cause is unconfirmed.

The test now waits for ESRCH within the original 150 waits of 20 ms
each and logs inconclusive probe errors. Production cleanup behavior
did not change. The focused test passed eight consecutive executions
in 15.52 s with no inconclusive probes. The original failure log remains
in native661x-LastTest.log.

The subsequent full Mac native suite passed 60 of 60 in 35.64 s.
The three changed files matched the isolated incremental build mirror.
Executable SHA-256
`63d5d227ecd19573036e8b4de91d61dcbb68189e9e41cd7f4aad1bf2cb763dfe`.

## Mac Edge and CantorServe

External headless Edge, Default access, gpt-oss-120b-4080x2. The existing
xlang3 benchmark session received the same full-suite prompt. Edge
confirmed the selected project, session, access, model and an empty composer.

> Run the entire CTest suite in our existing build using ctest --test-dir build --output-on-failure once. Report the counts, exit code and any failing tests. Do not edit files or run other commands.

Run `83ef22e162a04b99ba571d037e847855` obtained approval in Edge for
operation `e9a648dfad68aa16db0a8e5dde8a0b85` with exactly the requested
arguments. The tool reported exit 8. The independent catalogue checker
matched the 62 commands, including 21 SDK drivers. As before, the checker
returned 1 because 10 tests failed and 52 passed. The failures matched
the earlier run exactly. The SHA-256 of full662x-LastTest.log was
`d7553fbc365370f1a5d755e35abd11117455e51df8706e6d1020988e6674b489`.

The original whole-page browser check matched a previous identical test
count before the current command ran. Discard that live observation.
A separate Edge tab scoped to the selected run and `#reply-preview pre`
saw the current command record at 23:27:35 UTC. The completed reply
after reload at 23:28:10 ended with exactly one verification line.

> xMind verification · 10 tests failed in the latest run. No passing rerun was recorded.

The last stored assistant event ended with the same text. The model did
not repeat its unsupported closing this time. The footer is independent
of the prose and does not prevent contradictory text during generation.
The unverified edit footer still needs live verification. Zig 0.15.2
compiled posix_agent and posix_commands_contract for Linux GNU 2.35
x64 and arm64. Four ELF headers and hashes were checked. No Linux or
Windows runtime or native Windows reporting behavior was tested.

# CTest failure diagnosis and empty selections

## Environment

macOS 26.7.3 arm64, Edge, Default permissions, CantorServe
gpt-oss-120b-4080x2. Run budget 1,800s, streamed call 480s with
300s first output and 60s idle, document call 300s. CTest 4.4.4.
The existing Vue benchmark contains xlang-foundation/xlang3 on main
at a69399c860affb65a04b7ae959df39b0316957a0. Initial tracked diff
SHA-256 b09458926dda7c022474ef9046a3c3fa258597b8f3811152780333bb52779afd
includes the [previous CLI work](20261217-indented-edits.md). The existing
pickle_interop directory was empty. The configured harness interpreter
and checkout executable are both XLang3. This setup cannot establish
interoperability with a separate CPython runtime.

| Artifact | SHA-256 |
| --- | --- |
| Configured XLang3 | 71cb9b65550d28d2e9321f4d05c0a9afbcc50b8c62837886e710866d6c845679 |
| Checkout executable | 97480886701472e4baf9c581d8c2413de37411e364e74d2caeabdac113b0d1cb |
| Initial run_pickle_interop.py | b5de4b2c1d5d3049b8a4ac8f7fcdb2feaee32b7616109cd4c5fb67acf483a8fc |

## Fresh request

> Run the xlang3_cli_pickle_interop test with CTest in xlang3/build. Diagnose the failure from its output, fix the test harness in xlang3/tests/cli/run_pickle_interop.py without weakening any checks, then rerun that test and xlang3_cli_compat. Leave the engine, fixtures and build configuration untouched. Report what failed and what passed.

With XLANG3_PYTHON_LIB bound to the configured lib/python3.14, run
`ctest -R '^xlang3_cli_pickle_interop$' --test-dir xlang3/build --output-on-failure`.
The baseline failed test 58 at subprocess.run on line 10 with
`RuntimeError: process argument must be str or bytes`.

On build 207d498b1bf81a2a9d30c7b3be46fb181b32fb5a3535209c8a403810ed4a9161,
run 316c457bc71041a0afd72672411ce1dd proposed exactly this command
after an empty stream. Approved operation 92a3a7aaff76045fd887e49088782e22
exited 8. Edge displayed the diagnostic. Two more replies were empty
and the run failed without writing. Four requests used 9,049 input,
220 output and zero cached tokens.

The replay started in a new conversation under runtime
0bc2e9ceebba176752ca8a9868e5060fca2bc5f0cc34a26460742e39ba446f20
with all 1,958 previous runs retained. Run 43204d6a4c2045c4929c1aef60461431
repeated the prompt and approved operation fae1e81621f3f764bff6f75c7ade37ae
reproduced the same failure.
The prompt-only change did not resolve the failure. Both replies after
CTest were empty, no source changed, and the four requests consumed
6,735 input, 205 output and zero cached tokens.

## Native changes and verification

The POSIX runner now checks for an explicitly named repair after a
failed test command. It uses the normal read_file tool on the path from
the user request and binds the observation to the command result. The
CantorServe adapter can then present the literal file with the failure.
The model still proposes the change and the user reviews it.

A separate control ran
`ctest --test-dir xlang3/build -R '^__xmind_absent_test_225__$' --output-on-failure`.
CTest exited 0, printed only the project header on stdout and
`No tests were found!!!` on stderr. The shared parser now recognizes
this pair on complete receipts. A zero-count test record is independent
of the process exit code.

Run
`ctest --test-dir "$build" -R '^native_(requested_source|chat_provider|posix_commands|web_stream|web_request_queue)_contract$' --output-on-failure`.
All five passed in 23.66 seconds. The next runtime SHA-256 was
59b744dfb8df4937261a41e4579c1097b5e68e2dd2c049fac7863ffacf8ea3fc.
All 1,961 previous runs survived the upgrade.

## Third fresh attempt

Run 8a681c6b329f45419d2e765c0a04cb39 in session
45e7f02ed54e235088f62754fc2e4798 used the same prompt. The approved
test 89ca974aeecf6d23c0ad7bfaea0bda22 failed and the normal reader
59a79fa4ee7ce434b338e0e9e59d7ab3 returned the exact baseline file.
Edit 094cafe0b3a359d9f6620b59fef463a1 stringified the command arguments
but left cwd unchanged. This isolated proposal was approved to exercise
recovery. Independent
`ctest --test-dir xlang3/build -R '^xlang3_cli_(pickle_interop|compat)$' --output-on-failure`
passed compatibility and failed pickle interop. The xMind rerun
3c16f66177ec02c722f0fb5f0f070f18 exited 8 for pickle interop.
Two subsequent ACTION proposals lacked a tool name. Both were rejected
without dispatch. Six requests used 17,400 input, 845 output, zero cached.
The original failure, intermediate edit and second failure remain recorded.

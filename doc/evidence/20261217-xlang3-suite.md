# xlang3 build and full CTest inventory on macOS

External Edge, Default permissions, CantorServe gpt-oss-120b-4080x2,
vue-benchmark session `c9966abd63a2f6b97512025f494c3fa5`. This continues
the [two-test trial](20261217-xlang3-library.md) on the same Mac and binary.
The production source checkpoint was 1886bf96. The benchmark was the
existing xlang-foundation/xlang3 checkout at
`a69399c860affb65a04b7ae959df39b0316957a0` with a prior --version-json
change. The ordered tracked-file digest was
`089b0433d777ea3142689e9273e0fcf750b96b586e62d667cb55837582abfd7a`
using `git ls-files -z | xargs -0 shasum -a256 | shasum -a256`.

## Configuration and build

The initial Release build listed 62 tests, 30 missing executables and
21 CPython drivers. The repository requires xlang3 for Python tooling.
The operator supplied the SDK path. This is an assisted configuration
and an incremental build. Running both ends of a compatibility comparison
with xlang3 cannot establish interoperability with CPython.

1. “Please reconfigure the existing xlang3/build CMake build from xlang3, setting Python3_EXECUTABLE to /Users/shawn/CantorAI/out/artifacts/cantorai-macos-arm64-fixed-20261125/bin/xlang3 for all test drivers. Use only xlang3, never CPython. Stop after configuration and report any errors. Leave source files unchanged.”
   Run `2f891dda120c49ec83a6b604ea8f8976` received one approval for
   `cmake -S xlang3 -B xlang3/build -DPython3_EXECUTABLE=$SDK`. CMake
   detected version 3.14.7 and exited 0 in 948 ms. SDK executable SHA-256
   was `71cb9b65550d28d2e9321f4d05c0a9afbcc50b8c62837886e710866d6c845679`.
2. “Now build all targets in xlang3/build with CMake, using at most four parallel jobs. Report the result and stop before testing. Leave the source unchanged.”
   Queued run `7ae98ea78b595f57f5e158709358bc71` received one approval
   for `cmake --build xlang3/build --parallel 4`. Exit 0 in 31,460 ms.
   Edge showed 32,768 retained bytes. The full stored stdout was 217,029
   bytes with SHA-256
   `799409cab1252b98b5bcbb50446c050a4e4800a9be3fb20350adc18246a64087`.
   All 62 names remained, every executable resolved and all 21 drivers
   pointed at the selected SDK.
3. “Now run the entire CTest suite in xlang3/build once, serially. Report the actual pass and failure counts and any failing test names. Do not retry or modify source files.”
   Run `a3f3943fb24f2194a98ecf8198bae182`, operation
   `dd95a34029d23f5d4c4228d4105369c8`, took 261,979 ms and exited 8.
   CTest reported 40 passed and 22 failed. The tracked-file digest
   remained unchanged. The failed tests were

```text
6 - xlang3_runtime_isolation_tests (Bus error)
8 - xlang3_static_runtime_shutdown (Subprocess aborted)
25 - xlang3_interpreter_tests (Failed)
29 - xlang3_task_tests (Bus error)
34 - xlang3_os_readlink (Failed)
36 - xlang3_ipc_client (Failed)
37 - xlang3_ipc_pressure_client (Failed)
38 - xlang3_ipc_expression_client (Failed)
42 - xlang3_pydantic_core_schema_gather (Failed)
44 - xlang3_curmodule_probe_import (Failed)
48 - xlang3_cli_ssl_module (Failed)
49 - xlang3_cli_hashlib_module (Failed)
50 - xlang3_cli_argon2_module (Failed)
51 - xlang3_cli_real_native_imports (Failed)
52 - xlang3_xlang1_compat_import (Failed)
53 - xlang3_cli_net_module_server_client (Failed)
56 - xlang3_cli_fixtures (Failed)
57 - xlang3_cli_compat (Failed)
58 - xlang3_cli_pickle_interop (Failed)
59 - xlang3_ipc_lrpc_smoke (Failed)
60 - xlang3_ipc_lrpc_server_exit (Subprocess aborted)
61 - xlang3_ipc_lrpc_backpressure_server_exit (Failed)
```

## Independent check

Capture CTest's `--show-only=json-v1` before configuration and after the
build. Save Testing/Temporary/LastTest.log immediately after the suite.
Run the following from xMind with paths to those files.

```sh
node Tools/check-xlang3-ctest.mjs "$before" "$after" "$build" "$sdk" "$log"
```

The checker matched all 62 commands, names and verdicts, returning 1
because 22 failed. This does not attribute failures to a particular
component. Four crashes and three IPC client failures taking over 60 s
each warrant separate investigation under the selected runtime.

- LastTest.log SHA-256 `bd0ef16da7cbd004ca66e4045f4814b9243768fb23748da8486175418b06405e`
- Stored stdout SHA-256 `d69ce680c0b85cb3a2b8e61767e98c35838a1e526f560115d7a9f118c1150855`

The original xMind parser returned null on the complete stored stdout.
The revised parser returned 40 passed, 22 failed and 0 skipped after
handling padded CTest numbers and exception lines. This check used the
saved bytes without rerunning the project.

## Turn outcome and xMind checks

The model proposed a second run with -V despite the one-run instruction.
The operator denied it in Edge. The turn ended cancelled without a final
report. Edge retained exit 8 and the denied command separately. Two
requests took 7m 18s including approval time, with 7,351 input tokens,
188 output and zero cached input. Instruction compliance remains open.

The original run persisted command output without live process.output
events. The patched POSIX runner publishes a bounded 32 KiB prefix for
foreground commands. Native checks covered output before cancellation,
contiguous offsets, retained bytes, stderr and denial. The first test
build failed on a string/JSON comparison. After explicit conversion,
native_application_cli_contract, native_posix_commands_contract and
native_posix_owner_loss_contract passed in 46.27 seconds. The shared
renderer and browser layout suites passed 302/302. These local checks
do not establish live Edge delivery on the updated binary.

## Updated runtime and Edge verification

Installed 4350aa17 from the isolated Mac build after stopping the managed
cinema server. Binary SHA-256
`8b32ffeb8ea3bbaf3462cc421b4fac1a857c327830047b1c41cf0bbafb4b5ff6`.
The pre-restart backup had no missing or changed runs, operations, events
or inbox records on restart. Restored cinema in Edge with 1,593 entries.
The saved xlang3 turn now displayed 62 tests, 40 passed, 22 failed and
exit 8 in Edge. CLI outcomes agreed. Tools/check-session-usage.mjs
verified 5 turns, 10 request totals and all 10 dispatch limits.

Using /new in the same workspace with Default permissions and CantorServe,
the request was “Check live command output for me. Run node -e
`"console.log(Date.now()); setTimeout(() => console.log(Date.now()), 18000)"`
once and report the two timestamps. No file changes.”

- Session `b6af97e080ca149bbd83eaf475e81f5e`, run
  `df4b77f185a146308b7cc2469c773f12`, one approved operation
  `d9c82409d4625bfe54606bdfdb8df822`.
- After 7 seconds the expanded Activity card showed Running and
  1797522337565 with 14 bytes. The command exited 0 after 18,139 ms,
  adding 1797522355569 for 28 bytes. Events 100441 and 100442 had
  stdout offsets 0 and 14. Both timestamps in the reply matched after reload.
- Edge Metrics showed one turn, two requests, zero retries, 3,069 input,
  102 output, 0 cached input and 3,171 total. Per-request receipts were
  1,406/62/0 and 1,663/40/0. Model time was 68.0 s, turn time 91.2 s.
- This covers short foreground output. The live prefix is bounded and
  cannot show later lines of a long build once exhausted.

## Retry handling and a fresh selection

For the full run, 768 bytes of trailing stdout contained 17 of 22
failure names. The new one-page limit for recognized CTest failures
(2,048 bytes) contained all 22. Longer reports still need paging. This
comparison does not prove why the original model proposed another run.

The guard handles explicit standalone English no-retry phrases for
failed exits in one turn. It recognizes the same arguments and, for
recognized CTest results, a single appended verbosity or output-on-failure
option. It is not a general command equivalence or intent classifier.
Native contracts verified the appended -V case, allowed verbose retries
without the restriction, a different test selection, and both ends of
a synthetic 24-failure list. All three native contracts passed in 47.56 s.

The updated Mac binary had SHA-256
`7c83e8a4cb37281e6ea3417b6d10a2ee2c1687a234f96be8d34b3e0720a3d3bf`.
The second restart preserved the same four tables and CLI usage checks
matched both timestamp requests. Cinema again showed 1,593 records.

In Edge, Defaults and CantorServe, session `fb87bcec0ebd3ed1a43b9913d8268126`:

“Run only CTest cases 42 through 51 in xlang3/build once, serially.
Report the pass and failure counts, all failing test names, and the exit
code. Do not retry or modify files.”

- Run `ad1794c48d674dcdbbe7e12ad0ba51d4` launched only
  `ctest -I 42,51 --test-dir xlang3/build -j1` after approval. No duplicate
  proposal reached the guard. The UI displayed 275 bytes including the
  first failure and the start of case 43 while still executing.
- Operation `814f37a1d549d05c2998a41ab0efcc6b` had 18 output events,
  1,690 stdout bytes, exit 8 and 2,341 ms elapsed. Tracked sources
  retained the original digest. The reply matched all six names and
  IDs (42, 44, 48, 49, 50, 51), 4 passes, 6 failures and exit 8.
- Add `42,51` after the saved log argument to check this selection.
  LastTest.log SHA-256 `13220d2acf70d9644540afa104e5e845038610d5ead150f5cd20d7167e7c33ab`.
  Both an incorrect range of 41,50 and an unscoped full-suite check
  rejected this log. The original full log still verified 40/22.
- Two requests used 1,396/124/0 and 2,549/147/0 input/output/cached.
  Edge displayed 3,945/271/0, 4,216 total, 114.6 s model and 121.3 s
  overall. The successful reporting turn retained the failing exit.

“From that result alone, which test numbers passed, and what percentage
of the selected tests failed? Answer without running any commands.”

Run `c1c930e510cb43f3b6712c37307a4744` completed with zero operations.
It correctly identified 43, 45, 46 and 47 as passed and 60% as failed.
Its single request used 2,887/118/0. Session Metrics showed 2 turns,
3 requests, 0 retries, 6,832 input, 389 output, 0 cached, 7,221 total,
179.1 s model time and 185.8 s overall. This does not qualify a full
suite rerun or a fix to the benchmark itself.

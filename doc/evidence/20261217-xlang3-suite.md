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

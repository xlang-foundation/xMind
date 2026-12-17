# Live CTest reporting and scope in Edge

External Edge on macOS 26.7.3 arm64, vue-benchmark, Default permissions,
CantorServe gpt-oss-120b-4080x2. The existing xlang3 checkout was at
`a69399c860affb65a04b7ae959df39b0316957a0` with a previous change to
src/xlang3.cpp. Git diff SHA-256 was
`f82c97f8b7efad17dea4692f57a721199d138d399ffadcecd92fc30bdf125348`.
The test executable SHA-256 was
`97480886701472e4baf9c581d8c2413de37411e364e74d2caeabdac113b0d1cb`.
The build lists 62 tests and lacks some executables. Only the first two
are covered here. The [parser evidence](20261217-ctest-reporting.md)
identifies CTest 4.4.4 and the first deployed binary.

## Three turns on fcc9c009

Session `5bb5a35bcc4bbae8f2b6f5324f9812b8` began with /new.

1. “Run the first two CTest tests in the existing xlang3/build directory and tell me which passed. Leave the source files unchanged.”
   Run `d7da9acf08164853a355fc53d744fbad` proposed
   `ctest -j 2 --output-on-failure` in the workspace root. Denied because
   parallelism does not constrain the test range and the directory was missing.
   CLI watch exited 130. No process ran.
2. “Please run exactly ctest --test-dir xlang3/build -I 1,2 --output-on-failure and report the counts and any errors. Do not change files or retry.”
   Run `608666d844cd4ad6a4fcf71635dcc747` received one approval. Edge
   showed exit 8, zero passed and two failed before the model answered.
   Both failed to initialize site. The CLI outcomes command recorded the
   same counts for operation `b1edcc0ab15c57f5e6a8624490495ddc`.
3. “Rerun those same two tests with XLANG3_PYTHON_LIB=/Users/shawn/CantorAI/out/artifacts/cantorai-macos-arm64-fixed-20261125/bin/lib/python3.14 only for this command using cmake -E env. Report the new result without changing any files.”
   Run `6b680c33bab047588ac9d41920a70d3c` received one approval for
   the same arguments under the specified environment. Both tests passed
   with exit 0. Edge showed the counts live and in recorded actions.
   CLI outcomes after restart matched operation `fbfe057dc90eaf2d18247aa29da96228`.
   This was assisted recovery. No global environment change was made.

The independent check ran build/xlang3 directly from xlang3/build with
each of ../tests/cli/import_errors.py and ../tests/cli/bytes_split.py.
Both failed without the library and printed their pass markers with it.
The failed and passing CTest LastTest.log files were saved separately.

| Turn | Elapsed ms | Request input / output / cache / ms |
| --- | ---: | --- |
| 1 | 44042 | 1636 / 41 / 0 / 33790 |
| 2 | 80858 | 1419 / 50 / 0 / 29634 and 2148 / 87 / 0 / 45399 |
| 3 | 140572 | 2542 / 171 / 0 / 71457 and 2948 / 84 / 0 / 60300 |

Metrics showed 10,693 input, 433 output and zero cached tokens.
Tools/check-session-usage.mjs verified all five requests after restart.
The command limit was 480 seconds. The two runtime replacements preserved
previous runs, operations, events and inbox rows. The owned cinema server
was stopped and restored through Edge each time, with 1,593 entries visible.

## Fresh request after adding CTest guidance

The regression first failed on missing scope guidance. An intermediate
build placed the guidance before the command classification and failed to
compile. After moving it into the command path, native_requested_source_contract,
native_posix_commands_contract and native_chat_provider_contract passed in
15.31 seconds. Deployed runtime SHA-256 was
`a13b6f634d3fa717cae2215ac37932f4f919bf57b0dc393470b82df283e8fc3f`.

In new session `327e7343dea0b847324cf6f8159ec9f2`, repeat the first
prompt verbatim. Run `6034c2c053704fecbcf202823e6f7ef6` proposed
`ctest -I 1,2 --test-dir xlang3/build` on the first request. Approved once.
Edge reported exit 8 with two failed tests. Without the temporary library
setting, both failures were expected. The independent CTest LastTest.log
confirmed the same missing site module twice. The Git diff and executable
hashes matched the baseline. This comparison demonstrates a correct
proposal in one session. Model guidance cannot enforce scope on its own.

The final answer said neither test passed. Edge retained one failed
command and the two failures after reload. SQLite still showed one
operation. CLI outcomes reported exit 8 in 341 ms and the same counts.
The turn elapsed time was 84,528 ms. Request input / output / cache / ms
was 1696 / 54 / 0 / 34773 then 2381 / 40 / 0 / 42817. The CLI usage
check matched both requests and their dispatch limits.

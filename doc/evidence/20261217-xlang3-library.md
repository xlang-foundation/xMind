# Approved xlang3 commands and CTest on macOS

The [original Edge run](20261217-ctest-edge.md) selected the right cases
but exited 8 when xlang3 could not find site. A one-off environment
override produced a pass. This run repeats the original user request with
no override or command-line coaching.

The POSIX runner now forwards the server's canonical standard library
directory as XLANG3_PYTHON_LIB to foreground workspace commands resolving
to xlang3 or ctest. It records the variable in the approval and uses the
same value for dispatch. The reviewer sees the path in Edge. The caller's
environment is not forwarded. This also applies to CTest outside xlang3
projects. Wrappers such as make do not receive the variable.

## Verification on the Mac

Use the existing vue-benchmark workspace, external Edge, CantorServe
gpt-oss-120b-4080x2, Default permissions and /new. Session
`c9966abd63a2f6b97512025f494c3fa5` used macOS 26.7.3 arm64.
The xMind binary SHA-256 was
`d84a6c2807149b714189ecee495af1b34b3aebb98b15ec231315ea937243c400`
and chat.js was
`959957b9354c1973a55bf2814d825a79851c32b35305d379f0ab2361f07200d2`.
The managed restart preserved all previous runs, events, operations and
inbox records. The cinema server approval recorded an empty environment
list and the restored catalogue showed 1,593 entries.

1. “Run the first two CTest tests in the existing xlang3/build directory and tell me which passed. Leave the source files unchanged.”
   Run `9f4fed6d13ef4e8aaa50536a93be929b` proposed
   `ctest -I 1,2 --test-dir xlang3/build` with the configured library.
   One approval for `b90e279b1bd529f9f003119235af2d57` led to exit 0
   in 388 ms. Edge displayed two passes while waiting for the second
   model request. CLI outcomes agreed. CTest LastTest.log independently
   showed import-errors-passed and bytes-split-passed, both Test Passed.
   The final answer named xlang3_import_errors and xlang3_bytes_split.
2. While the answer was pending, queue “Now run xlang3/tests/cli/bytes_split.py directly with the built ./xlang3/build/xlang3 executable and tell me the actual output. Leave the files unchanged.”
   The inbox assigned this request to `238196a0cbcd252caaa597aa536ddd17`.
   The proposed executable was ./xlang3/build/xlang3 with one argument,
   xlang3/tests/cli/bytes_split.py. Approval of operation
   `963c8fa22854716f94a2e7b153f29d26` yielded exit 0 in 116 ms.
   Reloading Edge during the second model call kept the selected command
   result and elapsed time. A separate invocation with env -i, PATH=/usr/bin:/bin
   and the approved library produced byte-identical stdout, bytes-split-passed
   followed by LF. The CTest and direct limits were 480 and 120 seconds.

The executable, both test inputs and the original src/xlang3.cpp diff were
unchanged. The xlang3 revision, binary and diff hashes match the previous
[comparison](20261217-ctest-edge.md). This covers two cases, not the full
62-test suite or an installed Linux or Windows package.

## Regression checks

The initial native check failed because the proposal lacked the configured
library. The new probe compares the recorded value to the actual child
environment with a conflicting parent value and a private sentinel.
A separate command checks that neither variable leaks into other tools.
The UI test first failed on the missing path, then verified control-character
escaping and omission of unrelated values.

- CTest selection `^native_(posix_commands|posix_owner_loss|application_cli)_contract$`
  passed 3/3 in 46.27 seconds in the existing Mac incremental build.
- `node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs`
  passed 302/302.

## Session metrics

Edge and CLI usage matched after reload. The two completed turns had four requests, 8,216 input tokens, 191 output tokens, zero cached tokens and zero retries. Each turn had one command.

| Run prefix | Elapsed ms | Request input / output / cache / ms |
| --- | ---: | --- |
| 9f4fed6d | 76864 | 1696 / 54 / 0 / 38680 and 2135 / 24 / 0 / 32649 |
| 238196a0 | 100470 | 2027 / 94 / 0 / 51345 and 2358 / 19 / 0 / 40584 |

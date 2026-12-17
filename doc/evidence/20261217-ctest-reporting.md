# CTest result reporting on macOS

On macOS 26.7.3 arm64, the original native regression failed with
`CTest older summary` (CTest exit 8). The parser now checks numbered result
rows against the single overall summary, elapsed time and any failure or
skip lists. Missing, conflicting or unsupported output yields unknown counts.
Reported counts do not authorize actions or replace the observed exit code.

## Reproduce the runner comparison

Use the existing disposable CTest scratch location with no preexisting
CTestTestfile.cmake. The local fixture was

```cmake
add_test(ok "/usr/bin/true")
add_test(bad "/usr/bin/false")
add_test(skip "/usr/bin/false")
set_tests_properties(skip PROPERTIES SKIP_RETURN_CODE 1)
add_test(off "/usr/bin/true")
set_tests_properties(off PROPERTIES DISABLED TRUE)
```

Run `ctest --test-dir "$scratch" -R "$pattern"` with separate stdout and
stderr. Pass the full stdout bytes to `agentflow::reported_tests::footer`
from `Native/include/agentflow/reported_tests.hpp` in a C++20 harness.
CTest 4.4.4 produced the following observations.

| Pattern | Exit | Passed | Failed | Skipped including disabled |
| --- | ---: | ---: | ---: | ---: |
| ok | 0 | 1 | 0 | 0 |
| ok\|bad | 8 | 1 | 1 | 0 |
| ok\|skip | 0 | 1 | 0 | 1 |
| ok\|off | 0 | 1 | 0 | 1 |
| ok\|bad\|skip\|off | 8 | 1 | 1 | 2 |

CTest reported 67% over three cases on the last row. One of those three
was skipped and a fourth was disabled. xMind accounts for all four.
The two passing native contract rows also parsed as two passes.

## Focused verification

Build targets `xmind` and `xmind_posix_commands_contract` in the existing
incremental Mac build based on bbd9835e with these changes. Check with
`ctest --test-dir "$build" -R '^native_(application_cli|posix_commands)_contract$' --output-on-failure`.
Both passed in 43.60 seconds. The CLI contract uses a controlled backend.
The renderer and Activity tests passed 301/301 with
`node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs`.
These checks did not deploy a new runtime or exercise a live model.

| Input or build | SHA-256 |
| --- | --- |
| CTest | 85749beb8a358e53db4ee86009136834ddaa873bbc2278c9913aeb2ea4b34107 |
| reported_tests.hpp | a7cbe4ae8d2257162a41387aee1a1ba8f0c4a6590898be38ba010d746a151f31 |
| xmind | 2a2ba1f201f2b019105b8b57aa972d9adc700eb3fa5cb5075d4ed5a77c5a037c |
| xmind_posix_commands_contract | 95c99c374ef114be88d37c33aa94b53702f0a39fc57dcf070b90b74f6514c220 |

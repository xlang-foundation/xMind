# Compare CTest failures with visible build outputs

[The previous run](20261219-ctest-followup.md#checking-the-consumer-of-a-package-suffix)
read the loader but inferred a filename mismatch. This check adds a current
workspace observation to the saved test diagnostic.

## Scope and data boundary

On POSIX, a scoped read-only CantorServe GPT-OSS investigation of the
actual build or build output can reuse the previous verified CTest
operation. The command must run in the workspace root with an explicit
single-component `--test-dir`. Do not infer a path from test output.
For a simple missing module name, use the existing list_files path and
Activity events to check visible direct children, standard configuration
subdirectories and their modules, plugins, lib or bin directories.
The limit is ten listings of at most 64 entries each. No recursive walk,
binary loading, command execution or additional provider request is needed.

The model receives only the host type, relative directory paths, matching
library filenames and truncation markers alongside its earlier diagnostic
when assessing the evidence. Search selection does not need the inventory.
A missing entry is not proof that the file does not exist. Hidden, linked
and inaccessible files may be omitted. A directory listing does not
establish which paths the process searched or which binary was loaded.

## Verification

Mac arm64, macOS 26.7.3. The first compilation failed on dependent JSON
member templates. Declaring the directory result as JSON resolved the
error. The incremental validation build passed all 60 native tests in
38.06 seconds with `ctest -j3 --output-on-failure`. The command contract
covers unsafe paths, duplicate directory arguments, unrelated entries,
nested config directories and partial listings. The HTTP peer verified
the filtered fixture data in a diagnostic retry. Native executable SHA-256
`2b77d328f14dc97a7e370928f0e0ed29dd5667550cd89b78e3ba89e8660c55c9`.

Zig 0.15.2 produced 14 objects with the [cross-compile procedure](20261217-cross-transport.md#repeat-from-xmind-with-zsh)
using C++20, -fexperimental-library and -g0. Build chat_provider and
chat_provider_contract on all three targets. Add windows_workspace and
workspace_tools_contract on x86_64-windows-gnu. Add posix_workspace_files,
posix_validation and posix_agent on x86_64-linux-gnu.2.35 and
aarch64-linux-gnu.2.35. The first Linux validation compile lacked curl
headers. The remaining builds used a temporary curl-only include link to
the 8.7.1 headers. No Mac system include directory was added to Zig's
include search. LLVM identified four x86-64 COFF, five x86-64 ELF and
five AArch64 ELF objects. All 14 local object hashes rechecked. No target
application was linked or run in this cross-compilation exercise.

## Live Edge run

Reused the existing xlang3 checkout at
`a69399c860affb65a04b7ae959df39b0316957a0` with prior changes retained.
The pre-trial tracked SHA-256 inventory has digest
`1357241a8a3a24ddef11f3c5fcf3d22864808adc677d1f65eefd3da67799e890`.
External Microsoft Edge headless used Default access and CantorServe
gpt-oss-120b-4080x2 in session `7dc7455be8a9659eeed4fce14d94a429`.
Run `84ddc67e60ae4f189198547ee209c053` used the same ten-minute budget.

> Diagnose xlang3_curmodule_probe_import again. Inspect the project and check your previous recommendation against the actual build. Give a concise correction with line references and one proposed fix. Read only, no edits or commands.

A second Edge page selected the same run and checked the Activity history.
It showed build, build/modules, build/Release and build/Release/modules.
All four list_files calls completed before the first provider call. The
saved-test notice was visible and the number of runs did not change.

The initial module search found the four code matches. An invalid
selection at sequence 8413 triggered a single stream retry without
dispatching the rejected action. The retry found the suffix and the
next read opened src/import/native_package_loader.cpp:109–156. Edge
clock sampling during the wait yielded 185 visible model samples over
15 seconds. The maximum turn refresh interval was 1,640 ms.

**The turn timed out.** The eighth request had 259,316 ms left in the
run. It began streaming after 186,928 ms and timed out during the body
at 259,359 ms. The partial text identified the correct macOS suffix
and the skipped top-level copy. It also incorrectly assumed the script
directory was the loader root, then suggested a platform-specific copy.
Compare src/runtime/runtime.cpp:332–338,821–833 and the generated Ninja
rule. No final answer was recorded, no operation rows were created and
the tracked checkout inventory matched. This does not qualify diagnosis
or repair. The first seven requests reported 20,482 input and 300 output
tokens with zero cached. The last request had no usage frame.

The initial Edge replay audit wrongly expected unavailable TTFT for the
last request. The timeout event carried the measured timing without a
rejected_attempt field. Tools/check-edge-usage.mjs now verifies the
immediately following failure in the same run, the terminal attempt,
the received output flag and the measured time before accepting this
fallback. Repeating checkEdgeUsage in Edge matched 45 turns, 127 requests,
18 retries, 17 failures and 3 cancellations. The session has at least
414,767 input and 13,649 output tokens. The check did not substitute
zero for the unreported final request.

## Local lookup before model dispatch

On macOS arm64 the incremental validation build passed 60 of 60 tests
in 35.65 seconds with `ctest -j3 --output-on-failure`. Executable SHA-256
`69dd025b35a6196c2761a575de459173671c22594122c90d8641d88ee84686cd`.
The requested-source contract checks the exact search and read arguments,
multiple matches, restricted instructions, mismatched permissions, missing
diagnostics, repeat projection and isolation from a different question.

Run `ecf182ed86df4f7e8737567f83227c9f` repeated the prompt above through
external headless Edge on this Mac with the same session, provider and
access mode. The POSIX runtime restored the recorded failure at event 8934.
Four directory listings, a search for the named test and a read of
CMakeLists.txt completed at events 8936–8946. The first model call started
at 8948. This removes two model decisions from the previous run. It does
not guarantee an equivalent reduction in total latency.

A second Edge page showed the four listings, a partial search with one
visible match (2,693 files, 14 skipped) and CMakeLists.txt lines 687–734.
The model then searched for the module and selected the importing test.
The Activity timer advanced from 16 to 32 seconds across 185 samples
with a maximum refresh interval of 1,397 ms.

Edge observed completion at 21:38:31 UTC, about 231 seconds after Send.
The three provider receipts report 10,127 input, 535 output and zero
cached input tokens. The session audit matched 46 turns, 130 requests,
18 retries, 17 failed turns and three cancellations. No operation was
created. The tracked file inventory still matched the pre-trial hashes.

**Accuracy failed.** The response recommended removing the package suffix
without inspecting the loader in this turn. On Apple platforms
src/import/native_package_loader.cpp lines 128–129 and 146–147 already
accept the observed name. Choosing the importing script left the other
search matches unexamined. The suffix check currently depends on selecting
a CMake definition first.

Independent review found the library in build/Release/modules and absent
from build/modules. CMakeLists.txt lines 600–619 guard the copy with
`if(NOT PROJECT_IS_TOP_LEVEL)`. The generated build/build.ninja lines
3746–3758 show a no-op POST_BUILD. Compare src/runtime/runtime.cpp
lines 332–338 and 821–833 for the default roots relative to the runtime
library. The layout mismatch remains a hypothesis pending a controlled
fix and rerun. The read-only request did not authorize either.

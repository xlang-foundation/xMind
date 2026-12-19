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

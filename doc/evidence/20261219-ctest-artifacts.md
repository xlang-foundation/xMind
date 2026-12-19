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

## Checking the observed library name against source

Reused the same read-only prompt, checkout, session, access mode, model and
external headless Edge on this Mac. Both incremental builds used the
existing validation tree and `ctest -j3 --output-on-failure`.

1. Build `691bc228c3d737607deba2f1b45623e1e996f0fed666dd32094a8f201697a31c`
   passed 60 tests in 35.89 s. It labeled literal CMake output definitions
   in search results and compared quoted suffixes on numbered source pages
   with the current artifact listing. Run `469cf5d639ca44d1ac91d7f3e84e1912`
   failed at event 9314. Both attempts to select the missing module
   returned invalid actions. Neither was dispatched. Zero operations.
2. Build `df9cc000a5b82bd6cd83cca2e44dc55a3d5ce6c6b87dad7eed32f6674e48ac4b`
   passed 60 tests in 35.71 s. For an already authorized project inspection
   the local lookup can now search for a missing module corroborated by a
   visible library with one distinct compound suffix. It reads a unique
   matching literal CMake definition and checks the returned page again
   before searching for the complete suffix. These three additional
   read-only calls use the same cancellation, workspace and deadline checks.
   The model still chooses among consumer locations. Truncated definitions,
   conflicting suffixes and changed source are covered by the contract.
   A quoted suffix is a string match. Its presence alone establishes
   neither active platform behavior nor an actual search root.

Run `cd8fe8b702c1492d8796f46ef590ff42` restored CTest evidence at 9317.
Edge Activity showed CMakeLists.txt lines 687–734 and 588–635. The three
searches showed one, four and seven visible matches respectively. All
were partial with 2,693 files and 14 skipped. The first model decision
opened src/import/native_package_loader.cpp lines 112–159 (event 9351).
An independent Edge tab recorded 185 timer samples over 16 seconds,
maximum gap 1,393 ms.

Edge observed completion at 21:50:23 UTC after about 309 seconds. Two
provider receipts reported 7,785 input, 1,228 output and zero cached
input tokens. The Edge audit matched 48 turns, 134 requests, 19 retries,
18 failed turns and three cancellations. No operation was created and
the tracked file hashes matched the earlier inventory.

**Partial correction, accuracy still failed.** The answer abandoned the
rename, correctly cited CMakeLists.txt lines 613–618 and identified the
skipped copy. It conflated the output directory with the copy destination.
The registration in build/CTestTestfile.cmake line 93 uses build/xlang3,
also visible in build/build.ninja. Its adjacent modules directory is
build/modules. The library is already in build/Release/modules. Reversing
the guard would also disable the copy in nested builds. No proposed edit
was applied or tested.

Zig 0.15.2 cross-compiled chat_provider.cpp and requested_source_contract.cpp
for x86_64-windows-gnu, x86_64-linux-gnu.2.35 and aarch64-linux-gnu.2.35,
plus posix_agent.cpp for both Linux targets. The same C++20 flags as above
produced two COFF and six ELF objects. All eight hashes rechecked. These
checks do not qualify target linking or execution.

## Registered test executable and output directories

A POSIX read-only inspection of actual build outputs can look up the
named test in a CTestTestfile.cmake already visible at the validated
CTest build root. The lookup uses the existing read_file path with one
line of context. A unique, single-line generated registration must name
a workspace absolute command matching a file already seen in the bounded
directory listings. No command, argument or derived path is executed or
opened. The model receives the relative registration and line number,
relative executable path, parent and listed child directories. Arguments,
unrelated names and the absolute workspace prefix stay local. A visible
command file does not establish runtime search order or a successful load.

The native command contract covers duplicate and absent registrations,
mismatched names, foreign and traversal paths, absent files, crossed
receipts and unrelated data. The macOS incremental validation build passed
60 of 60 tests in 35.95 s with `ctest -j3 --output-on-failure`. SHA-256
`8a75ebd721cd3d8c277f9550a18f53ba49944acdf0e536e7ec225480c143da99`.

Run `cc0c8738e70445af9bec70eaf394b14c` repeated the same prompt in
external headless Edge with the same session and model. Activity showed
build/CTestTestfile.cmake line 93 (event 9838). The first model selection
read src/import/native_package_loader.cpp lines 112–159 (event 9854).
The receipt hashes matched the checkout independently. A second Edge tab
sampled the timer 185 times from 23 to 39 seconds with maximum refresh
interval 1,476 ms.

Edge observed completion at 21:59:29 UTC after about 312 seconds. The
provider reported 7,941 input, 1,340 output and zero cached input tokens
across two calls. First token times were 59,525 and 202,564 ms. Edge
matched the journal for 49 turns, 136 requests, 19 retries, 18 failed
turns and three cancellations. Zero operations. The tracked checkout
inventory still matched its initial hashes.

**Accuracy failed.** The response located the executable and distinguished
build/modules from build/Release/modules. It then assumed a multi-config
build and suggested replacing the test command with a target expression.
The generated registration already uses build/xlang3. CMakeCache.txt
records Ninja and Release. In build/build.ninja, line 2635 links xlang3
at the build root, line 3746 links the package in Release/modules and
line 3753 sets its POST_BUILD to a no-op. There is no build/Release/xlang3.
The proposed change does not address the skipped copy. The answer also
moved the test registration by a line in its displayed patch. Preserve
this as a failed recommendation even though the turn completed.

Zig 0.15.2 compiled chat_provider.cpp on x86_64-windows-gnu and both
Linux targets above, and posix_agent.cpp and posix_commands_contract.cpp
on each Linux target. LLVM identified one x86-64 COFF, three x86-64 ELF
and three AArch64 ELF objects. All seven hashes rechecked. This verifies
compilation only. The registration lookup currently runs on POSIX.

## Generated link rule for the observed library

For a scoped POSIX build inspection with a registered command, xMind
can now inspect a visible build.ninja when the listings identify one
library output. The file uses the ordinary workspace snapshot, size
limit, cancellation and Activity receipt. The local parser accepts a
literal single-configuration CMake Ninja header, a unique shared or
module library link edge and a matching TARGET_FILE. It distinguishes
a literal POST_BUILD = : from a command whose effects are unknown.
Do not infer that Ninja actually executed the edge. This lookup does
not interpret Ninja variables, read includes, execute commands or
forward flags and command bodies. Other generators and ambiguous output
layouts do not provide this evidence.

A new HTTP fixture initially failed compilation because of the default
C++ raw string delimiter. After using a named delimiter the incremental
Mac arm64 build passed 60 of 60 tests in 35.71 s with
`ctest -j3 --output-on-failure`. The contract covers conflicting targets,
duplicate bindings, continuations, missing fields, no-op and non-empty
commands. The HTTP peer checked the provider message for the generated
rule and line number. Executable SHA-256
`c3093307e31853ef8a5557577c0dfdde11504337db83933b5fd66ab67bada2ab`.

Run `0e43a92976e04919acd4c334f1a459d0` repeated the read-only prompt in
the same external headless Edge workflow, session, model and checkout.
Activity showed build/CTestTestfile.cmake line 93 and build/build.ninja
lines 3746–3759, events 10199 and 10201. Both file hashes matched the
checkout. The first provider selection opened the native loader at 10218.
The independent Edge timer check recorded 185 samples from 24 to 40
seconds with a maximum refresh gap of 1,063 ms.

Edge observed completion at 22:08:10 UTC after about 288 seconds. Two
provider receipts reported 8,053 input, 1,050 output and zero cached
input tokens. The Edge audit matched 50 turns, 138 requests, 19 retries,
18 failed turns and three cancellations. No operations ran. The tracked
file inventory still matched the baseline.

The answer distinguished the registered executable, library output
directory and intended destination, cited the Apple loader and Ninja
line 3753 and proposed removing the guard around the copy, keeping the
existing nested-build behavior. This is consistent with the inspected
build. The configured OUTPUT_NAME at line 604 excludes the platform
extension. The response wrote the final filename there. It also inferred
runtime search behavior without reading the runtime initialization in
this turn. This is evidence for a proposed correction only, not proof
that rebuilding or testing succeeded.

Zig cross-compiled chat_provider.cpp and chat_provider_contract.cpp for
all three targets above, plus posix_agent.cpp and posix_commands_contract.cpp
for both Linux targets. LLVM identified two x86-64 COFF, four x86-64 ELF and
four AArch64 ELF objects. All ten hashes rechecked. No target binary ran.

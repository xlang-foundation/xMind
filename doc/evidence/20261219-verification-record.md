# Verification after an edit and a failed suite

## Full regression after the import fix

After the [targeted case passed](20261219-apply-followup.md), the same
external headless Edge session on Mac arm64 sent a new turn on Default
access to CantorServe gpt-oss-120b-4080x2.

> Run the entire CTest suite in our existing build using ctest --test-dir build --output-on-failure once. Report the counts, exit code and any failing tests. Do not edit files or run other commands.

Run `5fa6636a63604ece9cbe4183c46a9942` on xMind 26ecaac5.
Edge checked and approved the exact argument vector for operation
`bee6f38359e29af9583f7c47d8ada609`. The command exited 8. The saved
reply matched the exit code and all 11 failing test names. It ended with
an unsupported statement that no further actions were required. This
prompt was for reporting only. The xMind turn completed and the CTest
suite failed.

The original and post-edit CTest catalogues have 62 registered tests.
An initial checker invocation mistakenly used a catalogue already using
the SDK drivers as its baseline and failed at xlang3_os_readlink. With
the original ctest64baseline.json and ctest589built.json the checker
matched all command vectors and all verdicts in full647-LastTest.log
against the registered inventory, including 21 SDK drivers. The log
SHA-256 was `1d27d3023876ffb920521e4cf7eaaf242a91e710d724a4158a118bd6fac35248`.

The [prior full run](20261219-scoped-repair.md#complete-release-suite)
had 50 passes and 12 failures. The new result was 51 passes and 11 failures.
Only xlang3_curmodule_probe_import changed verdict. The tracked file
hashes still matched the original inventory apart from the approved
CMakeLists.txt change.

## Recording verified outcomes

The prior edit-only response claimed a fix before testing. CommandReplay
previously omitted its execution notice when no command was requested
or attempted. A confirmed write now supplies a saved-change notice in
that case. Both streamed and persisted replies use the same evidence.
An unverified or rejected write cannot trigger the notice. The prompt
distinguishes intended behavior from demonstrated results. A failed
runner with verified counts also includes them in the command record,
and guidance distinguishes reporting from resolving failures. This
does not guarantee that free-form model prose is always accurate.

The initial regression incorrectly expected a second identical failing
command to launch without a change. Eight test cases sharing that
assertion failed. The amended test checks the skipped duplicate retains
the failure, then simulates a confirmed revision and successful rerun.
The final incremental build passed 60 of 60 native tests in 39.23 s on
macOS arm64 with `ctest -j3 --output-on-failure`. Executable SHA-256
`b6150797c74271da34529249456c8e565066bb9b9a87519c9053bf4fca4b7bb9`.

Run `b35969593d334074ab215628837df13d` isolated test 52 through Edge.
Operation `3a0ce7a4d0de6da2b1ee192554d10334` invoked CTest with an
anchored filter on xlang3_xlang1_compat_import. Case 52 failed with
ModuleNotFoundError for xlang1_compat_sample in 0.10 s. Exit 8. An
independent Edge tab saw the notice while the run was active at 22:37:28
UTC and in the saved reply after reload at 22:38:13. Both showed zero
passed and one failed. No unsupported closing was present. This verifies
the failed-command branch in Edge. The edit-only branch needs its own
live run.

## Multiple registrations and an external driver

> Diagnose xlang3_xlang1_compat_import. Inspect the project and check the actual build. Propose one minimal fix with line references. Read only, no edits or commands.

Run `aa91034cf15e4dc1acbd4e03a3f4a307` needed eight provider requests,
including two rejected actions, in about 589 seconds. Two CMake locations
matched the test. The page at lines 739–773 showed only the Windows
registration. The run eventually read the package definition and loader
but assumed the copy ran. It proposed changing the destination. That
would leave the guard in place and do nothing in this build. No edit
was applied.

The updated POSIX lookup can inspect a group of locations in one file
if they span at most 32 lines. The returned page is still bounded by the
existing byte limit. More distant or cross-file locations require a
selection. The link rule is independent of whether an external test
driver can be identified inside the workspace. External driver paths and
arguments stay out of the provider evidence. The command and source
contracts cover nearby and distant locations, order, different files,
empty results, crossed receipts and the external driver case.

After 60 native tests passed in 35.77 s, the validation binary SHA-256 was
`f859e7826e4e0bd00aed63a52caed38a028da2391d3157a0f8a412eb7fe9e66d`.
The identical prompt in run `3b19e3c36f3a4edab2035d675f8c0e80` read
CMakeLists.txt lines 751–776 and 568–615, CTestTestfile.cmake line 109
and build.ninja lines 3704–3717 before the first provider call. A second
Edge tab verified the Activity rows. The three search results were partial.

That turn took two requests in about 266 seconds. It placed the
executable under build/Release and recommended another copy beside it.
The actual executable is build/xlang3. The generated rule at line 3711
has POST_BUILD = : and CMakeLists.txt lines 593–598 guard the copy with
if(NOT PROJECT_IS_TOP_LEVEL). The configured package exists under
build/Release/modules. A duplicate guarded command would not help.

The next revision correlates a literal target reference in the named
add_test with the corresponding argument in the generated registration
and checks the workspace file listing. It labels this as an argument,
without claiming that the external driver executed it. Ambiguous matches
are excluded. The 60 native tests passed in 36.06 s on Mac arm64 using
the isolated incremental build. Executable SHA-256
`4838e35cfb195f6aca77dc4572f90bc782f842216f728a48239af8609f69aa47`.

The same read-only request in Edge run
`5437f0a75b244f0795075f4129bf593e` now identified build/xlang3 and
build/Release/modules correctly. It still attributed the latter to a
copy that did not run, then proposed duplicating that copy inside the
same inactive branch. The proposal was left unapplied. The tracked
inventory still differed only at the previously approved CMakeLists.txt.
The next diagnostic needs to compare the enclosing condition with the
generated rule before recommending an edit. This remains an open failure.

After reload the Edge session showed 61 turns, 164 requests, 23 retries,
20 failed turns and three cancellations. Reported lower bounds were
562,378 input tokens, 23,000 output and zero cached input. The cache
lower bound cannot establish a zero cache hit rate.

## Portability checks

Zig 0.15.2 C++20 compiled chat_provider and requested_source_contract
for Windows x64 GNU and Linux GNU 2.35 x64 and arm64, plus posix_agent
and posix_commands_contract for both Linux targets. llvm-readobj
confirmed the ten object formats and architectures. Dependency files
passed the macOS SDK exclusion check. These checks do not establish
linking, execution, packaging or browser behavior on those platforms.

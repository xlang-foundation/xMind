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

## Visible build evidence

The next change derives a short notice from an inspected CMake Ninja link
edge with a literal `POST_BUILD = :`. It names the link output relative to
the build tree and gives the edge and post-build line numbers. It cannot
establish actual execution or rule out copying by other edges. A present
command with unknown effects gets no such notice. The contract tests also
reject malformed paths and reversed line numbers.

The selected four changed files matched the incremental Mac arm64 source
mirror before and after validation. The Mac build passed 60/60 native
tests in 36.20 s. Executable SHA-256
`c406321dff7bad04faf8939ee342f927841c371b29e0662e4f7959c9752a62b9`.
The first idle-server identity check stopped before restart due to
trailing spaces in the process start time. After trimming the spaces,
the same PID, start time, executable and listener were confirmed.

Zig 0.15.2 also compiled the changed provider unit for Windows x64 GNU
and Linux GNU 2.35 x64 and arm64. Both Linux targets compiled posix_agent
and posix_commands_contract. All seven object headers and SHA-256 checks
passed. No target OS runtime result is implied.

Edge run `1c66da713ef645d494e0e4b342b1a2a2` repeated the same diagnostic
prompt with Default access and gpt-oss-120b-4080x2. The second tab saw the
notice during streaming at 23:06:20 UTC and after reload at 23:07:35.
Both cited build.ninja lines 3704 and 3711, independently checked against
the file. The model proposed removing the condition at 593 and 598. Its
comment about the usual CI configuration was unverified. The local
standalone build was the only configuration under test.

> Apply your proposed fix for xlang3_xlang1_compat_import in CMakeLists.txt. Keep the change minimal and preserve the existing behavior for nested builds. Only edit that file. Do not run commands yet.

Run `45c28ed0900c4c2ba6e99602b1f2d617`, operation
`c7c37dfe4c1849ab9c10f00d9c4e5ebb`. The preimage matched the previous
approved change. Review confirmed a single hunk removing the guard and
dedenting its contents. The resulting file matched the Edge-approved
preview SHA-256 `e17ed14a278d59e782efde72072f8e1bb9a14a06af056953a44b097d7cfc3bb5`.

The edit-only notice appeared in a second Edge tab at 23:11:13 UTC
and survived reload at 23:11:24. It correctly distinguished saving one
change from validating it. Model prose still described the intended
effect as certain before testing. Keep this wording issue open.

Run `28c7ae3627cf4a9bbe502e274375412f` obtained approval in Edge for
operation `76d01b6dd15292cec641848aadbb18c3` to execute
`cmake --build build --target xlang1_compat_sample_package`.
Exit 0 in 2369 ms. The regenerated line 3711 now has a command.
Both build/Release/modules and build/modules contained
xlang1_compat_sample.x3pkg.dylib, SHA-256
`9ac969d7f85d2bbb1074a59feaf5d708c94c583bf4cbb9a73fab7b57a3d62216`.
An independent `ctest --test-dir build --show-only=json-v1` and
Tools/check-xlang3-ctest.mjs matched all 62 registered tests against
the prior baseline including the 21 SDK drivers.

Edge run `0328c0560a6d45868cecb6eb4b466e27`, approved operation
`c7ae33c74de36a83a491dec4a4799a96`, ran
`ctest -R ^xlang3_xlang1_compat_import$ --test-dir build --output-on-failure`.
Exit 0. The saved reply and independently checked case659x-LastTest.log
both showed test 52 passed in 0.33 s. The checker used selection 52,52.

Edge run `bab4794b5c334bd1ae009e53f63a25c4` repeated the original
full-suite request. Operation `a216db6b038b0c88412132f9bff8238b`
was approved for `ctest --test-dir build --output-on-failure`.
The operation successfully dispatched. The command failed with exit 8
after 15,645 ms. The full660x-LastTest.log SHA-256 was
`94f1c69c8055d6378a8da05345561ea14eb43e78d94128989b76e556dbbd082f`.
The independent checker matched the full current catalogue, command
arguments and verdicts. It exited 1 because 10 tests still failed.
The other 52 passed. Only test 52 changed verdict from the 51/62 run.
The outstanding failures are listed below.

- xlang3_static_runtime_shutdown
- xlang3_interpreter_tests
- xlang3_pydantic_core_schema_gather
- xlang3_cli_ssl_module
- xlang3_cli_hashlib_module
- xlang3_cli_argon2_module
- xlang3_cli_real_native_imports
- xlang3_cli_fixtures
- xlang3_ipc_lrpc_server_exit
- xlang3_ipc_lrpc_backpressure_server_exit

The Edge command record and persisted model reply both reported exit 8
and the correct counts. The saved reply named all ten failures but again
ended with “No further actions required.” Prompt guidance alone did not
resolve this. The reloaded session showed 66 turns and 174 requests,
up five turns and ten requests, with retries unchanged at 23. The usage
lower bounds were 605,226 input, 25,027 output and zero cached input.
Only CMakeLists.txt differed from the tracked benchmark inventory. No
nested build or Windows or Linux runtime was exercised in this run.

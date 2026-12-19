# xlang3 Release configuration and Ninja progress in Edge

Follow-up to the [HTTP server crash](20261219-net-review.md). Same xlang3
checkout and build directory in vue-benchmark on macOS arm64. Headless
Microsoft Edge 159.0.4402.72, Default access, CantorServe gpt-oss-120b-4080x2,
session `7dc7455be8a9659eeed4fce14d94a429`. xmind SHA-256
`7c6c9791c8d138373d8f86ba59407b20a72f47437d00ffa0765e1bcb8361b4c2`.
Saved the entire previous build as a private archive before submission.
The tracked source inventory, including the five previous edits, had SHA-256
`8337c4aa40a30ba42bbd0fa007425cb0dbd388c33c238acbb53404a3dbd15514`
using `git ls-files -z | xargs -0 shasum -a256 | shasum -a256`.

## Reconfigure

> Restore the default C++ Release flags in the existing build by running cmake -S . -B build -U CMAKE_CXX_FLAGS_RELEASE once. Only reconfigure. Do not build or edit source files. Report the exit code.

Run `b959aabd8fbc4101ae909491f1f8f178`, operation
`95b993159de23595ba15fc057194367d`. Confirmed executable, workspace and
exact argument list before approval. CMake 4.4.4 exited 0 in 965 ms.
A comparison to the archived CMakeCache.txt showed one changed line.
CMAKE_CXX_FLAGS_RELEASE changed from -O0 -DNDEBUG to -O3 -DNDEBUG.
Confirmed the xlang_vm_loop.cpp object rule in build.ninja picked up -O3.
All tracked source hashes matched the saved inventory.

## Activity counter

The focused test initially showed only Running. The browser now uses
complete Ninja-style stdout counters for cmake and ninja commands.
It shows the counter only during execution, separate from the final
operation result. A partial line, stderr or a different operation cannot
advance it. A skipped, repeated or inconsistent counter suppresses it.
After the retained output limit, the existing observed byte count takes
over. The configured renderer and browser suites passed 670 tests with
no skips in 20.17 s.

## Rebuild

> Rebuild the existing project with cmake --build build --parallel 6 once. No edits, reconfiguration or tests. Report the exit code and any build errors.

Run `0768b35f764f42528301a9ad6db57962`. Event 3062 recorded an
empty action on the first streamed attempt. xMind retried with JSON.
The original attempt reported 4,355 input and 45 output tokens.
The retry reported 4,356 input and 44 output tokens and took 70,030 ms.
Both reported zero cached tokens. The stream had a 300 s first-output
limit, 60 s idle limit and 480 s deadline within a 600 s turn.
Approved one matching operation `9153c5ab782d457ed14525c912c9d3d7`
in Edge. The command had 459,466 ms remaining.

The served layout SHA-256 was
`7bb6944627c4f9b56c2490cb6eb32f153a22b40c80e4f22884b90cec62ac7bbc`.
Activity showed 1 through 74 of 410 in sampled updates before switching
to a byte count. Two compiler processes remained busy during a quiet
period at 218,375 bytes. The follow-up UI keeps the last validated
Ninja step explicitly labeled as a preview beside the growing byte
count. This does not estimate subsequent steps from bytes. The test
covers two successive byte updates, the accessible name and removal on
completion. The revised suite passed 670/670 with no skips in 20.18 s.

## Failed timeout cleanup · R4 and R6 open

Event 3201 marked the operation uncertain after 458,781 ms with exit
137. Event 3202 failed the run with `process_timeout_uncertain`.
Ninja exited. At 18:24 UTC two clang++ drivers (79907 and 80375)
had parent PID 1 and each led its own process group, with clang
children 79908 and 80376 still consuming CPU. Both drivers had the
benchmark build directory open as cwd and were compiling xlang_vm_loop.cpp
for the shared and static runtimes. After checking group membership,
the operator sent SIGTERM to those two groups and verified all four
PIDs had exited. Tracked file hashes still matched the inventory.

Do not grade existing binaries as optimized. The focused server test
and wider suite remain pending. Reproduce cleanup with a command that
starts a second process group, test Stop and timeout with an unrelated
process present, then repeat the real build with sufficient time.
This assisted run does not qualify as an unassisted pass.

After the idle restart the served layout matched the revised file
(SHA-256 `cd3bb56ee01839eda9a1bd09bb81bbe59369508cbd73a3f5451f0a52e3b5e3fa`).
Edge reopened the failed turn and showed 17 turns, 30 requests, three
retries, three failures and one cancellation. Usage totals are lower
bounds. The revised preview label still needs a live long build.

## Interrupt forwarding on macOS arm64

Reassembled 218,375 stdout bytes from process_output_chunks in byte-offset
order. Output ended at [378/410], with no FAILED: or error: line and
zero stderr bytes. The prior receipt reported tree retirement despite
two surviving process groups. The new wait-tree contract reproduced
that false positive before the fix (cancel left a live process).

The group guard now survives SIGINT. The runner allows 500 ms for
drivers such as Ninja to interrupt their own worker groups before
forcing the original group down. Killing the owner also triggers this
sequence through the guard socket. The command keeps its original
deadline and uncertain outcome on interruption.

To reproduce with a single-config Ninja build on macOS, build xmind
and xmind_posix_commands_contract. From the configured build directory run

```sh
XMIND_TEST_CMAKE="$(command -v cmake)" XMIND_TEST_NINJA="$(command -v ninja)" \
  ctest -R '^native_posix_.*(commands|owner_loss)_contract$' -V
```

The wait-tree fixture uses a separate child group and a same-group
worker that ignores SIGINT. The optional real build runs cmake -E env
with Ninja and a rule that runs a bounded worker. Checks include the
worker PID, its separate group, Ninja and CMake. The 60-test run with
these environment variables and -j 3 passed in 44.62 s. Stop removed
worker 90028 and timeout removed 90032. The independent sibling 90018
survived both. Foreground and server owner loss also passed.

Runtime SHA-256
`335f06ba5a24aa99838396b0b25c372a51de6c9d8e12f472c0420977f1477f35`.
After an idle restart, headless Edge reopened the same failed turn and
verified usage against the journal (17 turns, 30 requests). Checked the
tracked source inventory again, then used the operation review form to
record manual cleanup and release quarantine. Operation state became
failed, retaining timed_out and exit 137. The run stayed failed and
the workspace run count stayed 35.

This covers build drivers that forward interrupts. An uncooperative
detached group can still escape. The original group retiring does not
prove every descendant exited. The full optimized build, Linux and
Windows checks remain open.

## Compilation deadline

For POSIX workspace commands the cap is now 1,200 seconds for
`cmake --build`, Ninja, Make and GNU Make. CTest and other CMake
actions retain 480 seconds. Other executables retain 120 seconds.
Every command remains bounded by the turn deadline, including time
spent waiting for approval. A 600-second turn cannot grant 1,200 seconds.

The first new approval test expected the fixture executable instead of
its CMake hard link and waited for approval until CTest stopped the
test at 60.04 s (59/60 passed). Fixed the fixture to compare the
reviewed executable and deny mismatches before asserting. Verified the
1,200,000 ms build and 480,000 ms non-build CMake proposals under a
30-minute deadline by denying both before launch. All 60 tests then
passed in 35.32 s with the real Ninja scenarios enabled. Both scenarios
preserved sibling PID 91927. Runtime SHA-256
`d1a37c461db15125d4682898524bd5de54a1968c68958d92d5e4ae376127102c`.

> Resume the interrupted Release build. Run only cmake --build build --parallel 6 once and report the exit code and any errors.

Assisted Edge run `e1986241cd1e4b4cad60875571e309d2` in the same
session after restarting the idle runtime. Event 3209 recorded a
1,800,000 ms turn deadline. No test or source edit was requested.

The first live proposal `6e809cb32ea7d3fa4e10dfc60c05988a` exposed
a second cap. The tool received the review expiry as its execution
deadline and proposed only 599,744 ms. The observer refused to approve
the mismatch. Stop in Edge cancelled the pending operation and run
without launching the command.

The follow-up passes the monotonic turn deadline separately for builds.
Only execution uses that deadline. The permission waiter retains the
earlier review expiry. The revised test supplies a 10-minute approval
window and 30-minute turn and checks the same two command caps.

The revised suite passed 60/60 in 40.55 s with both real Ninja cases
enabled. Stop and timeout removed workers 94890 and 94908 and preserved
sibling 94867. Runtime SHA-256
`11b743674a7fbc140e6ebb4892af099be3214c6a2e21d92f53b7be723cc10f80`.
After an idle restart, Edge showed the cancelled turn. Resubmitted
the same request once as `65108caba9234a56a97968d5ea0b2398`.

Operation `5128e6772c1550af6003622ada94f4e3` proposed 1,200,000 ms
with 599,587 ms remaining for approval. The shared renderer still
rejected any foreground plan over 600,000 ms. Allow command stayed
disabled. Stop cancelled the pending turn and proposal. Neither attempt
started a build.

The shared renderer now accepts up to 1,200,000 ms only for foreground
nonpersistent POSIX workspace commands with a recognized executable
binding and supported build invocation. Tests reject over-limit builds,
CMake -E, CTest, sh, background and persistent variants and other
profiles or bindings. The configured browser and renderer suites passed
671/671 without skips in 20.17 s. After restart the served chat.js
matched SHA-256
`3bf2efb1d25b2ae725abb89ad4c48546d838f375418dbf5b7ed1a176211a3e51`.
Edge showed the previous cancellation. Repeated the same assisted
request in run `495af45e5dd64ba0a3ebccb9dcdc5fe3`.

Operation `b49759a354e6de01b3833918a0432f7b` matched the canonical
CMake 4.4.4 executable, xlang3 workspace, workspace-command profile
and exact argument vector. The reviewed execution limit was 1,200,000 ms
with 599,064 ms remaining for approval. Clicked Allow command in Edge
once at 18:41:21 UTC. Event 3278 recorded execution and Activity showed
1/33 on the resumed build. Approval and dispatch do not establish success.

## Completed Release build

Run `495af45e5dd64ba0a3ebccb9dcdc5fe3` finished with one process
operation, exit 0 in 927,837 ms, 2,563 stdout bytes and zero stderr
bytes. The final response after Edge reload correctly reported exit 0
and no errors. Requests reported 4,943/49/0 and 4,710/57/0 input,
output and cached tokens. TTFT was 74,374 and 76,811 ms respectively,
with durations of 82,882 and 80,281 ms.

Ninja logged 906,650 ms and 922,934 ms for the shared and static
xlang_vm_loop.cpp objects. Edge sampled 1/33 then 2, 3, 29 and 31.
The last printed line was 32/33. A displayed counter is not the
command verdict. The command exited normally and produced these files.

| File | SHA-256 |
| --- | --- |
| build/xlang3 | `852643da7c586d5e627ca9b6396707c278274d0b1948c0e2db884aa4ef3cf9bd` |
| build/libxlang3_runtime.dylib | `f9bb80a34acd8310923bae658bf7e67a9e15420ae5303c9bfb4ce74bdb689e07` |
| build/CMakeCache.txt | `942c207879d09a6a0aefbb96994db17c1ee068b520fcea4df6d3957e51e0c4a2` |
| CTest JSON inventory | `d05aabf4007d5670492d801b75a3ea9f7a56bd7d0405744e1a63fbfe0e8d825e` |

Confirmed Release -O3 -DNDEBUG, the link to libxlang3_runtime.dylib,
unchanged tracked source hashes and 62 registered tests with 21 SDK
drivers using Tools/check-xlang3-ctest.mjs. The arm64 disassembly
of Interpreter::run_function in the new library reserves 0x17a50
bytes after register saves, down from 0x120630. This is one stack
frame, not the total stack use.

## Focused server test under the SDK driver

> Run only xlang3_cli_net_module_server_client with CTest in build, once with failure output. No edits or retries. Report the result and exit code.

Run `12941f10817c4827a568298bf1c8fdfe`, operation
`ab2547ec298c4d43b708f355b5f5d262`. The observer expected another
argument order and an unanchored selector. Reopened the pending
operation and approved the stricter selection once in Edge.

```sh
ctest -R '^xlang3_cli_net_module_server_client$' --output-on-failure --test-dir build
```

CTest returned 8 in 2,010 ms. The independent checker selected 53,53
and found one failure and zero passes. Saved LastTest.log SHA-256
`c2e922d89271214ed400d62f89b621ec7020042f5f7a7cc5f4839b411cc0e56c`.
The tracked-file inventory remained unchanged. Edge restored the
completed conversation turn, with a command warning and correct exit
code and failed test name. Requests used 4,455/88/0 and 4,380/66/0
tokens (input/output/cached), 76,186 and 64,214 ms to first token and
84,725 and 76,711 ms total.

CTest reported an aborted subprocess and two unclosed buffered file
warnings. Those warnings alone do not establish the cause. The macOS
report xlang3-2026-12-19-110020.ips identifies CTest as parent and
SIGABRT from an invalid free in InstanceFreeList destruction at exit.
Compared both UUIDs from the report with dwarfdump --uuid.

| Binary | Executable | Runtime |
| --- | --- | --- |
| SDK, both match the report | 4C4C44D1-5555-3144-A1C2-C5574C2F49EB | 4C4C44B2-5555-3144-A14F-926EA33D01D4 |
| Newly built | 17D95DB8-6EA4-3A16-8FF8-842AD43F3009 | 7711B4F4-1B77-3D5E-82D5-9C4F27C4A67F |

The crashing process was the older SDK driver. The failure leaves the
new server's behavior unresolved. The operator used system Python for
some editing and diagnostic helpers contrary to the tooling instruction
and repeated the report inspection under SDK xlang3. CTest itself ran
the registered xlang3 driver.

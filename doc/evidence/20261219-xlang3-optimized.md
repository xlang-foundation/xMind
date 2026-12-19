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

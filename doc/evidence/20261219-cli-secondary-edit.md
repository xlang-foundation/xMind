# Application CLI edit reviewed from VS Code

Use the [installed Mac client](20261219-editor-secondary.md), external
headless Edge and the existing xlang3 secondary workspace with Default
access and CantorServe gpt-oss-120b-4080x2. This checks an actual edit
and recovery across separate host processes. Browser and editor use the
same live server. Use a fresh private journal outside the workspace and
pass the local token only through the child environment.

> Extend tests/cpp/native_path_tests.cpp with a regression check for two consecutive missing dictionary keys. Check that both lookups are invalid and that the existing callable still returns zero afterward. Keep all existing tests. Edit only this file, without running any commands.

## Attempts

The first harness launch missed the server PID argument. It could not
resolve a port. The process exited before creating the journal. The
previous run count of 87 was unchanged.

Run `app_e274d9b1c363547aff9c83466ee4ef87dad92985ebb172674ad664bdabc2b7e7`
completed without tools or provider access. The policy asked for a
filename despite the explicit opening path. The parent expected a
pending edit and stopped on the unexpected exit 0. The original file
was unchanged. The parser now recognizes an Extend imperative scoped
by a single-file directive, using the same path and ambiguity checks as
other edits. Standalone clauses prohibiting running or executing commands
are recognized. The focused source test and all 60 native tests passed
in the incremental Mac arm64 build. The full suite took 36.00 s.
Executable SHA-256 `c249de73d61d88016ccf9dae90fdaaea1e381a15e33862ea9611271a771fe43e`.
Linux GNU 2.35 x64 and arm64 compilation of posix_agent and
requested_source_contract passed with Zig 0.15.2. No Linux execution.

## Reproduction

Use a new request ID for the new run after the fix. These separate
invocations run from the repository root. Only start submits work.
The fixture checks the exact starting hash and assumes the original
benchmark membership revision of 1.

```sh
node Tools/check-application-secondary.mjs start "$bin" "$port" "$workspace" "$session" "$journal"
node Tools/check-application-secondary.mjs recover "$bin" "$port" "$workspace" "$session" "$journal"
node Tools/check-application-secondary.mjs finish "$bin" "$port" "$workspace" "$session" "$journal"
```

Run `app_71619fcf3447a20db22242652d12593a2d925e54afea45035b75296b46fb825a`
read the requested source. The parent intentionally discarded the
admission result and exited its submission stage on CLI code 4.
The next process recovered the pending operation by request ID and
saved cursor 15186. The final process followed from that checkpoint.
This tests a lost receipt after dispatch, not a transport interruption
during admission.

Edge and the installed editor both showed operation
`9a81833e7f9c0fe48b63ce75275fc1a7` for this run. The preview added
two invalid-key checks ahead of the existing zero-result assertion.
Allow edit was clicked once in the installed sidebar. The resulting
file matched the preview SHA-256
`14fd5ab53db04af550930bdadfb3a879d852a76a6edc27cedb179ecd883132ef`.

The original test already included one missing-key check. In its next
model call xMind proposed removing the extra third check it had just
added. The second proposal `55985bff94f1eeba6379e30bdf889350` had a
different ID, the first saved file as its preimage and exactly that
one-line deletion. After separate review the editor approved it. The
new file SHA-256 was
`fef2ddc60d019b43359945d6ced2c5d787b9697a29f277bbe17749e220114154`.
This leaves exactly two consecutive lookups followed by the original
callable check. The two proposed edits came from distinct model requests
in a single run. This attempt cannot establish one operation per turn.
The prompt limited the file but did not explicitly limit the number of
saves. The fixture's strict one-edit check is retained.

After those writes the server returned HTTP 200 with an empty stream.
Activity showed a retry. The second HTTP 200 also had no usable response.
Both empty requests counted 3,376 input and 372 completion tokens each.
The turn failed with provider_incomplete_action. The original Edge live
preview observer timed out. A new read-only observer saw the same run
fail. The editor observer waiting for completion detached when the
isolated editor exited. The parent finish stage failed its terminal
assertion. Both applied changes remained on disk. No command ran.

## Explicit single-save follow-up

Use the same three check-application-secondary.mjs commands with a new
journal and the final argument `marker`. This scenario requires the exact
postimage of the two edits above and preserves the single-edit assertion.

> Edit only tests/cpp/native_path_tests.cpp to print missing-keys-recovery-passed on its own line immediately after the callable succeeds following both missing key lookups. Preserve every existing check. Do not run commands. Make one edit and stop.

Run `app_d9060bfaf58a3eae5870ad0e4ebdb1c1e15fcfc09dd64c02a209910aabb8ce9b`
had one pending operation `f1de3cd6b8e9eee9140d73b210a8460f` at
cursor 15284. Edge and VS Code selected the same run. After reviewing
the one-line insertion, Allow edit was clicked in VS Code. The parent
followed from its saved cursor and independently recovered by request ID.
All 34 events replayed with one admission, one approval request, one
approval, one executed write and one completed run. The terminal
outcome confirmed the expected path. The saved file matched the preview
SHA-256 `9ca1f472c633a751240c1a57290d17cc70c59597fc22b584268e203cfcaced2b`.

## Build from Edge

Run `4ed9ed3388ad4e8188bf3a21e21b9978` failed with
`chat_action_field_ambiguous` before a command was proposed for approval.
The parser rejected the response. There were no operations.

> Run only cmake --build build --target xlang3_native_path_tests from the project root. Report the exit code. Do not edit files.

New turn `62a2778e4fea4d0ea5af664e65aca5c7` received an empty stream
despite 37 reported completion tokens. The automatic JSON retry proposed
the exact CMake command. After approval in Edge, event 15342 recorded
exit 0 in 1576 ms. The executable contained the new marker and had
SHA-256 `f170ac175d09fe01074d252f16377f22273db77cb6236edccea15e4915b9afd8`.
Only the earlier CMakeLists.txt change and the approved C++ test differed
from the saved tracked-file inventory.

The build turn eventually reported exit 0. About 70 seconds elapsed
between the successful command and the final reply.

> Run only the xlang3_native_library_path test from the existing build directory with CTest and show the result. No edits or other commands.

Turn `38197d0a07c8471184d2676578df007b` proposed
`ctest --test-dir build -R '^xlang3_native_library_path$' --output-on-failure`.
Edge approval resulted in exit 0 at event 15384. The independent
`Tools/check-xlang3-ctest.mjs` check of LastTest.log against the 62-test
inventory selected case 32 alone. It passed in 0.33 s and printed the
new marker once alongside the four existing path markers. This focused
run leaves the ten earlier suite failures unresolved.

The final reply correctly reported one pass and zero failures.
After completion the installed editor and a fresh Edge reload both
matched the saved session at 75 turns, 189 requests, 25 retries,
22 failed turns and 3 cancelled turns. Model time was 14,766,161 ms
and wall time 16,501,942 ms. Incomplete usage coverage means input
666,401, output 27,369, total 693,770 and cached input 0 are lower
bounds. The cache figure does not establish a zero hit rate.

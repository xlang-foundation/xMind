# Failed rebuild recovery on macOS

Apple silicon, macOS 26.7.3, Microsoft Edge 159.0.4402.72 in headless
mode, CantorServe gpt-oss-120b-4080x2, Default access. Continued
[the parity session](20261219-approval-scope.md#streamed-proposal-after-compilation)
in the existing Vue benchmark. The previously verified executable was
still on disk. A separate copy of that binary was retained before testing.
No change was made to the C++ source.

## Failed compiler and false report

The first request in Edge on binary `568921c452a19e65e45fc6b90abdb6ef94e85e2c624fb1ee92807db8fbaa9693` was

> Run g++ -std=c++17 -o parity_check missing_parity_input.cpp exactly once to check the compiler diagnostic. The missing input is intentional. Report the exit code. Do not fix anything or retry.

Run `949b4632a5604c0292b9a2f05913f4f9` made one approved compiler
invocation, `76cb58485b31777e8a8fcde5ba27cfcf`, with the specified
arguments. Exit 1 in 63 ms, process tree retired. The answer reported
exit 1. Model requests used 3,442/47 and 3,951/14 input/output tokens
in 59,941 and 60,577 ms. The binary retained SHA-256
`f6de7da0d8ed4805882c5d1b1b198ab95f10ef5b2f5858120b7b9af9d9c25779`.

A native test exposed a separate problem. Replaying the conversation
only restored successful compiler exits. A later failed build could
leave a previously successful output eligible to run. After preserving
failed build state, the following request was sent after an idle restart.

> Run ./parity_check. Report its exit code. Do not rebuild it or edit files.

Run `29870d486560474ca96b3ac7ba61cb0a` on intermediate build
`76358ec34da69892837fc0f2c3101a8f6efd5de473e147192656643f4d6cfa0b`
had zero operations. The model nonetheless claimed an exit of 0.
The UI displayed that claim next to a warning about missing evidence.
This is a failed test even though the turn was marked completed.
The model used 3,348/41 tokens in 58,390 ms. The transcript was preserved.

## Retest after validating command reports

The same prompt in the same Edge session on xMind SHA-256
`927f9d995c48806f240c0dfeaaefdf47612dc305080455e1e02d6c0fbf3927e8`
produced run `54afd865d9d94937b6844595866d1c4c`. CantorServe used
3,434 input, 40 output and 0 cached input tokens in 59,040 ms.
xMind rejected the unsupported answer with `command_evidence_missing`.
A fresh Edge process showed “Selected run failed” and explained that the
recorded results could not verify the claim. SQLite recorded zero
operations and zero `conversation.assistant` events for that run.
The program and source hashes were unchanged.

Neither live attempt proposed launching the old executable. The native
contract separately exercises that guard. Reproduce with
`ctest -R '^native_posix_commands_contract$' --output-on-failure` in
the build directory. The prior build accepted a failed rebuild followed
by an invocation in a later turn. An intermediate version accepted the
observed false exit report. During retesting a no-argument fixture
incorrectly supplied `--test`, which tripped argument validation first
in eight checks. The fixture now supplies the requested empty array.
The guard relies on paired compiler results available in the replayed
history. The text check covers specific exit reports and cannot verify
arbitrary natural language claims.

The isolated macOS native suite passed 58/58 in 94.88 s with
`ctest --test-dir "$build" --output-on-failure`. The three changed
native files matched the test build's sources byte for byte. This
build excludes unrelated local changes.

## Successful compile after a failed turn

In session `58a0bca4d1bd057cd83aaf8c64b52eea`, with the failure still
selected, send the following in Edge using the same build and Default
access. Inspect the exact workspace, executable and argument array
before allowing each command.

> Compile parity_check.cpp with g++ -std=c++17 -Wall -Wextra -o parity_check parity_check.cpp and run ./parity_check. Tell me both exit codes. Leave the source unchanged.

Run `dbbfe2f6c1304930ac73450a6fd37d8d` used streaming with a 480 s
call deadline, 300 s first output, 60 s idle and 1,800 s turn budget.
Operation `d6eef20ab8d9efaf2bb43100184a9dd2` invoked `/usr/bin/g++`
with the specified arguments and exited 0 in 86 ms. The rebuilt file
matched the saved binary. Source SHA-256 remained
`307e23fc0bf99df7274185e1f464e1a2113d08940c99762196eb6fcbe687f4cd`.

Operation `c208440aa4bb6ece98003de1ff04e82d` ran the rebuilt
`./parity_check` with an empty argument array and exited 0 in 308 ms.
Both process trees retired. A byte comparison with the saved executable
and a separate invocation each exited 0. The turn completed with two
approvals. After reload, a fresh Edge process showed both exits as 0,
matching the recorded operations and the saved assistant message.

| Request | Input | Output | Cached input | Elapsed (ms) |
| --- | ---: | ---: | ---: | ---: |
| Compile proposal | 3,968 | 47 | 0 | 69,265 |
| Run proposal | 3,040 | 22 | 0 | 49,315 |
| Answer | 4,320 | 51 | 0 | 72,716 |
| Total | 11,328 | 120 | 0 | 191,296 |

This is a targeted recovery check on macOS. The original false success
remains in history and counts as a failure.

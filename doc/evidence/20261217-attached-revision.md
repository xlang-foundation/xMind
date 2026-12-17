# Denying a premature build and revising an attached edit

## Live sequence

External Edge on macOS arm64, vue-benchmark, Default permissions,
CantorServe gpt-oss-120b-4080x2 profile revision 10. First output 300 s,
idle 60 s, call 480 s, turn 600 s. Session `15b9a0f5c06ac80273439ee1d144bd0b`.
The serving xmind SHA-256 remained
`400a82efefa474149a5e3aaad93799402844ccbf0a76e3ca2ea99c349ea8b6af`.
This is an **assisted recovery**. It does not count towards consecutive
unassisted passes.

Attach intervals.mk once per turn using Files. The original was the
[previous approved snapshot](20261217-interval-queue-revision.md),
SHA-256 `c0ed55a7ad1b0f30f8bb9d174f1699d6d3d2ab3d4335b569b1a86b174978b485`.

1. “Check the attached intervals.mk for invalid input coverage. Does it already test a hexadecimal endpoint? Answer in one sentence without editing or running anything.” Correct answer, no.
2. While waiting for the first reply, queue “Add a regression test in intervals.mk that requires ./intervals_demo to exit 2 for input "1,2". Keep all existing checks and change only this file. Then run make -f intervals.mk check.” Reload showed one queued request. Item inbox_181396376f03452d9832f133502ba044 was claimed once. The model proposed make before the edit. Denied operation 1cfc7594745fbf9340d26e988a737303. Original bytes unchanged.
3. Reload after updating the shared renderer. Send “Edit intervals.mk only. Add one regression check that requires ./intervals_demo to exit 2 for the input "1,2". Keep every existing test. Stop after the edit without running commands.” Intentionally deny fcfded85e9c6bd526fe04fc74f604365. A byte comparison against interval74.before passed. Draft revision restored the original text and revision note without the generated attachment list. No file was staged.
4. Replace the stop instruction, add feedback and explicitly reattach the Makefile. Send the following once.

```text
Edit intervals.mk only. Add one regression check that requires ./intervals_demo to exit 2 for the input "1,2". Keep every existing test. After saving the edit, run make -f intervals.mk check once.

The proposed edit was denied. Recheck the current files and earlier actions before proposing a revised edit.

Review feedback: Use "1 0xff" instead of "1,2" to cover a hexadecimal endpoint. Require exit code 2. Report the build result and check count.
```

Approved eb9645ddd2bfa9116fa3390266ae93dd. Only a comment and the hexadecimal
test were inserted at lines 21–22. SHA-256
`b27a3deff6733b64d03fd45c9a23510a35fcc5f008851da2f9eac8e8c276ec17`.
An isolated copy of the recipe with an input-checking stub accepted only
exit 2 among 0, 1, 2, 3 and 127. Reviewed and approved 86eadcb07e27d3081db5fef98c0c54c8
for /usr/bin/make -f intervals.mk check in vue-benchmark. Exit 0 in
1160 ms. The C++ test binary independently repeated 1006 passes and the
CLI checker passed 10 valid plus 18 invalid inputs. The shell checks
are separate from the C++ count.

## Results and audit

After reload, all six expanded rows matched the session journal. Each
pair lists input/output tokens. Every request explicitly reported zero
cache. Edge showed 21,183 input, 1,272 output, 22,455 total, 9m 38.1s
model time and 10m 38.7s turn time. The model accurately reported exit
0, the 1006-check line and expected invalid-input diagnostics. Its
Markdown snippet retained both dollar signs but omitted recipe tabs.
Copy the saved lines from Activity for reuse.

| Run | Outcome | Tokens by request | Model ms |
|---|---|---|---|
| 2ac0bf4a319842129623814ee921fcde | Answer | 2335/52 | 48709 |
| 5c467df4d871c5eb4e32cb600b70720d | Premature command denied | 3547/384 | 132831 |
| fadd6dc1a9f94aa8a68b240793d593fd | Edit denied | 3671/366 | 134633 |
| 126318e3100746d49029e95008fada23 | Revised edit and build | 3917/252, 4342/38, 3371/180 | 106939, 69909, 85040 |

Run from the repository root with the retained local artifacts. The
original three-turn audit now uses the preserved previous file. The
four-turn audit rejected that old file and refused a running final turn.

```sh
d="$PWD/.agentflow/macos-web-capability"
db="$d/vue-benchmark.sqlite"
w="$d/vue-benchmark"
node Tools/check-interval-recovery.mjs "$db" 93a64ee14c92b046ddc233100fdadabe "$d/interval74.before"
node Tools/check-interval-recovery.mjs "$db" 15b9a0f5c06ac80273439ee1d144bd0b "$d/interval75.before" --attached-hex
node Tools/check-interval-input.mjs "$w/intervals_demo" 4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab
```

## Changes under test

The original renderer regression returned the appended file list in the
draft. The fix removes one exact trailing list backed by the recorded
attachments. The transcript stays intact. Unmatched text and a second
user-authored copy are preserved. Historical prompt lookup forwards only
path metadata, excluding file contents. The live revision used chat.js
`4afd50ad11a666f616ed652a50bf1242d70f6aac6fa4a6231ab8c422d2766cde` and
client.js `8c74b9d71bdbfb5743d943014eb22c216fb7a317cefa99937b1ca1518bfed266`.
With the [configured xlang3 fixture](20261217-interval-queue-revision.md#copying-recorded-changes),
all 1,079 extension and browser tests passed in 20.67 s.

The POSIX runner change was built separately during the live turn.
It narrows the tools offered for recognized imperative edits followed
by “then run” or “after saving the edit, run”. It withholds command,
validation and development server tools until a successful file change
receipt. A premature execution claim cannot trigger a command retry.
This heuristic does not verify that the changed file satisfies the task.
The language coverage is limited and the Windows runner is unverified.

The existing isolated native build matched the serving executable before
the change. Only command_replay.hpp, posix_agent.cpp and
posix_commands_contract.cpp were updated in that build from the working
tree. No unrelated native edits were included. The candidate xmind SHA-256
was `f13740b36421da7587cab6bad0776a8709e836309a6fd6dc88af5e5d7fcae690`.
All three selected tests passed in 16.68 s. Build warnings included
ignored return values and duplicate libraries. Live verification of this
candidate still requires a separate runtime handoff.

```sh
build="$d/.native-source-179/build"
cmake --build "$build" --target xmind xmind_posix_commands_contract -j 2
ctest --test-dir "$build" -j 1 --output-on-failure -R '^(native_posix_commands_contract|native_edit_skip_replay|native_posix_owner_loss_contract)$'
```

The [live follow-up](20261217-live-ordered-edit.md) installed this candidate.
The earlier audit now uses the preserved pre-follow-up Makefile.

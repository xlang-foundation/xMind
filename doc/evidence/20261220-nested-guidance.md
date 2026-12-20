# Directory instructions on macOS and Linux

Follow the [workspace switch procedure](20261220-workspace-switch.md)
using mode `nested` on Mac and `handoff-nested` in the Linux guest.
The existing Vue checkout must have a real packages/shared directory
with no clamp.cjs there and no AGENTS.md at the root, packages or
packages/shared. The Mac fixture checks those paths before starting.
The Linux ARM64 guest uses its own workspace. Both use external headless
Microsoft Edge 159.0.4402.72 on the Mac and a controlled TLS provider.

1. Request packages/shared/clamp.cjs through the native CLI. Leave its
   approval pending. In Edge switch to xlang3 and submit a separate
   request. The fixture adds packages/AGENTS.md during this request.
2. Deny the second project's proposal. Return to the first and allow
   the original proposal. Verify repository_guidance_changed in watch,
   usage and the SQLite journal. No file should exist.
3. Request the creation again. The first attempted write returns
   repository_instructions_required. Check that only the next model
   request contains the new instructions and that the file is still
   absent. Inspect the new approval in Edge and allow it.
4. Verify the file contents and exactly two primary operations across
   both turns, one failed and one succeeded. Check the directory,
   ancestor path, byte count, workspace and SHA-256 in the second
   approval. No instruction text belongs in the approval metadata.

| Run | Mac session | Linux session |
| --- | --- | --- |
| Nested, five model calls | 6a3eb0b4b6230495e3c8adb053b80259 | 0b03173f00320120fb6304508a42836f |
| Root regression, four calls | 350183bb0515544a1944df71fcd5d379 | 919321e49e1c6c48e46c5d44ca1d78eb |

The initial Mac fixture 1147 expected a root target. After correcting
that assertion, 1148 passed. Linux 1149 read the previous approval
before the follow-up run appeared. The browser now waits for the new
run and a different operation, and rejects empty guidance. Linux 1150
and Mac 1151–1152 passed. Mac 1153 and Linux 1154 separately passed
the three-turn, ten-request coding workflow with six project tests,
undo and redo. The latter workflow uses root files. Nested edit and
restore behavior still need direct tests.

The 3,109-entry input manifest matched after validation. Mac service
SHA-256 was `804ebe6dbea1e255f1b14b8051d14639b1792889236405ff7564273871cea0b2`.
The controlled Mac binary was `07d783f7ca97598de6a635f14f1b341d49e481976e2c353d72ffabba4eced7d9`.
Linux used `d9862fbd3a445b4281777ca87ee43fcf594c2e4ae65743ff9fa16627fc0cd428`.
Edge verified the updated Mac service on port 56384. The controlled
runs do not establish live CantorServe availability or release readiness.

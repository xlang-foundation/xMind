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

## Follow-up · nested edit and both restore directions

The same modes now continue through nine controlled requests. In the
Linux guest, `check-linux-web.zsh` adds the pinned Debian Git and PCRE2
binaries from `linux-vue-packages.txt` to the nested case only. Run
the nested mode with the script's private TLS peer and guest setup.
Git initialization, staging and the baseline commit run exclusively
inside the disposable Linux workspace. No remote is contacted.

5. After creation add packages/shared/AGENTS.md. Submit an Edge request
   to support reversed bounds. Expect a read and a withheld edit.
   Verify the next model request includes both files in ancestor order
   before approving the new proposal.
6. Add a root AGENTS.md after the edit. Restore the previous contents
   in Activity. Restore that inverse once more. Compare both sides of
   every preview and check that both restores now include all three
   sources. Neither restore makes another model request.
7. Inspect the journal for exactly one failed creation, one successful
   creation and three successful replacements. Check each source's
   path, workspace, size and SHA-256. Execute the resulting CommonJS
   module independently with Node. The call with (0, 3, -2) returned 0.

| Platform | Session | Result |
| --- | --- | --- |
| macOS 1160 | a2d4d1bf0247d02c97c87e01ddd92c3c | Edit, undo and redo passed. Vue and xlang3 HEAD, status and diff hashes were unchanged after fixture cleanup. |
| Linux ARM64 1159 | 4a6afa7cdf4ac20481040f29822b5963 | Edit, undo and redo passed. Branch review/nested remained at d676469516e3593d432cfa7585d2d8f3822b67ea. |

The Linux check compared the absolute root, configured fixture URL,
branch, revision, staged entries, staged and unstaged diffs, and
untracked note contents before and after. The same file with a space
in its name retained both staged and unstaged changes. The new module
remained untracked. These are independent harness checks. They do
not establish that the agent itself reviewed Git state before editing.
The earlier Linux runs 1157 and 1158 covered the workflow without Git.
The 3,109 validation inputs matched after both final runs. These focused
runs used the same binaries as the original nested test.

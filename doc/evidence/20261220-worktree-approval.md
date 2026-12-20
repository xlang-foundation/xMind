# Linked worktree approvals and CLI checkout display

The earlier [checkout check](20261220-checkout-approval.md) verified
only the pointer for linked worktrees. Git can switch a linked checkout
to another branch without changing that pointer or the commit. The
POSIX file tools now pin the per-worktree metadata directory, shared
repository directory, branch and revision as well as the pointer.
The unified CLI uses that same reader for the workspace line.

## Reproduction

Use the private loopback handoff setup in
[checkout verification](20261220-checkout-approval.md) with Linux
mode `handoff-worktree`. The ARM64 guest creates a primary repository
on review/main, then runs Git worktree add for review/nested. The
worktree contains both staged and unstaged changes to one path with
a space and an untracked note. This setup runs only in the guest.

1. Leave the first creation awaiting approval in the linked workspace.
   Check that the controlled model request has review/nested and its
   revision, with no primary checkout path or review/main branch.
2. While reviewing a different workspace, switch the first worktree's
   HEAD to review/next at the same revision and pack the shared refs.
   Allow the original proposal. Require git_checkout_changed in the
   rendered failure, watch, usage and database. No file was created.
3. Request a fresh proposal. Verify review/next in the model request,
   Edge approval and journal. Exercise the nested edit, undo and redo.
   Check staged, unstaged and untracked data independently. Execute the
   resulting JavaScript module and verify the reversed-bounds case.
4. Open the same session with the unified CLI in human output mode.
   Send /exit without submitting another prompt. Check the workspace
   line against Git. Verify nine controlled model requests total.

## Results

Microsoft Edge 159.0.4402.72 ran on the Mac. The cases below passed.

| Case | Session | CLI result |
| --- | --- | --- |
| Linux 1175 linked, branch changed | b189c9d32120251bec008d5c1133a5a0 | review/next |
| Linux 1175 ordinary, branch changed | 74d8d403a5030b42b3c9e02a27738b11 | review/next |
| Linux 1175 ordinary, unchanged branch | 006b5d3d72cfbb02dd4e2a7ceb32889b | review/nested |
| Mac 1174 existing Vue checkout | 3c3ad4b456f36de219942d5ae26d9c0a | detached@50aaa3c75d4c |

The linked worktree stayed at 6d26b8f5029cb3ac96ed7898184c4f52f833f853.
Mac Vue and xlang3 revision, status and diff hashes matched before and
after cleanup. Mac and Linux native command contracts 1172 passed with
constructed metadata covering relative paths, shared loose and packed
refs, advance of the current branch, detached HEAD, incorrect reverse
pointers, wrong shared directory and a symlinked worktree entry.
Mac did not run the linked UI case against a real worktree.

The 3,109 validation inputs and additional binary and fixture hashes
matched. Edge verified the installed service on port 56384 (1176).

| Binary | SHA-256 |
| --- | --- |
| Mac service | 908766d2a068d8634b885c85a1b999b97c610ddfc092ff21b9420503af2e839e |
| Mac controlled | b514fa9173a7968c3a4594087b7173293e3afde5c378af8046c181a8e615fa84 |
| Linux ARM64 | 6841e0bdc59526a0835e22f556134ba633e3e6c6bd0d2d82e9a7f4416e0defd3 |

These checks cover file approvals. They do not hold a Git lock across
a write or guard arbitrary commands. The harness verified dirty files
and remote identity independently. Agent-side inspection of those
values and live model generation still need separate evidence.

## Live model discovery

The post-install check (1177) opened the Mac UI in a fresh external
Edge process and observed the startup provider model lookup. The local
provider discovery endpoint returned HTTP 504 after 30,534 ms. Send
remained enabled and the model selection was unchanged. This check
did not submit a generation request or modify settings.

## Agent inspection of dirty files

External Mac Edge 159.0.4402.72 submitted two turns to each native
runtime using a controlled TLS model. The first requested Git status
for a tracked and an untracked path. After reload, the second asked
for separate staged and unstaged patches. Edge checked each executable
and literal argument vector before approving it. The model peer checked
the UTF-8 encoding, length and exact bytes of each tool result against
direct Git invocations. The CLI recorded two and three requests per
turn. The journal contained exactly three successful approved commands.

| Runtime | Session | Status, cached patch, working patch in bytes |
| --- | --- | --- |
| Mac 1326 | 808da9c16584a5f531c729218118f211 | 50, 0, 395 |
| Linux ARM64 guest 1325 | 6658478f3f443079c0fe9e3cfd1c593b | 64, 209, 210 |

The existing Mac Vue checkout had an unstaged change in
`packages/reactivity/src/ref.ts` and an untracked `bitcount.cpp`.
The pre/post Git state and untracked file digest matched. The guest
used a linked worktree with staged and unstaged changes in
`packages/shared/user work.txt` and untracked notes. Both platforms
repeated the three scoped Git reads and matched their baselines.

From the private state directory run
`node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" git-review`
using the controlled handoff binary and the existing Mac checkout
described above. Use `handoff-git-review` in the Linux contracts
launcher. Require GIT REVIEW EDGE PASS and GIT REVIEW JOURNAL PASS for
the same session. The peer scripts the command choices and replies.
This covers transport and command review. Live model judgment and
automatic inspection before edits remain unverified.

The initial Mac check 1322 expected a string instead of a structured
stdout record. Mac 1323 passed after correcting the assertion. Guest
1324 failed before command approval with Git only at /git. The guest
now links its verified executable into /usr/bin. The final checks used
the same five frozen harness files on both platforms. Four changed
entries in the earlier 1318 manifest were these harness updates. The
combined manifest verified 3,110 files including the new scenario.

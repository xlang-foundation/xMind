# Mac and Linux checkout verification before file effects

The POSIX agent captures the selected workspace root's Git checkout at
run start. Controlled model requests contained the revision, and the
second workspace received no copy of the first project's revision.
Approvals bind the initial checkout and applicable instruction sources.
A checkout mismatch prevents the pending file operation and produces
`git_checkout_changed` in Edge, CLI diagnostics and the journal.

## Reproduction

Follow the [nested guidance procedure](20261220-nested-guidance.md).
Use Mac mode `nested` and Linux modes `handoff-checkout` and
`handoff-nested` from the private loopback section of
`Tools/check-linux-web.zsh`. Use the same current UI assets in both
guests. The guest fixture creates and stages disposable files.
The Mac check only reads branch and revision from the existing Vue
checkout. Headless Edge 159.0.4402.72 runs on the Mac for all cases.

In the checkout case, wait for the Vue creation proposal. During the
second workspace's model call, create review/next at the same commit,
pack the refs and switch HEAD to review/next. Leave AGENTS.md unchanged
until after the original decision. Verify the original proposal fails
without creating a file. Submit the follow-up in Edge. Verify the
model, approval and saved operation use review/next and the original
commit. Finish the nested edit, undo and redo. Verify staged, unstaged
and untracked work independently and run the resulting module.

| Case | Session | Git revision |
| --- | --- | --- |
| Mac 1162 detached | 11d5af14d6b52140b7faf87cf72fb3f3 | 50aaa3c75d4caed0a73b85e870ed907a76f9ec44 |
| Linux ARM64 1163 changed branch | 8b6d5d0cb72baa69c5a6f39c4f37ce79 | 67e7730f68bc06394c01afcf97617bb146ba2929 |
| Linux ARM64 1163 unchanged branch | 5ab0c9813ab502311f3e2c21cab43ad7 | 9e36dcf2fa835d2c166176ca6692bb36cc521b6f |

Each controlled case passed with nine model calls. The unchanged branch
and detached cases still rejected a stale instruction binding. Both
native command contracts (1164) passed checkout tests covering absent
metadata, gitdir pointers, detached HEAD, unresolved branches, packed
refs, loose overrides, path traversal, symlinks and hard links. The Mac
browser and editor suite (1165) passed 1,265 tests with zero skips.
The 3,109-entry input manifest matched before deployment. Edge verified
the updated service on port 56384 (1166).

| Binary | SHA-256 |
| --- | --- |
| Mac service | 66c4d4eeaf862e0572ca631c01c9f13e6a1cede15fe4ce69f220f4375c68f991 |
| Mac controlled | eb10fd8e462fd4cc9102238ba1bb91c8f4660716a107d4b87cc5749c1e1c064c |
| Linux | 12ea2276375fdeb40dd8d57a6a0f7fc47b38df621f5625bf657cfaee9cd1533d |

The agent does not yet derive the remote or dirty-file inventory from
this snapshot. The independent fixture checks those values. Linked
worktrees have pointer checks only. No Git lock spans the filesystem
mutation. Shell commands and nested repositories have separate scope.

## Live Mac Vue check

Run `69974404ea2544a9ae220e90fac758d6` used the updated service from
external Edge. The question asked for the full revision and whether
the workspace was detached. The checkout event matched the detached
Mac revision above. CantorServe returned HTTP 503 for request
`6bb4c3f6ed5a44899235d6def637fb5f`. There were zero effect operations
and the benchmark status and diff hashes were unchanged. A first
reopen check tried to select a hidden navigation element. A fresh
Edge page then restored the same session and run automatically. The
failure card showed HTTP 503 and 30.89 seconds, and Metrics showed
HTTP 503. Live model generation remains unverified.

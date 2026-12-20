# Local Git configuration change during approval

Switching a repository's origin can leave its branch, revision and
target files unchanged. Mac and Linux coding turns now include the
contents of the main local config and the current worktree config in
the private checkout comparison. Presence and absence differ. Neither
config text nor the comparison digests are added to the model context,
approval or journal by this check.

## Reproduction

Use the private loopback handoff section of
`Tools/check-linux-web.zsh` with `handoff-origin` and
`handoff-worktree`. Use the [Mac nested procedure](20261220-nested-guidance.md)
with the same UI. The fixtures use a controlled model and a real native
backend. Edge 159.0.4402.72 runs externally on the Mac.

1. In the disposable Linux guest, start the nested file creation and
   leave it pending. Switch workspaces in Edge and send the second
   project's request. During that request the fixture changes only
   remote.origin.url. Both URLs use the reserved example.invalid host.
2. Check the repository independently. Root, branch, commit, staged
   entries, diffs, untracked note and status must match the baseline
   except for the new remote. No network operation uses either URL.
3. Allow the first proposal. Require the saved failure reason
   `git_checkout_changed` in watch, usage and SQLite. Check the
   rendered failure and prove the file is still absent.
4. Submit a new request. Add the nested instructions only at this
   point. Check the fresh approval, then edit, undo and redo. Verify
   the module independently and reopen the same session in the CLI.
   Check for URL leakage in provider messages, the new approval's
   guidance and the session database's event payloads.

| Environment | Session | Result |
| --- | --- | --- |
| Linux ARM64 1179, origin change | f0d784197422da4b53f1f897356bc690 | Rejected the stale approval at unchanged review/nested, ed4724edd47f8200662815472608e3da8ff8bb48. |
| Linux ARM64 1179, linked branch change | 2e0c8fc159d2367e96618c3724765144 | Rejected stale approval and resumed on review/next. |
| Mac Vue 1180 | cc408309cb09905dbe2b4a0d4ac0d8cb | Nested approval, edit, undo, redo and CLI passed at detached 50aaa3c75d4c. |

All three runs used nine controlled model calls each. Mac Vue and
xlang3 HEAD, status and diff hashes matched after cleanup. The Mac
test did not change the developer's Git settings.

## Boundaries

The reader checks UTF-8 files up to 1 MiB each and removes a final
line ending. Any local configuration change can retire a proposal,
including an unrelated change. This comparison does not interpret
Git configuration, inspect included or global files, resolve URL
rewrites, verify a remote against a user-specified URL or authorize
Git commands. It does not lock Git through the final write.

| Binary | SHA-256 |
| --- | --- |
| Mac service | fadeda377bb91b40086f8a0dcd8fe960ee122bd091ca0c60c753d1ab53261216 |
| Mac controlled | f484556b451da49362d12da0c236f19a7a499e1472cf47853c12ab3229886ea9 |
| Linux ARM64 | 91665489a8587a4e8f3ca24efc7a998719fd75bae2280e98fc431df20e13b0fd |

Both native command contracts (1181) passed origin creation and
replacement, per-worktree configuration change and config symlink
refusal. The browser and editor suite (1182) passed 1,265 tests with
zero skips. The 3,109-entry input manifest and additional binary and
test hashes matched. Edge verified the installed Mac service on
port 56384 (1183). These checks used controlled responses. The live
CantorServe portal showed the sign-in page again after submission
without a visible explanation. Provider readiness remains unverified.

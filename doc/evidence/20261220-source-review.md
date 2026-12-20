# Vue package search, reviewed edits and conflict recovery

External Edge 159.0.4402.72 on the Mac drove the [Mac and Linux ARM64
development builds](20261220-linux-chromium.md#browser-history-across-turns).
The [controlled provider](../../Tools/source-handoff.mjs) proposed actions
and checked the tool results. xMind performed the search, reads and edits.
The test checks execution and recovery. Independent model planning and
live CantorServe behavior remain open.

| Runtime | Session | Files scanned | Ignored entries | Skipped | Requests by turn |
| --- | --- | ---: | ---: | ---: | --- |
| Mac 1421 | 76a39ae650cb06b81dd64cef6a283b60 | 575 | 12 | 0 | 5, 4, 3 |
| Linux 1420 | 0e8944054065dc417f5f3444ccdfef35 | 573 | 1 | 0 | 5, 4, 3 |

Both used Vue revision `50aaa3c75d4caed0a73b85e870ed907a76f9ec44`.
The Mac used the existing working tree. The diskless Linux guest used
the committed packages tree and root .gitignore from that revision.
Each added two temporary CommonJS files with CRLF endings and a log
containing a matching string. The filenames included spaces and Chinese
characters. No existing Vue source was edited.

1. Search packages for xmindPreviewTotal. Require all four expected
   matching lines, no decoy, and no truncation. Locate the actual Vue
   makeMap declaration by symbol, read two lines and use next_offset
   to read the remainder. Check the returned implementation. Locate the
   fixture declaration separately. This uses text search and declaration
   hints without language-server reference resolution.
2. Review the complete before and after text in Edge and approve the
   multiplier change. After xMind reads the caller, append a user comment
   before the second proposal. Require file_version_conflict, no stale
   write and a visible failure after reload. The first edit must survive.
   The race occurs before the second review. See also the separate
   [change during approval](20261220-review-conflicts.md).
3. Ask xMind to finish the caller change. Check both versions in the
   review including the comment, approve and reload. Verify exactly
   two successful reviewed replacements in different runs. Compare file
   contents with expected bytes before evaluating the two known scripts
   in an isolated Node context. Verify results 2, 8 and 29 for inputs
   0, 2 and 9. Check CLI usage against the three turns.

## Reproduction

From the existing private state directory run
`node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" source`
as in the [Mac launcher instructions](20261220-browser-navigation.md#repeat-on-mac).
For Linux set `EDGE_TEST_SOURCE=1` when invoking
[check-linux-web.zsh](../../Tools/check-linux-web.zsh) with the normal
six arguments and `--contracts`. This exercise ran the focused
handoff-source case. Require matching SOURCE EDGE PASS and SOURCE
JOURNAL PASS sessions and XMIND GUEST PASS for Linux.

The initial narrower runs 1416 and 1417 exercised packages/shared.
The Linux launcher changed after 1416 and its input check failed.
The first full-tree guest 1419 failed at startup because its archive
lacked the workspace parent directory. The final launcher archives
the tree with its root and moves it into place on boot. Both final
runs verified all inputs (26 Mac and 19 Linux). The Mac workspace
and nested checkout status and diff hashes matched before and after.
All three temporary files were absent afterward. Private receipt stems
are switch1421 and switch1420.handoff-source.

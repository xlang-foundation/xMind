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

## Activity search coverage

The current replay first requests a single matching line across
packages. The tool result must be truncated with the matches limit.
The second search returns all four lines. Edge opens Activity and
expands Finished. The first summary and its accessible name must say
“Partial results (match limit)”. The next summary must show four matches
and a positive ignored count without a partial warning. Repeat after
reload. Neither row may contain the query or decoy. Check the search
receipts in SQLite and complete the original conflict and recovery test.

| Runtime | Session | Full search | Requests by turn |
| --- | --- | --- | --- |
| Mac 1424 | 3e8df030de3cac1a337e461832727a2f | 575 files, 12 ignored | 6, 4, 3 |
| Linux 1426 | d6a86f4ccba7f5e7f4e05a98de6bb155 | 573 files, 1 ignored | 6, 4, 3 |

The first Mac driver 1423 timed out looking for the hidden summary
inside collapsed Finished. The final driver opens it through the UI.
Both final runs recorded SOURCE COVERAGE RELOAD PASS and matching
Edge and journal session IDs. The guest exited successfully. All 49
layout tests passed, including legacy events and unknown limit strings.
The controlled peer and benchmark scope described above still apply.

Mac build 1422 and Linux build 1425 verified 1,028 and 1,081 inputs.
The Mac service was updated and Edge reconnected to the selected
benchmark with Send enabled.

| Build | SHA-256 |
| --- | --- |
| Mac deployed | `4f9627ef1b1c07ad4e88afccf86bf47c1bc19c1f25a6d612da426ef8369608ed` |
| Mac test runtime | `bcc4307391c68c141bc1b5b6ec57caae3d91ebc27f88b9ea6ebe2ad608d03bd3` |
| Linux ARM64 | `558b41567ed81e0d7c0e222b727033310f1277369b7e7cc7bc9ace766c3ef99c` |
| Browser layout | `5748c753533a18e17573f45768c259cc4adec5dd699ebc6a45c7a3ca90a3ce12` |

## CLI search coverage and replay

Edge 159.0.4402.72 on macOS repeated the controlled three-turn workflow
against both ARM64 runtimes. Each run completed the initial search, rejected
the stale edit with `file_version_conflict` and completed recovery after a
new approval. The test verified 6, 4 and 3 requests respectively. The Mac
workspace and nested checkout retained their original Git state.

| Runtime | Session | Scanned | Ignored | Skipped |
| --- | --- | ---: | ---: | ---: |
| macOS | `a91340e52443eb20872069c59aad17ab` | 575 | 12 | 0 |
| Linux VM | `8480687d0100b188f81e91d59978b355` | 573 | 1 | 0 |

The [source workflow](../../Tools/source-handoff.mjs) watches the first
turn with ordinary tool receipts and repeats with `--search-coverage`.
Both searches retained their sequence numbers. Only the opt-in records
reported counts. The first reported the match limit. Replaying after its
sequence returned only the second search, with the same coverage as the
journal. Activity retained the partial result warning after reload.

The Mac receipt subset of [the CLI contract](../../Native/tests/application_cli_contract.mjs)
also checked missing server support, invalid counts, duplicate and unknown
limit reasons, unrelated tools and schema rejection. The Mac service
reconnected in Edge with the benchmark selected and Send enabled.
These checks used controlled responses and do not establish live model availability.

| Build | SHA-256 |
| --- | --- |
| Mac deployed | `70bfaa80f76ecb13c3098dd47a2ee6aea2013e69212ac69b091dde73cb430343` |
| Mac test runtime | `40fc659e8d9905cce74614978697a23ecd92240ae987ce6423e357e4e6074a71` |
| Linux ARM64 | `0c741ac355966379406e0f6c16cfb7ad3b55e21eb1093aeeac8551ce289b3b40` |

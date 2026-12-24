# Windows coding-agent P0 follow-up

## Scope

Windows x64 Release from c8e1f4cb with SDK 9c55df94. Executable SHA-256 c050c4785e052ba482a566a89b39b09e5127b90ae397188c0de3e49dd7b5fbf0. Incremental build and deployed executable matched. The runtime verifier checked 1,710 files. Both final input comparisons covered 2,912 tracked files in Native, browser and shared client sources. The later 139fe6f6 checkpoint changes only a test. This is a focused Windows result. Cross-platform release qualification remains open.

## External Edge acceptance

In CantorAI2027, CantorServe gpt-oss-120b-4080x2, default permissions, new conversation, run af8d40d9d1df4f82adaa9faa28b62788. One user message, no follow-ups, operator-supplied code, commands or diagnostic hints.

> Fix the Unicode truncation bug in release-labels. Run its tests and report the results.

The isolated build-label utility reproduced a truncation failure before submission. The implementation measured UTF-16 units instead of Unicode code points. The model chose the directory and both files, proposed a literal replacement in index.cjs and selected node release-labels/test.cjs. One approval each for edit eec69ad92399e86548856959a109159c and command 3ccd991a6e2a2122b5557e4fd727adfb. The command exited 0 and printed “7 checks passed”. The model returned a summary and the UI reached completed without a restart or refresh during the turn. The worker was absent on the subsequent process check. Five model requests, five tool results, 227.6 s elapsed, 5,254 input and 704 output tokens, 5,958 total, zero reported cache tokens.

The model correctly distinguished the observed command from independent verification. Outside the session the original seven assertions passed again. A separate oracle iterated code points and retained the preceding prefix when the width was exceeded. Eight strings at widths 1 through 9 covered empty, ASCII, supplementary characters, combining sequences, joined emoji and mixed text. Five invalid widths raised RangeError. All 77 independent checks passed. This contract counts code points, not grapheme clusters. Only the two original files were present.

| SHA-256 | Before | After |
| --- | --- | --- |
| index.cjs | cce99935594027234f24ac336d95331d8e63b46e0161c9c98647dc7b3cb5fe11 | db456a8cb8b10f303744faf5dc54aee1621d9aab5199d57d1611ad0a1ac69de8 |
| test.cjs | e3b36137e56be2715d9fc35b922121c7f9c9292d7750e54f11f1ea6a9b64c698 | e3b36137e56be2715d9fc35b922121c7f9c9292d7750e54f11f1ea6a9b64c698 |

## Focused checks

- The native model deadline contract exercises real worker IPC with an injected gateway. A correlated empty stream can fund one new document attempt. Usage may arrive before worker acknowledgment. Partial output and a second empty response stop recovery. An approved file creation survives a subsequent empty stream exactly once.
- The 139fe6f6 regression starts a hidden parent and a real hidden helper under a supervised command. The parent exits zero. The two-second command deadline retires the helper. The operation records timed_out, exit 0, tree retired and uncertain effects. The worker lease retires and the service stays healthy and idle. Reopening the fixture retains exactly one failed run, one operation and no replay. This tests a command deadline with a synthetic helper. A full outer deadline with a real persistent compiler service and a second rendered client remains unqualified.
- The process-tool host contract and process environment-only checks passed. The omitted foreground timeout is bounded before approval, with a second budget check before dispatch. Explicit limits and background services retain separate behavior.
- The browser layout, classic-script and editor renderer tests passed 424/424 together with Node test isolation disabled. The Edge sidebar and header showed clean duplicate titles. Hover, search and action review retain their identities. These checks do not constitute a full native or editor suite.

## Earlier attempts and limits

All attempts used new roots. The first project was asset-labels. c05d7ce8 hit the response-header timeout on fallback. a71c3f4f failed after rejection before a second dispatch. c7519bf6 and 1de4ff9e received two empty responses. 4e3540b8 failed during discovery. d53b180d and b9c0d9f5 stalled after a directory listing. ac34ef1b failed on source selection. 3e3a48f5 saved a correct edit but its command proposal had unexpected fields. 5f43ebf9 accidentally targeted that already-repaired copy and was cancelled before tool execution. For bundle-labels, 77527e77 recovered from an empty response, saved a correct edit and proposed pnpm test at the workspace root without a manifest. The operator denied that command. The next response was empty. Both earlier edited copies passed 7 original and 77 independent checks outside xMind. Neither run is counted as an autonomous end-to-end pass.

This evidence is for an intentionally seeded, two-file utility. The earlier assisted xlang3 Unicode repair and 65-test suite were not replayed. Slow workspace reattachment after backend upgrades sometimes required Retry. Approval status could lag a subsequent model request. The final success does not establish reliable behavior on every project, provider or model. Document recovery is limited to the supported text-action route with verified empty output and remaining budget. Unknown outcomes remain blocked. No timeout, denial or discarded response was treated as a completed action.

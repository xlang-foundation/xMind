# Browser use from the coding agent on macOS

## Rebuilt source

Start from b1343ee6 with the browser integration in this changeset. Use the existing [Mac build setup](20261216-staged-agent-build.md) and [native browser tests](20261216-native-browser.md). Run one suite at a time. Input manifest SHA-256 values below matched after each trial.

| Trial | Scope | Result | Manifest |
| --- | --- | --- | --- |
| br1497 | Build the previous native targets and agentflow_model_request_contract. Run the previous 14 cases and model_request_contract. Run the visible Edge executable separately. | 15 passed in 50.14 seconds and Edge passed | ca96dd20cadf0358777fddd59d4b0873490ebefa0e2af16af3778b9a7bbf6260 |
| br1498 | Node 22, regenerate UI assets and run the nine browser test files from viewSuites with test concurrency 1 | 256 passed, zero skips | 946545986b48181f56cc1dffeb84dda56fd84497321e2c0cc37ca8f9e9518ae9 |
| br1499 | Run Native/tests/posix_session_model.mjs with the new executable and assets. Run planning-routes and server against the embedded xlang3 fixture. | Session checks passed on both starts, 39 transport tests passed | a67c139cade9f1d4809fbd2010d45e3a867f75f5e4e846aeba3003c34cb228ea |

The session test checks disconnected status for an existing session and HTTP 404 for a missing session. The controller test releases an attached session and rejects its old authorization without closing the external browser. The Settings test closes the panel while a preview is pending and verifies the late result cannot restore the screenshot or old tab list.

## Live service

The previously installed service stayed online throughout the rebuild. Its executable SHA-256 was d0e8c030a900174daa66aa8bff6cfc14c06a0f8c120f004f639b62314919837f. Live behavior below covers that executable only.

In external Edge, open the local WebUI on port 52337, select vue-benchmark and use Default permissions with CantorServe gpt-oss-120b-4080x2. Under Settings → Browser use, launch visible managed Edge with a temporary profile and screenshot sharing off. Review each operation individually. Keep the film directory served at http://127.0.0.1:5173/ in the existing project.

1. Ask for the heading, count and first name using only the connected browser. Run 0819729a59264cd49e2a848d275f906e navigated to the supplied URL and took a snapshot. Both operations succeeded. The completed answer gave Film Actors & Actresses, 1593 and Amguulan. The served HTML and the length and first record of stars.json independently matched. Three requests used 16,002 input and 223 output tokens, zero cached. Wall time was 5m 30.8s including approvals.
2. In the same conversation ask xMind to filter for Amguulan in the search box and check the updated count and exact name. Run b86e03de659c4165b253270099ef4ee8 typed Amguulan into control 0 and took another snapshot. Both operations succeeded. The new snapshot and the completed answer gave one result, Amguulan. A separate case-insensitive search of the served records matched exactly one name. Three requests used 17,494 input and 142 output tokens, zero cached. Wall time was 4m 58.7s including approvals.

Expand the usage summaries for turns 39 and 40. Compare the three rows per turn against model.usage and budget.model_call.finished events ordered by sequence in the benchmark database. The displayed values matched after rounding. All six provider usage events explicitly reported cached_tokens equal to zero.

| Turn | Request | Input | Output | First token ms | Model ms |
| --- | --- | --- | --- | --- | --- |
| 39 | Navigate | 5327 | 97 | 92504 | 99347 |
| 39 | Snapshot | 4846 | 29 | 74106 | 77559 |
| 39 | Reply | 5829 | 97 | 97679 | 101554 |
| 40 | Type | 5959 | 67 | 95666 | 99418 |
| 40 | Snapshot | 5693 | 36 | 87923 | 89870 |
| 40 | Reply | 5842 | 39 | 90448 | 92562 |

Trial br1500 also passed the standalone POSIX agent compile and requested source contract on this Mac with 65 warnings, two inventory tests and the optional peer syntax check. The release still needs deployment and replay of the new binary, public search, real existing-tab revocation, the benchmark repair flow, and Linux and Windows qualification.

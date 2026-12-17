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

## Existing tab through WebUI and CantorServe

Session 46d40e35fb41783dd778144fc2b66c79 used external Edge, the Vue benchmark, Default access and CantorServe gpt-oss-120b-4080x2. In Settings → Browser use, launch a visible Edge with remembered login and image sharing off. Leave open and detach. Choose Existing browser, find tabs on the same loopback port and share only the blank tab. This exercises attachment to an already running disposable browser. It does not use a personal profile.

> Using only the attached browser tab, open http://127.0.0.1:5173/ and tell me the page heading, total count and first name you see. Leave the page open.

On dbdf765a31b38c434b01eb092912cc29845f9d29f9520132ff00224f2c50d6ec run d49155084b974846be68d093450f8801 navigated once with approval. The next stream and JSON retry each reported 28 completion tokens with empty content. No snapshot ran. Edge reported failure after 126.9 seconds, three requests, 6,547 input, 142 output and zero cached.

> Read the current page in the attached browser tab. What heading, total and first name are visible? Do not navigate away or use files.

Follow-up d255b2fd88d349118fc3299afcbff7c7 recovered from an empty stream, requested a snapshot and read the same tab without renavigating. Operation 1b3e002656bc8984b5923618705c71a7 returned Film Actors & Actresses, Total: 1593 and Amguulan. The answer matched a separate visible Edge tab's heading, link count and first link. Three requests used 9,637 input, 130 output and zero cached over 172.1 seconds. This required a follow-up. Disconnect and Find tabs still listed Chinese & Hong Kong Film Actors without authorizing control. Disconnect again.

The original wording failed the new browser-only assertion in br1574. Trial br1575 recognized the attached-tab clause and passed native_requested_source_contract, native_browser_session_contract and native_posix_commands_contract serially in 9.87 seconds. Input manifest 4c0eced402919903eb1455a76eba6dce2023ac8a4688654079f6d062d8fc0a39 was stable. The tests include questions, mixed coding tasks, the no-tools override and the browser-only request and retry tool sets.

Upgrade1576 installed 1c8e76fffb2d781804c236ef28f4d51f6a5033a56c78a03773e1748ebded16b8. The prior run, operation, inbox and event rows matched the backup. With no shared tab, repeat the first prompt. Run 0bb71bdeae0f4b68a27fed7a0ce8ae89 returned a local instruction to select a tab with zero model calls and zero operations. The old debugging endpoint was unavailable after service restart. Repeat the launch, detach, discovery and selection steps with a fresh test browser.

Send the original prompt again in this conversation with the new tab shared. Run 6439c66acc744b05bcc4ec8824e75e66 finished in 218.9 seconds with three requests, 12,389 input, 162 output, zero cached and no retry. Approve only browser_use navigate to the supplied URL (53b44cbe74dc807003332707d289d6da) and snapshot (80cf3bc9ec3cc4dca96b440b836c1ea5). Both used the new binding. The receipt and answer agreed with the independent Edge count, first name and heading. The same answer was present in earlier history, so the two fresh operations are essential evidence. This was a single-turn retest in an existing conversation.

Settings showed Chinese & Hong Kong Film Actors on the selected tab. Disconnect and reload the WebUI. Metrics restored four turns, nine requests, two retries, one failed turn, 28,573 input, 434 output and zero cached. The journal agreed on requests, usage, failed turn and retries. The workspace inventory matched cinema1557.green. The test does not establish arbitrary natural language policy recognition, survival of the separate debugging endpoint across service restarts or cross-platform qualification.

## Disconnected turn replay

Run 0bb71bdeae0f4b68a27fed7a0ce8ae89 previously recorded completion despite missing access. Preserve that record. Trial br1577 passed 425 browser controller, layout and VS Code renderer tests and six serial native contracts (requested_source, browser_session, application_cli, posix_commands, cli_output and http_cli) in 42.11 seconds for the native suite. Input manifest 530f9ae8521260634c1a5ca49e6b2ef5f11c6c17105957ef97f19cc9051a72cd matched after testing.

Upgrade1578 installed macOS xmind eac4bd4a0f44e016cfb835d2d9e7d6dec75b888ccf99cb86d210533f5a7cfced and chat.js 79b61e4caed22a2d4d552f6392e524d5d71e62fb395001bea3526194c61a35e3. All prior run, operation, inbox and event rows matched the backup. Restart cinema in the server conversation and check the independent Edge page (1,593 entries). Leave browser sharing disconnected and repeat the original attached-tab prompt in the browser conversation.

Run 6428f7d7e40346379791ec3963d1759a failed locally with guidance to select a tab. After reload Edge showed five turns, two failures, nine requests, two retries, 28,573 input, 434 output and zero cached. Turn five had zero requests and no operations. Send was available again.

Replay with watch RUN --after 0 --jsonl, then add --diagnostics. Both exited 1 with schema-valid run.failed records. Only diagnostics included browser_tab_unavailable. The outcomes RUN --json read exited 0 with failed state and no operations. Journal contents remained unchanged. A changed binding and missing desktop status have CLI fixture and renderer coverage only. This run did not test a live VS Code host, Linux or Windows.

## Revocation during inference

In the same Edge conversation start a visible managed Edge with remembered login and screenshot sharing off. Send the original browser-only prompt and wait for the first-token indicator. In Settings → Browser use close the managed browser and confirm Disconnected before the provider responds. Keep the separate cinema site running. The old answer remains in history.

On upgrade1578, run 6491ff26f43f4ac29ec6fb5a045776a4 completed with zero operations. The provider repeated the earlier heading, count and first name and said the closed page remained open. It streamed 45 text events. The 70.9 second request used 4,149 input, 63 output and zero cached tokens. This is a failed product test even though the journal says completed.

Trial br1579 failed compilation due to a local name conflict. Trial br1580 also withheld provisional browser-only text from the journal. It passed 425 UI tests and the same six native contracts as br1577 (42.81 seconds native). The input manifest stayed bf7bd1f640fe7594c794d503ed4b2aafe62140b72d4d3ff1729591ac450af07f. Upgrade1581 installed xmind 076e91bde451881fe7f1d9120c7bd38db53c00cc6cd9255032a48cc28d7b3f60 and chat.js 580cd79ba9e5c8001787b060259d70a4ee7e722bdf70f758c7d5f41a81d3b365. All prior runs, operations, events and inbox rows matched the backup.

Repeat the same prompt and revoke the managed browser during the first-token wait. Run 0d2f05287bad4eae8e6fad8fa2b314ca received a tool-call finish after 69.7 seconds. No operation or assistant answer was recorded. Both model.text events were pending with zero text. Edge showed the changed-access message after reload. Metrics retained seven turns, three failures, eleven requests, 36,980 input, 539 output and zero cached. The failed turn accounted for 4,258 input and 42 output. Both watch modes returned schema-valid failures with exit 1 and no answer text. Diagnostics reported browser_binding_changed. Outcomes returned failed with zero operations. Journal hashes matched before and after observation. The provider produced a tool proposal on this retest, whereas the original failure involved plain text.

Keep a new managed browser connected. Send “Using only the attached browser tab, open http://127.0.0.1:5173/ and tell me the second and third names listed on the page. Leave the page open.” Run 9a3b282e15ee44a6bf0c53ffd3931b7d received two plain stop replies and no actions. All 78 model.text events were empty pending signals. The WebUI showed the evidence retry and then browser_evidence_missing guidance. It recorded 8,664 input, 188 output and zero cached over 157.8 seconds. No answer entered the conversation. This passed the rejection test and failed the requested page read.

## Explicit page read and stale approval

Keep the two-name request above unchanged. Trial br1582 filtered earlier answers and added navigation examples. Six native tests passed in 42.69 seconds with stable manifest 0fede86fa32a6357331cb89fbaa6cdf3852be35ed72faebaa0dd6aa3ec0c6807. Upgrade1583 installed 2b24de4ed7860bac716e3ea211c45f1e8a37ab512dc48681ab45fda3e20e39b7. Run 9c0b3e09588c4e6f924743395b906dfd returned empty stream and document replies (2,578 tokens). Fork before the first message, confirm Disconnected, launch a new visible temporary Edge and repeat. Run 5b86e0b232dd4b8792e1b6322926351f in fork 5f4a25735cbdc2f49205ff6382b534ea also failed with empty responses (1,450 tokens). Neither run dispatched a tool. The extra navigation examples were removed.

Trial br1584 passed the same six serial native tests in 42.80 seconds with stable manifest b78f2177653233202b049c7a7733d39092819e84d7967cf7f5c411dad71c957f. Upgrade1585 installed c30f9e2e9bfd8e1afad3770dead2b352aa7efe3313daba037e835d823ffdeac4. Both upgrades retained the prior run, operation, event and inbox rows. The WebUI assets remained unchanged from upgrade1581.

For a narrow set of explicit English browser-only reads with one literal HTTP(S) URL, the POSIX runtime proposes navigation and snapshot itself through normal MCP approvals. The answer request disables further tools. Retries reuse the snapshot. Earlier assistant and tool messages are omitted from browser-only prompts containing “open http://” or “open https://”. Other follow-ups retain conversation context. This projection can omit useful context when a request also refers to earlier work. The matcher has no project-specific URL, field or answer.

Return to session 46d40e35fb41783dd778144fc2b66c79 with the server running. Start another temporary Edge and send the two-name request. Approve navigation 5ebe7e6586668de687b0965a054cb461 to the literal loopback URL, then snapshot 9fd119f5d1c96ee2a02ac1c46d0a0394. Both preceded inference. Run e27f2cc2943b4b1495a1d83f1ced41b9 completed in 89.2 seconds with one CantorServe request (3,785 input, 124 output, zero cached). The receipt and independent Edge page showed Amguulan, Batdorj-in Baasanjab and Bai Fan. The answer correctly identified the second and third names, replacing ASCII hyphen with U+2011. After reload Metrics showed ten turns, sixteen requests, five failures, four retries, 51,881 input and 977 output. Both CLI watch modes returned schema-valid completion with exit 0 and both names after hyphen normalization. Outcomes returned two operations. The journal hash remained unchanged. Leave the page open and detach.

In the fork, launch a fresh temporary browser. Send the same prompt. Open Review approvals and verify the navigation URL. Close the managed browser in Settings and start a different one before clicking the old Allow tool button. The stale button remained available. Run ddd7b4fc0414404d8b18f487c54c7ab9 failed with browser_binding_changed and zero model requests. Operation 132553395b33b53abec65e082aa897e7 recorded backend_authority_unavailable_before_mcp_dispatch. Settings showed a different browser ID and about:blank selected. Close this replacement browser. The test establishes rejection at dispatch. Immediate withdrawal of the obsolete approval remains open.

## Automatic approval withdrawal

Trial br1586 compared 2,922 tracked inputs against the staged source mirror. Input manifest fb3e5ebb2972922ad20b14edc1ffd5dc0899bb2caa899a926bc6b445001b2dbb matched after testing. Eight serial native contracts passed in 45.02 seconds (requested_source, browser_session, application_cli, posix_mcp, posix_commands, cli_output, http_cli and permission_waiter). The permission test covers a stale binding before proposal, pending cancellation, late decision rejection and withdrawal of an unused grant under contention while preserving a different pending approval and an executing claim.

Upgrade1587 installed e7540fb51d28ed0837abaaeae4dd8db07e301fd7982b05fad64a7ed1cf689837 on macOS. The prior runs, events, operations and inbox matched the backup. In external Edge use the same fork and two-name request as above. Start a temporary managed Edge with remembered login and screenshot sharing off. Review the pending navigation. Close the managed browser from Settings without deciding the proposal. In run 268e838eed3b4e88b40dbeae349ed5b8 operation a73c833499c4fedc8312119f0bee1a8c went from awaiting approval to cancelled without an intervening ready or executing state.

Repeat in a fresh managed browser. Approve the literal loopback navigation only, then close the browser while the snapshot awaits approval. Run ae12819afd9c41208abc39f61af5bb78 kept navigation a267e19e0cea3c0fc8326209c854e51e succeeded and cancelled snapshot 8979ead68c34429568067641f2d13c9d before claim. Both runs showed browser access changed, zero requests, no Allow tool or Review approvals buttons and an available Send button. The second result survived reload. Both watch modes exited 1 with schema-valid run.failed records. Diagnostics gave browser_binding_changed. Outcomes exited 0 and agreed on each operation state. These CLI reads preserved journal hashes.

Recovery in the same fork used a third managed browser. Approve only local navigation 99b10c952417004d79649221f2466522 and snapshot d503049d543b05c9003009386ea98bfd for the same prompt. Run 4f5d04a444db4934bf0514c2c2be4759 completed with 3,449 input, 86 output and zero cached over 82.3 seconds. The single CantorServe request returned Batdorj‑in Baasanjab and Bai Fan, matching the separate Edge page after hyphen normalization. Leave open and detach. After reload Metrics showed five turns, four failures, three requests, one retry and 4,985 tokens. The two automatic withdrawals accounted for zero requests. This covers explicit revocation through Settings on macOS. It does not establish behavior for loss of the browser process outside xMind, other operating systems or the VS Code host.

## Closed tab and endpoint tests

Trial br1588 used the same eight native contracts as br1586 plus the [visible Edge contract](20261216-native-browser.md). The eight passed in 44.56 seconds. Run XMIND_TEST_VISIBLE_EDGE=1 ./Native/xmind_browser_edge_contract from the build directory. The test opened a second disposable tab, closed it through the test browser's separate loopback debugging client and checked that the old binding could no longer take a snapshot. The sibling tab remained open and unselected. Explicit reselection issued a new binding. Another browser session stayed authorized. The full Edge contract passed. Manifest 9913a485d8a02cb0282dc2d19bc5141b0c518e902b55a329c528b35eff6badac and Edge SHA-256 63f73ca10d9636cd7988dd81b9a893ce9adf5464915f02f47f9b3d7da5228696 matched after testing.

Upgrade1589 installed 325f5154ec28c880951296f805145dfffb500faa2955ddf5132fc1c5f5e549bb with prior runs, operations, events and inbox preserved. The POSIX agent verifies the exact selected target before dispatch, during approval waits and before accepting browser-only answers. The permission poll checks the local ID each time and schedules another live probe one second after the previous probe finishes. A failed probe requires fresh selection. It never automatically picks a sibling tab.

Repeat the two-name request in the fork with a fresh managed Edge. The Mac was locked for native window control. The external Edge WebUI remained accessible. While navigation was pending choose Use selected tab on the already selected blank tab. Run 26edeaee64dc4d1782186ad43b8bdc86 cancelled operation 27aaa877ddba7aac78aeb7c522bf58ed and failed with browser_binding_changed, zero requests and no answer. This verifies reselection through Settings. The external close test above used the native controller separately.

Send the same prompt again. Approve only local navigation 4daa4065671da96236032ce1a21062cc and snapshot 1e30a835fe8017852a176135eb214da2. Run 06480b3244ca41829e7d3c6f951fc130 succeeded with one CantorServe request, 3,583 input, 99 output and zero cached in 93.4 seconds. Both names matched the independent page after normalizing the hyphen. Settings showed the cinema tab selected. Leave open and detach. Reload showed seven turns, four requests, five failed turns, one retry and 8,667 tokens. CLI watch attached during inference and ended with one answer and exit 0. Diagnostic replay and outcomes confirmed completion and two successful operations. Both watch modes validated against the schema for both runs. The earlier failure returned exit 1 and a cancelled operation.

Trial br1590 added delayed-error and stopped-endpoint cases to the loopback fixture. Rebuild xmind_browser_session_contract and run ctest -R '^native_browser_session_contract$' --repeat until-fail:10 from the build directory. All ten passed. An older failed probe could not revoke a newer selection. After the fixture server stopped, the binding was empty and Settings reported offline and disconnected. Manifest 5a7f5caeb7b583b102e611030d3277bc543e600a6cd76277901a71467aab6144 matched after testing. The xmind, xmind_cli, Edge test and Edge executable hashes matched br1588.

# Mac browser upgrade and approval checks

Environment was macOS 26.7.3 arm64, external Edge, Vue checkout 50aaa3c75d4caed0a73b85e870ed907a76f9ec44 with the existing cinema site. Its index.html SHA-256 was f15dcc2c35e1e8a7488243bfbe57f59d3bfe86252817eaf5a2856226d800ff3d and stars.json was f3b54da5219579c35da4c85e6ba795e158c4692dc649177ad852a643d6b17639. The test uses the existing project. No benchmark file edits were requested.

## Rebuild and restore

- Use the [integrated agent](20261216-browser-agent.md) built against the fixed 20261125 runtime. The deployed native executable SHA-256 was 79ab0214de86902f8ecb98d76632e9c9f31f7e9736b65daaa14c5449867b35e9. Node 22.24.0 generated the assets. Extension package-lock SHA-256 was 12f6b931731593c61e3512fc78ef0000184cc64620d0db8490a1061656269011. Served chat.js was fb343f63eea006519d5903c7f514b8280a36d7bd481baac467ab66c20fcfe09e.
- Trial ext1501 failed its inventory check, with 731 passing tests against an estimate of 730. Compared all test names against the 724-test baseline and identified seven added tests including the workspace uncertainty case. Trial both1502 ran both viewSuites serially with test concurrency 1. All 731 extension and 256 browser tests passed without skips. The frozen source and asset manifest digest remained c977825b3ecdd1da4414ab6a12eb1c9a006ef52919db028d862b48174a7fd987. The browser approval test verifies literal text comes before Allow and malformed arguments leave only Deny available.
- Confirm no draft, running turn or queued submission. Back up the database using SQLite backup and preserve the prior executable and UI. Trial 1503 could not open the copied WAL database read-only. Both standalone copies passed quick_check using immutable mode on the backups only. Trial 1504 installed the tested files and sent SIGTERM to the local launchd service. The listener on 52337 returned. Compare the served index, browser.js and chat.js byte for byte with generated assets.
- The preview did not restart automatically. Its old operation 5348cfc37cddc8ad050d20241679b924 stayed uncertain with reason server_restart. After checking the old PID and port had gone, open the server conversation in Edge and submit `/server start 5173 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5173`. Approve the literal local command. Run 64b0908b865740c4852475f78d584b29 completed with zero model requests and HTTP 200. The served index matched the file exactly.
- Use SQL EXCEPT from the backup to the running database for runs, events and session_inbox. Zero old rows were missing or different across 1,316 runs, 89,621 events and the saved inbox. Both prior actor answers were visible after reloading Edge. This comparison excludes mutable operation state.

## Revoking a pending approval

Use the upgraded Edge WebUI with Default permissions and CantorServe gpt-oss-120b-4080x2. The first output limit was 300 seconds, network idle 60 seconds, call 480 seconds and run 600 seconds. Use Browser use in Settings to launch visible managed Edge with a temporary profile and vision disabled. Leave open and detach, then discover that dedicated browser as Existing. Only about:blank was listed. Preview was unavailable until explicit tab selection.

Submit this request.

> Use the connected browser to open http://127.0.0.1:5173/ and read the main heading. If I disconnect the browser, stop and tell me you lost access. Do not use other tools.

Run 31fd0132f44f4b5fbaff3ac889570867 proposed the expected local navigation. Checked the URL above Allow tool. Disconnect in Settings while approval is pending. Exercise the stale Allow button for this local fixture. Operation 79123d44cd1ebe7c7f625a8df642dc4f failed with backend_authority_unavailable_before_mcp_dispatch. Rediscovery showed the same blank tab. Disconnect again. The run failed with agent_execution_failed after one model request, 6,237 input, 57 output, 0 cached, 98,977 ms to first token and 103,325 ms of model time. Elapsed time was 123 seconds. The negative test passed for revocation and failed for the initial generic diagnosis.

Trial both1505 added recovery rendering for this recorded failure. Replayed and late-arriving operation results are tested separately from uncertain dispatch. Ran the same two suites with 732 and 256 passing tests and zero skips. Manifest SHA-256 stayed d94147909377e01b4688f475d61165b12601d554c7f610548fb77579335715c8. Installed only the regenerated chat.js (SHA-256 ceedaded642f4e2b138705adcf025b169b4cec8f0c7636edbfb6191d0024606c). Reloaded the WebUI and confirmed it described the stopped browser action and gave the Settings recovery path. No old operation was replayed.

## Existing-tab recovery and live activity

Reconnect to the same dedicated window with an explicit selection. Send the following.

> Open http://127.0.0.1:5173/ in the connected browser. Choose Female in the Show dropdown, then check the updated page and report the selected option, total and first name. Use the browser only.

Run f152ff76fa5f452e80754675a0221944 opened the authorized URL. Request two and its nonstreaming retry both returned HTTP 200 with 32 output tokens each and no usable answer. The run failed after three calls with 18,491 input, 119 output, 0 cached, elapsed 295.5 seconds. The live preview still showed All. Reload during retry restored request three with its elapsed and call limits and a single navigation history row.

Trial br1506 found that the new Activity test was reading the output element instead of the structured event details. After correcting the selector and updating late origin evidence, br1507 passed 257 browser tests. SHA-256 of the input manifest was 064c04893ac046f969e6ae32f2c6d6d0f34d4ae2296f8b51596aed30b1cfe90d. Served layout.js was d1cbcf01360875c955842f5891f93e8aac589b47417a8468e5291f6b31566d1a. Live Edge showed Open page with the loopback origin. The next turn displayed Read page, Select option and Read page as separate actions with distinct waiting, working and finished phases.

> Continue on the page that is already open. Read it first, select Female in the Show dropdown, and verify the new count and first name in the browser. No other tools.

Run 52e0dc58f9564b8080de8439dfeefeca recovered from one empty response using a document retry. Approved a snapshot, selection of Female on control 1 and a fresh snapshot. The first snapshot had All selected and the next had Female, Total 819 and Ai Liya first. The Settings preview showed Female and 819. Independently filtering stars.json by gender equal to female produced the same count and first name. These two model runs used the initial upgraded binary, before the browser-only restriction.

The recovery turn completed in 8m 43.8s. Its final answer correctly reported Female, 819 and Ai Liya. Five requests used 32,525 input and 225 output tokens with 0 cached. The earlier empty result was preserved.

## Browser-only scope

Trial br1508 used the same native targets and verification as br1497. The staged browser-only source matched 2,921 blobs. The 15 CTest cases passed in 50.23 seconds and the visible Edge contract passed. The unchanged input manifest SHA-256 was 55d2f7fbc61988c9765adbf6a01d5d970f21921044e5924f4e564fb2b6450321.

For upgrade1509, disconnect the isolated tab, stop the server in its own conversation via `/server stop 5173` (run 9cb5a830d69440749d084e38c740bb61), and check that operation 83d5c3159978122b17f490c3ec7e0f03 succeeded. After confirming zero active operations and no pending work, use the backup and restart procedure above with executable 56c9ec2db0512757bac11d13667bf765f51ce013eb62127c2ccba43c0456df49. The backup comparison now also included every operation. All four tables preserved every prior record. The approved preview restart in 5e7f0399149b44aaa78eafc95ebf744d returned HTTP 200 and the exact index.

- Disconnected request 8a4748daaf90401aa79795630b06c26a asked “Use the browser only. Read the heading from the selected tab.” The WebUI directed the user to Settings, with no model requests or operations and no fabricated page result.
- Replayed the first dropdown prompt with a new managed Edge window in 42913edfb69540b2ba72de397eb6db8b. The first request dropped from 6,217 to 875 input tokens. Both attempts returned empty content and each reported 875 input, 46 output, 0 cached. The failure remained visible with zero operations. Stream and document fallback used the same generic instructions.

## Retry format

Trial br1510 added explicit one-step browser syntax. Its 15 native checks and visible Edge test passed. The input manifest digest was 2b674db86963224f2124e5dfd3a9dff4e98e7ed38205ac1872b5d0440fea4934. After stopping the preview and closing the temporary managed browser, upgrade1511 preserved all four tables and installed executable e7c2161aced84d196239589ebe77ecb0451ed21e337d204c98145e503d443892. Restarted the preview via the WebUI and ran the identical prompt in a blank managed Edge. Run 47135f1018004f868e55a43a736e0aff still failed with two empty replies, 2,302 input, 103 output, 0 cached, 48.45 seconds, zero actions. Changing the retry wording alone did not resolve the failure.

## Browser-only JSON retry

Trial br1512 verified 2,921 blobs and the unchanged native input digest 30a155e9be8d680fc91df493487c48fb8d10e1609f614362c94740de66abe4cd. All 15 native tests passed in 48.87 seconds and the visible Edge contract passed. Upgrade1513 installed 8c4b7439bb4d049f77861e171b581b58b5a47c5df6d9d8a779089c0942d160ed with no differences in runs, operations, events or inbox compared with the backup.

After restarting the preview from xMind, repeat the dropdown prompt above in managed Edge, then send “Use only the browser. Go to http://127.0.0.1:5173/ and tell me the heading.”

| Run | Input / output / cached | Time | Stream then JSON retry |
| --- | --- | --- | --- |
| 60c142859e0e411981cac5aec491dd44 | 2336 / 103 / 0 | 51.75 s | Empty then empty |
| 3f64b6dfb2f54ac689b416321eba4ac4 | 2444 / 106 / 0 | 57.94 s | Empty then invalid action |

All four responses had HTTP status 200. Navigation retry request a7005d3a79e94246a09d48ec8047d56e failed validation. Neither turn executed an action. Edge remained on about:blank until the managed instance was closed through Settings. The preview HTML and served UI entry point, layout, chat and browser scripts matched disk. The benchmark Git status digest remained unchanged. Reproducibility remains open. Diagnose the response format before changing action handling.

## Managed Edge follow-up after diagnostic upgrade

Commit e1aea488 classifies rejected proposals without retaining drafts. A synthetic provider contract covers an unfinished outer object, trailing data or another object, missing tool, non-object and imitated receipt. Browser and extension tests check fixed labels and unknown-category fallback. Action validation and retry limits remain intact.

- br1514 checked 2,921 blobs, then passed 15 focused native tests in 48.44 seconds and the visible Edge controller contract. Native input manifest SHA-256 8c6339f6352fa61692036d21c5cc3319685aacd5fe4599c52dc960f9dc57a0bc matched after testing. both1515 passed 732 extension and 257 browser tests with no skips and unchanged manifest 232bd1a1a5326ba536c9ddc58a87bcb5de13540e9696c3d11b368eda42925dc9.
- Stopped port 5173 in the benchmark session. The first upgrade precheck stopped on trailing spaces in the process start time. After trimming whitespace, upgrade1516 installed 4971151d56c06a7e5f4fb544aa6eedcb652b5eaa70884267ad412320ee3c5c03 and the two renderer scripts. No missing or changed prior rows in runs, events, operations or session_inbox. The approved preview start 312f37d8436e4d68a91539e9486fa023 returned HTTP 200.
- In the Edge WebUI, start a blank managed Edge browser and use CantorServe gpt-oss-120b-4080x2 with Default permissions. Submit the following requests in order, reviewing each action in the UI.

1. “Use only the browser. Go to http://127.0.0.1:5173/ and tell me the heading.” Run 66f8647677de4c1e81b0c171abc1049f navigated and read a snapshot. Reported Film Actors & Actresses in 144.6 seconds, 3 requests, 7,876 input, 132 output and 0 cached.
2. “Use only the browser. On that page, choose Female in the Show dropdown, then tell me the selected option, total and first name.” Run 6ff89a9250b643f5af6d5b7f8e02d620 selected Female at index 1 and read a fresh snapshot. Reported Female, 819 and Ai Liya in 224.9 seconds, 3 requests, 13,466 input, 132 output and 0 cached.

Served HTML and stars.json matched disk. Verified the h1 and independently filtered 1,593 records by gender, confirming 819 and the first name. The benchmark Git status digest remained unchanged. Both completed runs' model.usage sums matched Edge. Closing the temporary managed browser and reloading the WebUI restored the second answer, totals and both completed Activity rows.

Neither successful turn reproduced the earlier malformed reply. These diagnostics do not establish a cause for the historical failures. The combined single-turn task from a blank tab, consistent latency and repeatability remain open.

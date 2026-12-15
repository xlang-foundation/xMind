# Lost Send confirmation in a live VS Code development host

Reproduce using the [isolated Mac development host setup](20261215-vscode-mac.md) with the existing Vue benchmark and external Edge session 4359707cf1123cf6be73a58f3239e8af. Keep normal user profiles separate. Both turns used Default permissions and CantorServe gpt-oss-120b-4080x2.

## Controlled interruption with a real backend

Select [Tools/vscode-lost-receipt.cjs](../../Tools/vscode-lost-receipt.cjs) as the extensionTestsPath with extensions/vscode as the extensionDevelopmentPath. Use the external loopback API origin in XMIND_UI_BACKEND_ORIGIN, a new private ready path in XMIND_UI_READY_FILE, and an owner-only one-use FIFO for XMIND_UI_TOKEN_PIPE. Use in-memory secret storage. Set XMIND_TEST_SESSION to the selected conversation ID and XMIND_TEST_PROMPT_SHA256 to the SHA-256 of the exact UTF-8 prompt without a trailing newline. Use a fresh test host per interruption.

The test host intercepts the successful response after a real direct run has been accepted. It discards that response and interrupts the immediate status lookup for the same ID. It restores the normal request method before the user checks again. Inspect the ready file's .fault companion for admission_reply_dropped and first_lookup_unavailable on the same run. The fault is injected in VS Code only. All backend admissions, tool events, model calls, answers and usage are real. Use a separate authenticated CLI observer with `watch RUN_ID --after 0 --jsonl --stop-on-input --diagnostics`.

## Before the label fix

Continue after [the Edge toReadonly search](20261215-send-observation.md). Press Enter in VS Code with this prompt.

> Now use workspace search in that same directory to find the definition of toReadonly. Quote the declaration and explain what happens for primitive values. Include the filename and line number. No edits or shell commands.

The draft remained intact, but the button changed to Queue after background discovery. Pressing Enter again selected 77d97b7dae154809b0b4601128d9c4e1 at 11 seconds. The session grew from 111 to 112 runs. A single search and a single read occurred at 30273–30276. Edge and VS Code both showed reactive.ts line 444, the generic declaration and the unchanged primitive value. This matched the source at 444–445. Both clients showed 4,123 input, 192 output, 0 cached and 4,315 total in 83.9 seconds. CLI watch exited 0 at 30460.

## After the label fix

Edge stopped the owned cinema service in aafdb8534a314c8985a035e634010451. All sessions were idle at the refresh. Reviewed restart c2c171263b7e4cf3b30b570d83de0e13 restored the site with 1,593 records.

> Search packages/reactivity/src for the literal text `isShallow(`. In ref.ts only, report the matching line numbers and quote the expressions containing the calls. No edits or commands.

Click Send in VS Code. Wait for the prompt to appear in Edge and click Check run in the editor. The button remained Check run despite the busy session. The draft cleared and the editor selected dd9ac935e94947f9a6f6e90122be3c10 at eight seconds. Both fault markers identified this same run. Select Show active turn in Edge. Events 30479–30480 recorded a single search with 13 matches across 13 files. The session grew from 114 to 115 runs.

Both clients showed the same two matching lines from ref.ts. An independent `rg -nF 'isShallow(' packages/reactivity/src/ref.ts` confirmed 146 and 398, including the trailing || on 146. The reply quoted that line alone, not the entire multiline condition. Both clients showed 4,204 input, 129 output, 0 cached and 4,333 total tokens in 76.3 seconds. CLI watch exited 0 at 30542. The session still had 115 runs and one model request for this turn after completion. The Vue fingerprint from the [source search check](20261215-native-source-search.md) remained `e9eec70172f286b83c2604a04818bd0f26138dd74bcb59193c3ab9a6f7551f9b`. The served stars.json matched disk. Both isolated launchers exited 0 on window close.

## Regression checks

Run the [seven client test files](20261215-send-observation.md) before and after asset deployment. The first run (check-run-1) failed the new renderer assertion because switching to another session left a stale Check run button. Refreshing the button on draft switch fixed it. The next two runs each passed 635 tests with no skips. Tests include missing or replaced receipts, busy-session recovery and switching conversations. A missing receipt cannot turn a check into a new submission. The saved ID is scoped to the pending prompt and verified against local storage before lookup.

| Local inventory | SHA-256 |
| --- | --- |
| check-run-1 failed inputs | 6350eee72b3c636bcd35e9880b34c7c855181326c4988272f60866f3c11023c6 |
| check-run-2 corrected inputs | 55ca3d03fea0013481812ec8a995e133500720e4b2ac7e54bfb19c052685707a |
| check-run-3 deployed inputs | ce067422c42d12f94c3971ccab67c9780f4aa7d73bcc6879c84609b1caa57d02 |
| Development host fault entry point | 20cc0fc6056787582fee563f9a945e91496cde212bb8ff0ec0161495e58b6fcb |
| Served client.js | 1e44f83fa2f21e2a120eb879d7be45fb5efa8d7c158880e1e18602ffc708bd85 |
| Served chat.js | 5ae7966dc768fbf132ce1dd42eb754ebc6f0f4b8e6e3a667ea60fcd4ce6ff3b4 |
| Served browser.js | d0a9b686c38e61848225af0d16470f531ec17360da0057f9679d1d2d93f5635c |

The tests ran against the existing working tree. The staged scripts passed syntax checks separately. Edge observed both interruptions from another client. This check does not establish browser-side response loss in live Edge, installed VSIX behavior, Linux or Windows.

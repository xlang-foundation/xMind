# Desktop access checks through the Mac coding agent

On December 16, 2026, the existing Vue benchmark was served at the local Edge UI using Default access and CantorServe gpt-oss-120b-4080x2. The integrated backend SHA-256 was `608a7130822478f021760553d1b00ec544ac53001c8a15712fd58b8c76296b74`. The matching peer SHA-256 was `cc7d202713a815bf48d528f2434aaf36c7026c9fa89f64f3948a9ad5db23078d`. The owner supplied no desktop document and did not change OS permissions. Use [the read-only peer setup](../desktop-mcp.md) to reproduce.

## Real Edge conversation

> Check your desktop access on this Mac using the desktop_use status action. Tell me whether Accessibility is granted, a document is selected, and typing is enabled. Do not change permissions or run shell commands.

Deny the proposed permission check. Run `e84c4384e9b447ec8b4e4ec7a3c9ab08` recorded one operation.denied, no operation.executing and run.cancelled at 74206. The CLI reported one denied mcp_tool operation. The model request used 3,931 input and 29 output tokens with zero cached. The peer can start to negotiate its schema before approval. This denial prevented invocation.

> Please retry the desktop_use status check on this Mac and report the three settings from the actual tool result. Do not change anything.

Confirm the new approval describes the macOS Accessibility status check, then allow only that action. Run `4768af7da38a4693b0df41fd6080eadf` recorded one admission, one ready, one executing and one successful operation. Operation `6d738c3c443016ed2561f7d53bbe7520` returned false for accessibility, bound and input_enabled. The answer accurately reported all three. Two requests used 7,955 input and 69 output tokens, 0 cached, 8,024 total over 141.4 seconds.

Using the application client with the watch schema, detach at provider traffic 74214 and resume through 74274. Replay from zero matched all 68 events excluding observation times. The CLI outcomes command returned one succeeded mcp_tool operation. The two run IDs and operations stayed distinct.

The first build showed a generic successful MCP dispatch in Activity. After adding a receipt view, restart the idle service and reload Edge. Open Review on the retry. The result was “Accessibility not granted · No document bound · Typing disabled”. The [isolated editor procedure](20261216-installed-handoff.md) with the local unsigned Apple Silicon 0.1.103 VSIX restored the same run, answer, metrics and saved permission line. The archive hash was `3d340d4aadec5192965bfda4d7e586ea303f49f881f5f69c96d61d0608afdf6e`. All 25 entries matched after excluding installation metadata. After manual Quit the launcher returned 1, the extension host logged exit 0, and the temporary pipe and development manifest were absent.

## Regression checks

- The existing integrated Mac checkout included earlier browser changes. Trial 1051 passed 16 selected native checks, including the independent stdio driver, native MCP discovery, argument validation, unavailable target and rejected input. Session model isolation and persistence passed separately. The selected Vue inputs remained unchanged and the restored managed preview matched its HTML.
- Trial 1055 substituted staged versions of modified tracked Native files in the existing build mirror, then restored the integrated sources. Eight checks passed for the desktop, POSIX MCP client, source, CLI, command and edit replay targets. Trial 1063 passed all 16 selected checks after restoration. Both rebuilt executables matched the installed binaries byte for byte. This was not a clean clone or a platform release test.
- Trials 1049 and 1057 reproduced missing desktop labels and missing result presentation. Trial 1058 passed the three focused tests. Trial 1059 passed 998 of 998 browser and extension tests with [the embedded runtime](20261216-command-recovery.md). The renderer rejects mismatched operations, requests, configuration revisions and malformed or unexpected result fields. Test inputs matched before and after execution.
- Logs are under the existing .agentflow/macos-web-capability directory. The peer status result concerns this environment. A different user or signed package can have different OS permissions.

No real editor input, screenshot, save or reopen was performed. Document inspection was tested with controlled fixtures and denied access. Windows and Linux desktop integration and the complete R10 workflow are still open.

## Shared MCP review and reconnect

On the existing Mac Vue benchmark use native executable SHA-256 c6a73078a0ddd6c1758614ef4861cf2a3bbf1864f0e6237aff9de371fb7b4777 and served chat.js SHA-256 27b7af278a23212d68051f61d299d1eccdbfff0fedf5c7c7895d45aa9e9b0ab4. In external Edge use Default access and CantorServe gpt-oss-120b-4080x2. These local actions made zero model requests.

The owned preview restarted with run 7eab7e0fae5f47cd92452d12a77d08b3. The separate site in Edge showed 1,593 records. In server session 4359707cf1123cf6be73a58f3239e8af submit `/server check 5173 "Total: 1593"`. Run 2d0c9d0bc70c466ea4c4b8f55f55caf6 failed before approval. The local shortcut requires the separately configured browser peer in posix_agent.cpp. No xMind browser verification is credited for that attempt.

In fresh session c0fb5fae57219b7f743d3cd3933af0c5 send this twice, waiting for settlement each time.

> Check the current desktop permissions on this Mac. Is Accessibility granted and can you type? No shell commands. No edits.

1. Review the status-only scope, xmind-desktop, desktop_use and configuration 1 above the decision buttons. Deny operation d3910eb35ecb300be0b12db05bce7a1e. Run ab92b837a06a4fbba609022e4dab5a21 cancelled. Its journal had one awaiting approval, one denial and no execution.
2. Reload Edge while the second decision is pending. Reopen review and compare operation ID, scope and configuration. Allow only the same status check. Run c120fa61c83642bf9febfe46948151b5 completed. Operation dae8975d2c2d1647e714798bc75cee5e recorded awaiting approval, ready, executing and succeeded once each. Check operations.arguments and operations.result in the read-only journal. Both proposals used only the status action. The second response reported accessibility, bound and input_enabled all false. The UI agreed. No macOS permissions were changed.

The shared renderer previously put generic MCP identity after the controls and nested arguments in collapsed operation metadata. The new test failed on that order. It checks tools, resource URIs, prompts, literal large numeric IDs, HTML escaping, malformed arguments, conflicting identity fields and denial. The desktop fixture now includes configuration revision 1, matching the native contract. Run `node --test --test-concurrency=1 views/browser/tests/controller.test.cjs views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js` from xMind. All 423 passed with zero skips. The live check covers the native Mac status peer. External peer writes, browser verification and the installed editor require separate evidence.

## Isolated Edge assertion results

The previous shortcut failure remains recorded in run 2d0c9d0bc70c466ea4c4b8f55f55caf6. On this Mac the local launch job did not set either browser checker path. Follow [optional browser check setup](../browser-view.md) for the current service only. Use the existing runtime copy of Tools/browser-check.mjs outside vue-benchmark (SHA-256 17e0e1e801a4c689feebf82a8e37e482ab249abfeda88c67336ae4a6ce92556b), playwright-core 1.66.0 and Node 26.12.0 (958810801e23d50ee96c648b269ab1c37e73510d7de7e38f797e6822b5003b3b). Stop the owned preview first, verify the backend is idle, then set XMIND_BROWSER_NODE and XMIND_BROWSER_PEER to the absolute executable and script paths in the local xMind job. Remove those two exports to undo. This setting belongs to the submitted launch job and is not a packaged default.

Using the same native binary and Default access in external Edge session 4359707cf1123cf6be73a58f3239e8af, start the preview with `/server start 5173 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5173`. Review each request to xmind-browser / browser_check, revision 1, and approve only the shown arguments on http://127.0.0.1:5173/. These commands used zero model requests.

| Command | Run | Browser observation |
| --- | --- | --- |
| `/server check 5173 "Total: 1593"` | d3b04eea1cab4d75ac4686450b3566de | Passed |
| `/server input 5173 "Search name..." "Chan Hung‑lit" "Total: 1"` | 3ba952d3bbbb4179a9885ffbe5fed5a8 | Passed with U+2011 |
| `/server check 5173 "Total: 1594"` | d502c6d4b46f4da88340c6725116cd45 | Intentional failure, expected text absent |
| `/server input 5173 "Search name..." "Chan Hunglit" "Total: 0"` | 2ad9dcc43624452c89d2381b39580985 | Passed after the UI update |

The journal shows four successful MCP exchanges. Three responses had HTTP 200, zero page errors and a matched expectation. The third returned passed=false and reason=expect. Despite the failed run, the original recovery list displayed “MCP tool · reported success”. The new renderer test reproduced it. Reloading Edge with chat.js SHA-256 6d09d2c39884bf7c07199487fb7ff03423654afc5a67c61a1173be1f7c2706f0 displayed “Browser check · failed · expected text not visible” in recovery without running it again. The fourth request showed “Browser check · passed” in both chat and the operation heading. The three suites above passed 424 tests with no skips. Independent visible Edge searches returned 1 and 0 respectively, then 1,593 after clearing. The benchmark inventory remained identical to cinema1557.green.

This checks the isolated Playwright Edge peer. It does not qualify the native attached browser, an independent third-party peer, the installed VS Code extension or other platforms.

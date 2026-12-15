# Slash discovery · macOS arm64 · 2026-12-15

Partial evidence for R2 and R11. This covers the working copy on top of 2481415b. It includes earlier uncommitted runtime and frontend changes. A clean source checkout and other platforms remain unqualified.

## Reproduction in external Edge

1. Open the authenticated local xMind UI with the existing vue-benchmark workspace. Inspect the selected run. Type a slash at the beginning of the empty composer. The deployed Mac build offered Activity, Metrics, Files, Changes and Server.
2. Filter with `/ser`. Enter filled `/server ` and offered start, status, restart and stop. The managed browser check and input commands were absent because their peer was not enabled. Clicking start filled the draft without starting a run.
3. Supply the benchmark server arguments and submit explicitly. Run 0c5e5f093070ed9fb2810667ada53bac started the server. Arrow Down and Tab selected status. Adding 5173 and submitting returned HTTP 200 in 82681d17222aaaf92ba8b38e099be521. Escape preserved the slash and dismissed the list. These two runs preceded the panel shortcuts.
4. After deploying the panel shortcuts the managed server was restored by 4d2eab70291f017d0796782f928943c2. Filter to each of `/metrics`, `/files`, `/changes` and `/activity`. Enter only filled the composer. Open selected the corresponding tab. Activity still showed the same completed run. The journal showed no additional run and zero model calls in that server run. Served stars.json matched the workspace file byte for byte.

## Controlled checks

The native application CLI and chat provider contracts passed. Node's test runner passed 514 cases across the VS Code client, renderer and extension-host suites and browser controller, layout and classic-script suites. The host harness exercises a simulated VS Code API. It does not qualify the installed IDE. The first wider run exposed a Windows-specific attachment fixture and client membership check. The corrected test uses the host path convention and checks the original queued file path, identity and membership revision. Negative membership cases reject cross-platform identities, relative paths and traversal.

The POSIX direct agent still rejects prompt file attachments. A passing client fixture does not demonstrate backend attachment support. Workspace catalogue routes still require Windows. Public skill and MCP prompt completion, CLI parity and multi-platform real-host verification remain open.

## Deployed SHA-256

| Artifact | Digest |
| --- | --- |
| Native/xmind | 0c9c09eba8b8d1718eaab76cd2d5772313276a144fdc35150332ec4e899ee0c5 |
| chat.js | 812da9a8a65b5abdba119fe1d8aecb4a264e675efbd192cecbd57a53646b6b48 |
| chat.css | 35a7342ac4b5f3566035033811bf5ec16c04874a2783cf745f070a578efc511a |
| browser.js | c3b1d5691562bc2d1b2c3fa5f05ad408480ca0c3905ea4631b8afb8e3138de7a |
| client.js | aa33139bafd37d9bb644b9dbdf859e0f00f39277d0f5146ca56df153a80e553e |

## Local command help and reserved names

In external Edge on the Mac, open the existing benchmark session with an empty composer. Type `/he`. Enter fills `/help` and the button changes to Open. A second Enter opens Command help. The local shortcuts and server actions appear in separate sections. The server list showed start, status, restart and stop. Clicking status filled `/server status ` and returned focus to the composer. The test cleared this draft without submitting. The journal maximum sequence remained 37834 and the benchmark, runtime and served asset inventory matched before and after. This exercise made no provider call.

The UI and workspace parser reserve help, server, activity, metrics, files and changes even when the corresponding action is unavailable. A workspace prompt with a conflicting name needs a different ID. This protects both typed submissions and discovered entries. It does not establish direct native API or CLI policy parity.

The combined client, renderer, extension host, browser layout, controller and classic script run passed 603 tests on the integrated worktree (layout-246.log, matching input digest 632cb5d9e5ee7b845f9a58737f066a23f4dcca9faf086354a81fcbf1a6f808fb). The first run exposed early Enter on a lone slash and a fixture that expected workspace fallback for disabled server commands. The next run exposed a mismatch in the fixture's expected arguments after adding a submission ticket. Both earlier logs were retained. The final fixture checks actual native dispatch arguments, rejection without a workspace call, and the matching submission acknowledgement.

The deployed chat.js SHA-256 was 53600cf795b19c745d3b613b0debd9fdef497cd0b1191c148a3fee6d4b9b750f and client.js was 7b07a9eb9a940a439ebde67c19bf97d77796c12c72ac28ac5627b5e503439c43. The installed editor was not retested. The simulated extension host and renderer used pending local changes outside this patch.

## MCP settings and skill review

In external Edge on macOS, type `/mc`, press Tab, then click Open. The first run left focus on the provider key because Advanced was collapsed. The regression fixture now nests MCP settings under a closed disclosure and checks that the key field receives no focus. After redeployment Edge reported Advanced expanded, focus on MCP servers and a visible List resources button. Close settings without requesting resources.

The Mac backend had no registered MCP servers and reported skill controls disabled. Typing `/skills` showed no matching commands. Open explained that the selection was unavailable and kept the draft. Clearing it restored Send. The event sequence stayed at 37866 and the benchmark and served input inventories matched before and after (edge-254). Supported catalogue selection, stale IDs and absence of attachment or model submission were checked in the renderer fixture. Live skill selection, MCP prompt retrieval and installed editor behavior remain unverified.

All 605 integrated tests passed in layout-251.log with matching input digest 7e3951abbc6e6544c4546d65b3457a8b6dbb7dc3dd2a5d1407c0b6ed9487357f. The deployed chat.js digest was 5456e56df8673c7e479e8d12e4b2830908e048f6a8454052fb854e3b65d48449. This run included pending worktree changes outside the shortcut patch.

## Parent application command discovery

On macOS arm64, build the unified xmind target and run the application CLI contract from the existing benchmark directory. Use the local SDK module directory and embedded standard library.

```sh
node "$REPO/Native/tests/application_cli_contract.mjs" "$BUILD/Native/xmind" "$SDK/modules" "$SDK/lib/python3.14"
```

The first run (menu-255.log) passed the headless session checks and failed a capacity retry assertion. The build snapshot had stale application-client-v1.mjs and application-store-v1.mjs copies. After synchronizing both and adding the access race fixtures, menu-256.log passed through the final decision and lost acknowledgement checks. The input inventory digest was 0264d33fc56cda1b713d1b5a30f28c57d14f800f83fc1eef20b87e5b7573397c before and after. The signed local candidate SHA-256 was 901be3364284c8788aa5c358365e1be29b14bae6718b0640c02300badb16d6c0. This build included pending native changes in the integrated workspace.

With the existing Edge backend running, a Node parent invoked scoped capabilities and then [commands](../native-interactive-cli.md#discover-slash-commands-from-an-application) twice for the same benchmark session. The two outputs matched, including workspace identity and membership revision. Default access revision 0 exposed help, activity, metrics, files, changes, MCP settings and server draft preparation. Skills were unavailable. The journal stayed at sequence 37866 and the tracked benchmark and runtime inventories matched (menu-257). The running service binary was unchanged.

The contract exercises missing sessions, workspace mismatch and restart against the native backend. A controlled HTTP fixture checks skill enumeration, command name collisions, a foreign catalogue, denied access and a concurrent change in access revision. Live Windows and Linux checks, host rendering and workspace command submission through the application protocol remain open.

## Native skill catalogue on macOS

The native backend exposes `skill_catalogue` separately from `skill_controls`. The first allows inspection of metadata from the selected workspace. Attaching a guide or delivering its contents to the model still requires session support. The Mac runtime advertises only the first capability. The command menu uses it for local review. The CLI continues to recognize older backends that only advertise controls.

The macOS arm64 build used the same bounded YAML parser as Windows. Build targets `xmind` and `xmind_posix_commands_contract`, run CTest with `-R '^native_posix_commands_contract$' --no-tests=error --output-on-failure`, then run the application CLI contract above. The native contract passed in 8.35 seconds. Its existing search fixture covered nested and flat sources, metadata projection, explicit loading, manual-only guides, source changes between proposal and effect, cancellation, symlinks, hard links, duplicate IDs, invalid frontmatter and file size limits. The application CLI contract also passed through backend restart. The integrated input inventory digest was b779a5db1ffdc51eb9842cfb0891dc4ac15d67a46e25858ede77754b50b62625 (skills-259.log). The signed development executable digest was 05c69ab4aa6f5b214e00287eb0c5af6ad06e7b4a0a9288a6cf234177843b21b7.

The first Edge test returned no match for `/ski` despite the running CLI reporting an available catalogue. The shared JavaScript validator accepted only Windows workspace IDs. The corrected regression test checks a numeric POSIX device and inode and rejects a malformed identity. The live CLI response passed the corrected client. The integrated Node suite passed 607 tests before and after that correction (layout-260.log and layout-263.log). The final input digest was ee376d0467390ae6df12d78f9bb81ef284149728bdb04cdc9e812e61df053a86. These runs included pending worktree changes.

In external Edge, type `/ski`, complete with Tab, then click Open. The corrected build selected Activity and focused the expanded Skills summary. The existing benchmark has no guides. The panel identified the expected directory and review-only mode. Choose / refresh skills preserved the empty state. The journal remained at sequence 37898 and the runtime and benchmark inventories matched (skills-265). The cinema preview still matched its on-disk HTML. Populated Edge review, model integration, installed VS Code, Linux and Windows qualification remain open.

## POSIX conversation attachments and CantorServe test

The agent-enabled POSIX executor now supports explicit attachments. The catalogue-only executor without a configured provider remains read-only. Selections persist by workspace and session. Each model run snapshots the attached IDs. Only manual selections contribute bodies. Before a subsequent model request or effect, the executor checks the delivered source identities and digests. The integrated browser worktree also passes those checks to pending browser tools. The separate browser changes remain outside this commit.

On macOS arm64 the native commands and application CLI contracts passed (skills-266.log, inventory bb66084b9100157cc8e2f2f52cabc544f88108acc5a5c3931e7393f91c417fbe). The integrated Node suites passed 609 tests (layout-267.log, inventory 3b9638b3c99dcf26e7e70523b18635d3f8b2e3d48e1463ee9a89f39d30fb8d18). The deployed binary digest was 6acb20841219de90600f76ba55b74cfa3d00aebd6d3915fb471a3175d5df2fce. The expanded native contract passed in 8.94 seconds (skills-270.log, inventory db59030de48a845d1a21782f6310d910b56de5d3364dfef7d5b9d5bc24c113f3). It checks that the CantorServe text adapter and JSON serializer preserve the selected body in the system message and omit unselected sources. It also checks a real modified file against a captured precondition and independently injects a failed precondition after permission to verify that creation and process claims settle as failed before dispatch.

For the live test, place a manual-only guide at `.agents/skills/release-check.md` in the existing benchmark. Set two distinct synthetic labels in its body only. Create a session via CLI, select it in Edge, open `/skills release-check`, and click Attach. Ask for the first label and queue a second question for the other label. Then ask xMind to create `release-labels-269.json` containing both labels. Remove the attachment and ask a one-sentence C++ compiler question as a control. The CLI observed revision 1 with manual provenance and editing disabled during execution. Revision 2 was empty and editable after the control. The guide was removed and the empty UI refreshed. The cinema preview still matched its HTML.

| Run | Result in Edge | Input / output tokens |
| --- | --- | --- |
| 30accb49c2b94cd8b4e6590c784b9f6b | Phrase request failed | 3326 / 113 |
| d8653b14b11fbe55f9bda417bc89ef5b | Queued channel request claimed once and failed | 3364 / 118 |
| b2b6a902b1ed4605bc0102b9cbe7bc81 | Coding request failed before proposal | 3456 / 117 |
| 7b15b68aabd44c75b1b117f0bf62bfe1 | Detached control failed | 3014 / 112 |

Session 8bea448fc495ddee450605b6a24e4ff7 retained all four failed runs. At journal sequences 37915 through 37981, the first three runs restored the guide. All eight GPT-OSS requests returned HTTP 200 with usage, zero reported cache tokens and no usable final content. Each turn retried once and ended with provider_incomplete_action (empty). No operations or file were generated. The detached control's request IDs were bddfb09ce68a48148a5c77a8c2e554bb and 1cc9379a892f4b4da4247deed3fe077c. This does not locate the fault within the provider, transport or parser. Live model adherence and cross-platform qualification remain open.

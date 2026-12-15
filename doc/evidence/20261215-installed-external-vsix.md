# Installed VS Code client on Apple Silicon

## Packaging and installation

From extensions/vscode with the locked dependencies installed, run `npm test`, then `npm run package:external -- darwin-arm64 /absolute/new-file.vsix`. The output directory must exist. The client attaches to an existing local server. The Windows managed prepublish command still requires its verified runtime.

The first archive check rejected VSCE's canonical readme.md and LICENSE.txt names. The next build accounted for both names and compared all 24 extension payload files byte for byte. A first test attempt forced temporary files into .agentflow, triggering four Windows package license-path denials. The normal temporary directory restored those checks but exposed a /var versus /private/var mismatch in VSCE. Resolving the staging parent fixed the latter. All 440 focused checks passed. The full extension suite initially passed 611 of 614. Three tests mixed Windows paths with host-native file URL parsing. Using host-native fixture roots and encoded file URLs, including a space in the attached folder name, passed all 614 with no skips. These were test fixture changes only.

| Build or test | SHA-256 |
| --- | --- |
| Installed darwin-arm64 VSIX | f0a08a36dc6c1f243f8bcce05f5bf21be5551a6639453c2849570afa36054a6d |
| Final full test and package input inventory | 92ef0b9ef8f6bebec560ba49c0ee5dc70896329d0e7c2bc6bf2e2b50f202a3d4 |
| Rebuilt darwin-arm64 | 57f9ff035d3324d865196eddcfe6917452e5829fb0836e8d16df5edd6c9c62c6 |
| darwin-x64 | aa24f97db63c1ea070431940a3c4b1f548d390857b83200eae802acd7797875d |
| linux-arm64 | 06026b0b0a630461575856cd8474d67dd65e3f0f3ca3907875d6786c83386dbb |
| linux-x64 | d8aadfc4e67f4ed91ee1cc3a22773fcfeaa4cdc3cbaeb7f8df40c0e5ede82100 |

Input inventories covered tracked and unignored extension inputs, installed dependencies, Node and npm. Each before and after comparison matched. The four final archives declared the requested target in extension.vsixmanifest. A first shell comparison failed because a loop variable shadowed the zsh executable search path. An independent Node/unzip comparison checked identical entry lists and identical bytes for all 24 extension files against the installed archive. The two archive hashes for Apple Silicon differ. Payload equivalence does not establish deterministic ZIP builds.

Use VS Code 1.151.0 ARM64 with the isolated editor-profile and editor-extensions paths in the existing Mac validation area. Install with `code --user-data-dir "$profile" --extensions-dir "$extensions" --install-extension "$vsix"`. Listing showed agentflow-local.agentflow@0.1.61. All 23 non-manifest files matched the installed archive exactly. The installed JSON matched after excluding the installer-added __metadata object containing installedTimestamp, size and targetPlatform. Its targetPlatform was the string undefined despite the target in the VSIX XML.

Use the [test bootstrap](../../Tools/open-vscode-ui.cjs) with XMIND_UI_INSTALLED_PATH pointing to the installed extension. The test runner used a separate inert driver manifest in the isolated profile as extensionDevelopmentPath. It never loaded the xMind source directory as a development extension. As in the [Mac host setup](20261215-vscode-mac.md), only the test profile used in-memory secrets, a private one-use FIFO and disabled workspace trust. The bootstrap cleared the isolated profile's mode override, verified the external default and installed path, attached to the API and verified the existing Vue benchmark root.

## Two-way live workflow

Use session 4359707cf1123cf6be73a58f3239e8af in external Edge, with Default access and CantorServe gpt-oss-120b-4080x2. Submit the following once.

> Build and run the C++ interval benchmark in this workspace using make -f intervals.mk check. Report the demo output, test count and exit status from the actual command. Do not edit any source files.

The installed sidebar displayed Show active turn. Selecting it followed 95768e5a37704a9f8735851d8d89ae36. An authenticated CLI observer using `watch RUN_ID --after 0 --jsonl --stop-on-input --diagnostics` exited 4 at 30581. Both clients presented operation b1d05dc686d91f242540608f58478a92 for /usr/bin/make with literal arguments -f, intervals.mk, check in vue-benchmark. Approve once from VS Code. CLI watch resumed after 30581 and exited 0 at 30632. Events 30582–30584 recorded ready, executing and succeeded exactly once. Edge and VS Code showed exit 0, demo 8 and PASS 1005 interval checks. The two requests used 9,849 input, 103 output, 0 cached and 9,952 total tokens in 171.9 seconds.

Independently running ./intervals_test passed all 1,005 checks. Running ./intervals_demo on the original three pairs printed 8. The pair -2147483648 2147483647 yielded 4294967295. Pairs (9,1), (-2,0), (0,2), (1,2), (8,10) yielded 6. Source, header, makefile and test source hashes matched before and after. The two build outputs were regenerated.

From the installed VS Code sidebar submit the following follow-up.

> Read intervals_test.cpp and explain how those 1005 checks break down. What is the expected answer for the full signed integer range, and why? No edits or commands.

Edge showed the prompt without reloading. Show active turn followed 6b0843415e184650ab544667a0b10e12 with one read_file of intervals_test.cpp at 30635–30636. The CLI observer exited 0 at 31386. Both clients showed one request, 4,080 input, 1,033 output, 0 cached, 5,113 total tokens and 179.5 seconds. No command or edit occurred. Both showed five explicit checks plus 1,000 randomized checks and the correct half-open length of 4,294,967,295. The model described the random limit as “up to 20” but `rng()%20` produces 0 through 19. The fixed seed is 97.

The isolated host exited 0 and the driver manifest was removed. The four source hashes and Vue fingerprint were unchanged. The live UI script and served cinema dataset matched their local files.

## Scope

The captured working tree included existing changes to client.js, media/chat.js, media/chat.css and tests/renderer.test.js outside this packaging checkpoint. Results apply to that tree and the unsigned local VSIX. A separately running native server handled both turns. The archives contain no native runtime. Only Apple Silicon ran in VS Code with an isolated profile and test driver. Intel Mac, Linux and Windows execution, upgrade, rollback and uninstall remain separate release checks.

## Upgrade and rollback

On the same Mac, with the test window closed, all 616 extension tests passed without skips. The input inventory before and after was `ae6ba1126a0ac64eefeaaeb53c5644cc4a7d8b7118906842f9182a32be42d318`. Build with `npm run package:external -- darwin-arm64 "$candidate" 0.1.88`. This local candidate had SHA-256 `b5e77e2bc6871e4fba9ff4619de8d566089854694d3202f91ec1797f023e1c9e`. The source version remained 0.1.61.

With the same profile and extensions paths on every invocation, use Code's CLI to install the candidate over 0.1.61, roll back with `--install-extension "$original" --force`, uninstall with `--uninstall-extension agentflow-local.agentflow`, then install the candidate again. After each change `--list-extensions --show-versions` showed only 0.1.88, only 0.1.61, an empty list, then only 0.1.88. The installed payload matched each archive as above. Code emitted a Node DEP0169 warning during installation. The normal editor profile was untouched.

After upgrade, rollback and reinstall, load the installed workspace-backend.js with a simulated global managed setting. It resolved to external, managed and external respectively. The test bootstrap no longer clears that setting. For each version load its installed BackendClient in Node against the running local server. Compare runs and last-run events to native CLI JSON using deep equality. SHA-256 of JSON.stringify([workspace, runs, history, events]) was identical across all three reads, `67c55124a52297c9add5fef81c65c807674a69abf67881e414f12cc3f9c86dc1`. There were 117 runs, 255 history entries and 754 final-run events through 31386. The Vue source and Git state fingerprint remained unchanged. A separate client against a closed loopback port returned ECONNREFUSED with the generic message “fetch failed”.

These checks covered the VS Code installer and installed modules. They did not exercise the candidate sidebar, offline editor startup, native server upgrade, encryption at rest or recovery from server restart.

## Offline attachment and retry

The next Mac ARM64 candidate, 0.1.89, has SHA-256 `8c5b7eee47defd7042b1094c8fa4fc373926ddacc0b3f1430e94cb02ee92fb08`. All 621 tests passed without skips, including simulated editor checks for cancelled token entry, explicit retry, rejected credentials, refused connections and header or body timeout. The final before and after input digest was `d0dc2c9fdcdbdc592bc6a3e4a26baebece453de33612f88c854b6b05d4962432`. The previous 621-test pass preceded body timeout handling.

Install over 0.1.88 in the same profile. The CLI listed only 0.1.89 and the archive comparison passed. In Node, load WorkspaceBackend from the installed package with a trusted single-folder host fixture pointing at the real benchmark. Allocate and close an ephemeral loopback listener. Call attach on its closed port using a dummy token. The request failed with workspace_offline and left active undefined. Call attach on the same instance with the actual local origin and privately supplied server token. The physical folder and server workspace identity matched. Repeating the CLI and client comparison above produced the same counts and SHA-256. The test used real networking, a different origin on retry and a simulated VS Code API. Rendered recovery during a same-origin server restart remains open.

# Same-address recovery on Apple Silicon

## Native workspace and parent application

The first VS Code bootstrap exited without verifying the folder. A new check in [application_cli_contract.mjs](../../Native/tests/application_cli_contract.mjs) reproduced configured=false on the original executable. The first patched server reported the right folder, but the editor showed “Agent executor is unavailable”. A second assertion reproduced HTTP 503 on the membership endpoint. The final candidate exposes the authenticated folder and single-root membership without starting a web listener. Execution stays disabled in the provider-free configuration.

Run from the existing validation area with absolute paths and the Vue workspace.

```sh
node "$repo/Native/tests/application_cli_contract.mjs" "$program" "$modules" "$stdlib" "" "$workspace"
```

The script passed on the final binary. It created a session, started two headless servers sequentially over the same database and port, and verified authentication, physical directory identity, membership, changed authority, preserved Unicode title and disabled execution. Later portions of the script include simulated protocol peers. They do not constitute live inference.

To leave the serving binary untouched, the candidate reused Ninja's compile and link commands with distinct output names for server_main.cpp, posix_web.cpp and the executable. The original binary SHA-256 was `b99d885cea9ff327087854350631602fe8e37ffee9b23c89a3a62f1373a0ce96`. The final xmind-recovery90 digest was `9b626cf03f982bd8dbc9df6e4a2c87fda3cb44eb6978ce7f2474a5751e1759b5`. The native inventory matched before and after build and test at `91bed9eadc52a7035910c8ce9e7a99e7b963ae83287422cae4645b155ca9968c`. It included native sources, SDK, modules, standard library, linked project archives, existing target objects, build rules, original binary, runtime library, compiler and Node. Compilation produced warnings. This was an incremental working-tree test.

## Installed editor

Use the [installed test profile](20261215-installed-external-vsix.md) with the Vue benchmark. Start the candidate with `serve --workspace "$workspace" --db "$test_db" --port 57427 --modules "$modules" --stdlib "$stdlib"` using a private test token. Use the same token and database across each interruption. Create “Restart check 雪” through the CLI. Do not provision a provider for this scenario.

1. Enter an unsent Unicode draft. Stop only the test server and choose Refresh history in the sidebar.
2. Restart on the same port. Refresh history, confirm the draft, create a new conversation and switch back. Compare the native CLI session list before and after.
3. Verify that the old conversation retains its own draft and the new one starts empty.

With 0.1.89, Refresh history showed Ready but New conversation failed on the previous authority. With 0.1.90, creation succeeded and switching back restored the draft. While offline, an automatic access read still replaced the connection notice with “fetch failed”.

With 0.1.91, the offline sidebar said “Could not reach xMind. Start the local server, then use Refresh history.” It retained “Keep this draft 雪 90”. The test server changed from PID 2033 to 2262. UI automation was interrupted during reconnect. On reinspection the editor showed Ready, focus on Refresh history and the exact draft. CLI still listed the same two sessions. A fresh click on New conversation created only 13a7fcda0a6ab12d694d791aa6af2656 and showed an empty composer. Switching back restored the exact draft. The interrupted interaction does not prove which intermediate notices appeared. The test host exited 0. The test server stopped and the isolated profile's original backend URL was restored.

All 623 extension tests passed without skips. These include simulated stale admission, changed folder identity and queued Send rejection. The before and after extension inventory digest was `0e78d3931a3d21f68f76d64e94a067a437e4e6f169ab3344d002582de8ecb68e`. The locally built ARM64 0.1.91 VSIX SHA-256 was `d6e25d725eb893a6398ee7ca4d262aa58b5f5f3e2261fe50e3fb84727265926b`. The installed files matched the archive after excluding installer metadata. Both native and editor results include pre-existing working-tree changes outside this checkpoint.

The primary server remained on PID 92304. Its benchmark session still had 117 runs ending at event 31386. The live UI script and cinema data matched disk. This check covers idle recovery with a surviving editor window. Restart during a live model turn, editor process loss and release builds on other platforms need independent evidence.

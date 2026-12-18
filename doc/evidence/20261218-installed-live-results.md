# Installed macOS client and Edge on a shared run

On Apple Silicon the isolated VS Code profile initially listed only agentflow-local.agentflow 0.1.135. Code SHA-256 was `81244953f2f66b4baabf8701231bb1b4cc11ddabf8566053648c78663a563f83`. The previous archive matched all 25 installed files using verify-installed-client.mjs with SHA-256 `46abe945cd3080caecc4f4a575cde3868c2a610a2f92ebc47ba4b56ac05fdbf3`. Keep it for rollback.

Build from 5652ddd1 with locked dependencies and the existing test profile. Use a fresh archive name if repeating the build. The digest below identifies the tested archive.

```sh
d="$PWD/.agentflow/macos-web-capability"
vsix="$d/xmind-0.1.136-darwin-arm64.vsix"
installed="$d/editor-extensions/agentflow-local.agentflow-0.1.136"
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" 0.1.136
"$d/Visual Studio Code.app/Contents/Resources/app/bin/code" \
  --user-data-dir "$d/editor-profile" --extensions-dir "$d/editor-extensions" --install-extension "$vsix"
node extensions/vscode/scripts/verify-installed-client.mjs "$vsix" \
  49eb1e392b4c65c957bdef8d2306be502760767d2b629aea6457e89d75967865 "$installed"
cmp "$installed/media/chat.js" "$d/ui/chat.js"
XMIND_TEST_RENDERER_ROOT="$installed" node --test extensions/vscode/tests/renderer.test.js
```

Code emitted a DEP0169 warning and listed only 0.1.136 after upgrade. All 25 installed files matched. All 289 installed renderer tests passed.

## Live host

Use the [isolated test host](20261215-installed-external-vsix.md) with an inert driver as extensionDevelopmentPath, in-memory secrets and disabled workspace trust only for this isolated test. The local launcher creates a temporary owner-only FIFO at startup. The former pipe had expired. Stop the managed preview in the owning Edge session, verify idle state, take a checked database snapshot and restart the backend. Verify both listeners belong to xmind before supplying the private pipe to [open-vscode-ui.cjs](../../Tools/open-vscode-ui.cjs). The test entry point called run with an afterOpen callback waiting for a completion marker for up to 300 seconds.

The backend kept 2,014 runs, 8,578 messages, 119,111 events and 1,175 operations. PID 76948 held the API on loopback port 54347 and Web UI on 52337. The ready file verified installed 0.1.136 and external mode. Restore the [cinema preview](20261218-cinema-reset.md) through Edge. It showed 1,593 links.

The installed sidebar in the test host restored the cinema session d7d24359a64e68d35ff958c4d6125963 with Default permissions, CantorServe gpt-oss-120b-4080x2, earlier failures and the denied edit. It selected completed run e0961639443d476cb454966b9d91d75e and showed the same 8,006 tokens and 5m 4.0s as Edge. Select that session in Edge. Send once from VS Code.

> Edit cinema/index.html to add aria-atomic="true" to the existing live count so the whole count is announced when it changes. Leave the rest unchanged.

Both clients selected d3a2b69f37cb4450894d2d131cc73e5f. Edge showed elapsed 3s and VS Code showed 4s when inspected in succession. Both displayed “Waiting for first token…”.

At elapsed 79s both clients showed Waiting for approval. Review in Edge. The only diff added aria-atomic="true" to the live count. Allow edit once. At elapsed 89s both clients showed “Edited cinema/index.html” during request 2. The database recorded one queued run event, one pending approval and one successful replace_file operation `5f4cd7a4138cb9617f24abfa67892c18`.

Edge showed aria-live="polite" and aria-atomic="true" on the 70 results for Chan. Escape restored 1,593 links. Stripping just the new attribute from a read-only stream reproduced the prior HTML digest 094cc87e9ef54e8c0292a75ff80de40820e1500246b6bf79ddc34d27a25286f6.

```sh
w="$d/vue-benchmark"
node --experimental-vm-modules Tools/check-cinema-page.mjs "$w" "$w/node_modules/jsdom" 2c7ff916344191f9b354c201f1ab047be88e57a4efcdba8d049b81980b9eea70 971f4c582ee010fbcccf6ab17c8d58d1eea03ee15b2f1bdca6f311b5ee72d565 --reset --live-count
node --test "$w"/cinema/filter*.test.mjs
```

The original count node stayed mounted with both attributes in the six filter cases, Escape and two resets. Names, source links, counts, focus and all 14 project tests passed. Spoken announcements were not tested.

## Completion

Both clients restored Send and showed 2 requests, 8,509 input, 162 output, zero cached, 8,671 total and 2m 40.1s. The installed sidebar expanded turn 7 into rows of 4,076 input plus 117 output and 4,433 input plus 45 output. Both session summaries showed 52,135 input and 6,379 output for 58,514 tokens, 30m 17.3s model time and 31m 25.2s turn time. All 16 model.usage events reported cache counts. Their sum was zero. The test host exited after the completion marker and the owned driver manifest was moved out of the profile.

This proves one installed Mac sidebar handoff, not a fresh normal-profile install, screen reader speech, cross-platform behavior or performance under load. The in-memory test credential expires with the editor host.

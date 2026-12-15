# VS Code to Edge on macOS, 2026-12-15

## Real turn

Use the existing vue-benchmark folder and the running native backend on loopback port 52337.
Open the extension in VS Code 1.151.0 ARM64 with the external backend and select the same conversation in Edge.
The development host used in-memory secrets and a one-use private pipe. The initial untrusted launch failed.
Only the isolated benchmark host used `--disable-workspace-trust`. Normal profiles were unchanged.
The test bootstrap checked the server root before reporting ready.

From VS Code, send the following under Default permissions.

> Read cinema/名字 filter.mjs and tell me whether "  ZHU  " matches "Rebecca Zhu". Answer in one sentence and leave all files unchanged.

Both clients selected run `ef320cab9ad34c2b81314fd9ebf0a0bd` in session `4359707cf1123cf6be73a58f3239e8af`.
Both showed a 48 second wait and subsequently completed. CantorServe's gpt-oss-120b-4080x2 answered that the name matches.
The local implementation trims the query and compares lowercase strings. The single reply does not establish a fresh file read.

Edge showed the answer while the editor initially exposed only the completed state.
A missing Markdown dependency reproduced blank history in a renderer fixture.
After adding an inert text fallback and using Developer Reload Webviews, the editor exposed the saved answer.
Expanding turn 70 showed one request, 5,037 input, 79 output, 0 cached, 5,116 total and 86.1 seconds, matching Edge.
The exact cause of the initial webview failure remains unconfirmed.
The interactive bootstrap waits indefinitely. Closing the window ended the launcher with status 1 and the extension host logged exit 0.

## Focused regression checks

Run from the repository root with extension dependencies available.

```sh
node --test extensions/vscode/tests/{workspace-backend,editor-selection,client,extension-host,renderer}.test.js views/browser/tests/{layout,classic-script,controller}.test.cjs
```

Node 26.12.0 passed 598 tests with no skips in the working tree, including concurrent changes outside this checkpoint.
Before and after SHA-256 inventories matched for extension and browser sources, bootstrap, dependency files, Node and native executable.
Local logs under `.agentflow/macos-web-capability` include editor-posix-red.log, editor-render-red.log, editor-host-{1,2}.log and editor-posix-focused2.log with adjacent inventories.
Native SHA-256 was `1e16878cc24baf9684add6bf2d21005bea7e75d26071e7a53c6f785a7210e2f6`.
Linux attachment used a simulated filesystem. Managed launch on macOS and Linux, packaged extension installation and a three-client CLI round trip remain unverified.

# Installed VS Code, Edge and CLI handoff on Apple Silicon

## Setup

The existing Mac Vue benchmark and its local owner were used on 2026-12-16. The owner executable had SHA-256 `e5eb1fa367a0340d0a0da863eebbfca4ebd8d2a214c7e7404ed3bc347df8cc83`. The installed 0.1.100 extension differed from the integrated working tree in the controller, client, styles and chat renderer. The full VS Code test suite passed all 706 tests in trial 1003. The extension and browser input inventories matched before and after the tests and after packaging.

Use [the isolated Mac installation](20261216-installed-retry.md), VS Code 1.151.0 arm64 and the existing editor profile. Run the following from the repository root with D pointing to the existing capability directory. Keep the previous 0.1.100 archive. The build is local and unsigned.

```sh
(cd extensions/vscode && node --test --test-concurrency=2 tests/*.test.js)
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$D/xmind-0.1.101-darwin-arm64.vsix" 0.1.101
CODE="$D/Visual Studio Code.app/Contents/Resources/app/bin/code"
"$CODE" --user-data-dir "$D/editor-profile" --extensions-dir "$D/editor-extensions" --install-extension "$D/xmind-0.1.101-darwin-arm64.vsix"
"$CODE" --user-data-dir "$D/editor-profile" --extensions-dir "$D/editor-extensions" --list-extensions --show-versions
```

The archive SHA-256 was `81917d696ae2f66f16ca1d864135ea0d2e9010fd8122f4bb2c678d977f3ac44e`. VS Code listed only `agentflow-local.agentflow@0.1.101`. All 25 extension entries matched the installed files, excluding installer metadata added to package.json. The controller, webview, client, chat script and stylesheet matched the checkout byte for byte.

Launch [the selection observer](../../Tools/vscode-observe-selection.cjs) with the installed path, private one-use pipe, inert development manifest, in-memory test secret storage and session `d315d0b1a75a934ce48ec5eb29021483`. Only this isolated test host disabled workspace trust. The bootstrap verified external mode, package version and the backend root. The selection observer recorded real status calls. The user-facing checks used macOS accessibility on the installed sidebar and the external Edge tab.

## Checks

1. Inspect the saved [GC-enabled run](20261216-computed-reattach.md) `c1aa0e38244976c26199c9104cdfba2a` and expand its usage. The installed sidebar showed 463 passed of 463. Input/output by request was 3,782/45 and 4,395/100 with zero cached input. First token times were 57.80s and 65.6s. Both clients showed 8,322 total tokens and 2m 31.5s for the turn.
2. Start a new parent request through [the durable application store](../../Tools/application-store-v1.mjs) with diagnostics and tool receipts, workspace revision 1 and a fresh ID. Detach when the first model call starts. Have a new parent process resume from the committed checkpoint. No refresh or additional model submission is required.

> Read packages/reactivity/__tests__/computedReattach.spec.ts. In two sentences explain what the test checks after each stop and which defect it catches. No edits or commands.

The Node reference app used request `editor_mac_1006`. The CLI produced run `app_8b0cc54f52bc86fbdb5dd886100e92f20f59d38f3857826219764fa745e56b43`. Both clients selected it while running. Both showed separate provider traffic and reply timers. The new process resumed from 73115, completed at 73198 with code 0 and read the same terminal checkpoint offline. There was one source read, one model request, no operations and 3,982 input, 123 output, 0 cached and 4,105 total tokens. The answer correctly identified the count of one but inferred subscriber identity and a specific cleanup failure from the count alone.

3. While the parent turn is active, use **Queue** in the installed VS Code sidebar. The extension client goes directly to the local backend over HTTP. Use CantorServe GPT-OSS under Default permissions.

> Why is asserting observed stronger than checking double.value directly after the mutation?

The submitted prompt included the same explicit read of `packages/reactivity/__tests__/computedReattach.spec.ts`, a one-sentence limit and “No edits or commands.” Both clients displayed one queued prompt and selected `ebd69160bc838658560997c670eb1412` after the parent completed. The answer correctly distinguished effect execution from a direct computed read. The CLI observer detached at 73208 and resumed through 73270. A second replay matched all 72 events apart from observation timestamps. The outcomes command returned zero operations. Usage was 3,955 input, 89 output, 0 cached and 4,044 total in 1m 15.2s. Both turns had one admission and one read each.

4. Refresh VS Code history and reload Edge. Both retained the same completed turn. In Edge the run selector is available under Activity. Both Metrics views showed 47 turns, 79 requests, 16 failures, four cancellations and 16 retries. The 76 usage records summed to 270,293 input and 10,564 output. Both views marked 280,857 tokens as partial with zero cached tokens reported and 76/79 cache coverage. Before the final receipt, both had shown 276,813 tokens and 75/79 coverage.

The empty isolated window was closed manually. Its long-running test launcher exited 1 on close. The driver manifest and pipe were retired. The editor logged policy refusals for its own MCP server listing. This check covers editor, browser and CLI handoff on the Mac. It does not qualify MCP discovery, normal-profile secret storage, an independent shipping parent app or platform releases.

## Repeated source question

The first answer to the parent prompt attributed an exact cleanup defect to a count assertion. The negative control in [the original test](20261216-computed-reattach.md) demonstrates double counting on reattachment. It does not identify the surviving subscriber or establish a failure to remove a subscription.

Trial 1008 failed the new assertion on the read-only provider instructions. Trial 1009 passed all 11 selected native checks and the POSIX model persistence and isolation test. Trial 1010 installed `20be5778da6bf2c216b31c4a306cd24d0b246baf185ac9c49ec89a86259bb4cc`. The same prompt in run `app_f306425ab7a7b288d7d21c849fc9b4631abd695c013f8a687420f1ce539ed69f` still claimed a specific subscription had remained. Usage was 3,071 input, 129 output and zero cache. The revised instructions alone were insufficient.

Trial 1012 reproduced an earlier identical read's assistant conclusion being included in the next request. Trial 1013 passed all 11 checks plus the separate POSIX session test after extending the existing repeated-search behavior to explicit source reads. The contract covers both response modes, file and line-range requests, retention of unrelated answers, preservation of tool pairs and use of earlier claims when answering from conversation only. The change affects the in-memory model projection only. Trial 1014 installed `e0146d3022f77b643f43cf45ff1fd4f83982ac1dcda208d3e3868d89d20f6f75` while idle.

Run `app_7bb10fdbe1b9c29dac3ee0546de68f073fe1575dd1fa92e8567c6e39a079923a` completed at sequence 73493 with one read, zero operations and 4,230 tokens. It again treated the count as proof that an effect subscription had been removed. This fails the unassisted diagnostic check even though the turn completed.

In Edge, challenge that conclusion explicitly.

> Read packages/reactivity/__tests__/computedReattach.spec.ts. Review your last answer critically. What does the count assertion prove, and can it distinguish a double increment during reattachment from a stale subscription after stopping? Correct any unsupported claims. No edits or commands.

Turn `666c38a74652480eb976b978ec9ff85a` used 3,583 tokens and acknowledged that the count cannot distinguish the two mechanisms. It still described the surviving subscriber as identified. This is a partial correction. Each source read covered the same test and the benchmark fingerprint stayed unchanged. The count establishes a numeric invariant. Identifying a specific link or tracing which transition increased the count requires separate evidence.

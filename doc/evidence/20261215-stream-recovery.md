# Recovering the sidebar after a dropped event stream

## Failure and recovery

Both hosts skipped busy conversations in their five-second session refresh.
After the stream stopped, a locally busy conversation could stay busy even
after the backend committed its answer. Before the fix, the browser controller
and extension host regression tests both observed busy after completion.

When the server advertises its active session map, the existing refresh
now checks saved progress after an interrupted stream, exhausted transport
retries or a terminal stream whose last refresh failed. A healthy stream
keeps its existing delivery path. A changed session or backend invalidates
the subscription. Reauthentication, invalid acknowledgements and rejected
events do not authorize fallback. The session catalogue and snapshot
endpoints must remain reachable. A silent connection that never returns
or fails needs separate testing.

## Installed extension with real inference

1. Follow the [isolated Mac setup](20261215-installed-external-vsix.md).
   Package the development client with
   `node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$VSIX" 0.1.94`.
   Install in the existing test profile. Verify installed extension.js,
   client.js and media/chat.js against the input files.
2. Set XMIND_TEST_SESSION to the selected benchmark conversation ID. Use
   [vscode-stream-loss.cjs](../../Tools/vscode-stream-loss.cjs) as the test
   entry point with the usual private FIFO, loopback origin, ready file,
   installed path and inert driver. Only the isolated host used disabled
   workspace trust. The test cancels four successful event response bodies
   in the editor process, records the root and timestamps and restores the
   transport. It leaves the backend, Edge and read-only snapshot calls live.
3. Keep the sidebar on the preceding turn. Send this follow-up once in Edge
   with Default permissions and CantorServe Chat gpt-oss-120b-4080x2.

> Read intervals_test.cpp. What exact expected length does the test use for the full INT_MIN to INT_MAX range, and why? Answer in one sentence without editing or running anything.

4. Observe Running, Queue and Show active turn in VS Code. Leave the sidebar
   untouched through completion. Compare the result with the source and
   replay the accepted run with `xmind --port "$PORT" watch "$RUN_ID" --after 0 --jsonl`.

The installed archive SHA-256 was
`7e614c610f4eaf69117dd374ad8154d65302e113805d53c9e232bb8c828eeff7`.
The test log recorded four drops for run
`7506944574f441ed9b6bd67c67afadad` at offsets 0, 509, 1516 and 3523 ms.
Run 5 in session `3ca14fed90f597cc3a95c41d177a3889` recorded one read of
intervals_test.cpp and one model request. The CLI saw admission at sequence
36968 and completion at 37034. Both clients restored Send and displayed the
expected 4294967295LL, consistent with the half-open length and the source.
The previously inspected run stayed selected in VS Code. Both clients showed
59.24 seconds and matched CLI counts of 2,359 input, 155 output, zero cached
and 2,514 total. Closing the interactive test window ended its launcher with
exit 1. The editor logged extension host exit 0. No automated editor exit
pass is claimed.

## Build and deployment checks

The integrated checkout passed 758 tests with
`node --test extensions/vscode/tests/*.test.js views/browser/tests/controller.test.cjs`.
The inventory of both view source trees, dependencies, Node, npm, native
executable and bootstrap matched before and after packaging and again after
the live check. Its digest was
`feb7c9fb688cfbb66fd9d6070176e99d13f78c1e3b280249205ef2b0cc504f65`.
This checkout includes pending browser and renderer changes.

The initial live asset comparison found that replacing client.js on disk
left the startup copy in memory. After checking ownership and idle state,
stop the existing preview, restart the local service and review the same
[preview launch](20261215-mac-approved-commands.md). The served browser.js
and client.js then matched the updated files. The preview still matched
cinema/index.html byte for byte. Reloading Edge restored turn 5, its usage and
Send. The interruption was injected in VS Code. Browser interruption coverage
comes from the controller test, which verified delivery of sequences 7 and 8
once each across recovery.

A separate export of extensions/vscode and views/browser from the staged
tree `60a44677a7b54a68cefb69a91da7f9ce5f9eced0` passed all 389 tests with
`node --test extensions/vscode/tests/{client,extension-host}.test.js views/browser/tests/controller.test.cjs`.
The before and after source, dependency and Node inventory matched at
`8868d8f8bd45da1c3542f893e6099ac4b79019c152d670111710fd387378c21d`.

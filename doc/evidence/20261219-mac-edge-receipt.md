# Lost Send and Queue replies on macOS

External Edge used the Mac launchd runtime PID 55431, the existing Vue
benchmark, Default permissions and CantorServe gpt-oss-120b-4080x2.
The normal UI stayed on port 56384. A temporary loopback proxy on
56386 used a separate view cookie. Only the test tab lost replies.

## Reproduction

1. With the Linux test guest stopped, run
   `node --test Tools/check-receipt-fault.test.mjs` and then
   `node Tools/check-mac-receipt.mjs`. Keep the proxy supervised.
   It expires in 15 minutes. Use a separate Edge tab at
   http://127.0.0.1:56386/ui/ and create a new Vue benchmark session.
2. Follow the [two Linux prompts and reload sequence](20261219-linux-edge-receipt.md).
   Review the resolved Homebrew Node path and the Mac Vue directory.
   Close only the test tab and interrupt the proxy with Ctrl-C.
   Require MAC RECEIPT PASS.
3. Use the SQLite file open in the live backend for this workspace.
   My initial lookup against an older Vue database returned no run.
   The active file was multi378.sqlite. Run the following with the
   session corresponding to the recovered run and the same Node version.

```sh
node Tools/check-vue-receipt.mjs "$db" "$session" "$workspace"
node --check "$workspace/scripts/build.js"
```

## Results

The proxy truncated HTTP 202 and the next successful lookup (HTTP 200)
for each submission. Both drafts stayed visible until Check run and
Check queue recovered them. Exactly one POST was attempted and accepted
for each, with 53 run and 41 inbox lookups including polling.
One queued question survived a refresh before approval. Both answers
and usage survived the final refresh. The normal UI still returned 200.

The read-only journal audit of session `9650107e4bab8ebbdbd071b011ffb03e`
verified two user messages, two completed runs, one claimed inbox item
`inbox_3877f13f4f3e4278bad98333216e5750` and a single approved operation
`64b8fc84775e36f9245398d441ea5078`. Node 26.12.0 ran once in the first
turn, exited 0 in 110 ms and retired its process tree. The follow-up
reported exit 0 without calling a tool. Independent syntax verification
also exited 0. The build script SHA-256 before and after was
`ed2d1f50b6f8daeda0aa48ca9c9bcfeb3ea04386f101baa76620e03783068490`.

| Run | Input by request | Output by request | Cache | Edge total | Journal elapsed | Edge time |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 41145b5de99f46898668c41031472ab6 | 1135 + 1335 | 35 + 25 | 0 + 0 | 2530 | 54487 ms | 54.49 s |
| 61cb0f6a8e22eb3a0edd10cd330189bd | 1785 | 65 | 0 | 1850 | 34953 ms | 34.95 s |

The journal ledger in Tools/check-edge-usage.mjs confirmed both totals
and zero retries. The three proxy tests passed after extracting the Mac
header mapping into a helper. This exercise covers response loss after
acceptance. It does not establish recovery after a process crash or
a connection failure before the request reaches the server.

## Reload after clearing an unconfirmed Send or Queue

With the updated browser assets, rerun the proxy above. Use a fresh Vue
session in Edge. Send the following on one line.

```text
/server start 5179 /package.json node node_modules/serve/build/main.js --no-clipboard --no-port-switching -l tcp://127.0.0.1:5179 packages/shared
```

After Check run appears, clear the composer and reload within 60 seconds.
Require an empty composer and click Check previous run. While approval
is pending, queue “Check only the root tsconfig.json. What is the
TypeScript target? No edits or commands.” After Check queue appears,
clear the composer and reload again. Require an empty composer, click
Check previous queue entry and verify exactly one queued prompt. Review
the Vue working directory and all Node arguments before allowing once.
Close the proxy tab after handoff. In the same session on the regular
connection, wait for the queued turn to settle and use `/server stop 5179`.
Stop the supervised proxy and check its receipts.

On macOS session 7955e4cd the proxy dropped HTTP 202 and the first
successful HTTP 200 lookup for each action. Each had one attempt and
one accepted POST. The proxy passed. The journal showed one successful
run_process operation, one claimed inbox entry, completed start e6a7eea2,
failed follow-up f69f0a42 and completed stop 500a31f3. The follow-up read
tsconfig.json and made one model request. CantorServe returned HTTP 503.
No listener remained on port 5179. This verifies admission and recovery
only. A preliminary run omitted launch arguments and failed before Queue,
so it does not count as a pass.

The eight new cases in views/browser/tests/connection.test.cjs failed on
the old assets after correcting the fixture path. They passed with the fix.
The full browser and editor suite passed 1,221 tests with no skips.
Run with XMIND_BROWSER_TEST_ASSETS pointing to the staged UI and filter
the Node test runner by “cleared draft reload during” for the focused set.
The Linux ARM64 guest passed web_ui startup in Edge. This Linux check did
not inject a lost acknowledgement.

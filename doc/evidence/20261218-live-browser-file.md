# Live results during model follow-up

On macOS the shared chat renderer previously displayed only process outcomes while awaiting the next model response. The command and edit fixture showed only “Command · exit 7”. The successful MCP dispatch fixture with a failed check had no live result. Both delivery orders of the first fixture and the browser fixture failed before the change.

The renderer now uses recorded operations scoped to the selected active run. It shows a verified file action, a count for multiple changes and the assertion outcome for the isolated browser peer. Unknown, failed and passed checks remain distinct. A browser response containing both a success flag and an error cannot establish a pass.

From the repository root, run

```sh
node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
```

331 tests passed. The first full run had one fixture failure because the terminal run list had not been sent. The test now sends the failed run snapshot after the event, then checks the live result is hidden. These are renderer tests, not an installed VS Code session.

## Edge replay

Local binary SHA-256 `3ee63cac0b11a40f419512d090f925e7d81389668d8ee5a961f69b7bd5463482`. New chat.js SHA-256 `64b4407fc2eecde60da77ee1051c711bfd79b60521d23385b5cb1ac58c2eb284`. Replacing the asset on disk left the old script in memory. With no work pending, stop the managed preview, restart the backend and compare the served script against extensions/vscode/media/chat.js. Counts before and after restart matched at 2,010 runs, 8,566 messages, 118,921 events and 1,172 operations. Restore the [same preview](20261218-cinema-reset.md) and reload Edge. The page showed 1,593 links.

Run `efcede877c20430b8537690ffc531b0c` in the preview owner session used CantorServe under Default access.

> Use browser_check on port 5173. Type ZzzNonexistent into the field with placeholder "Search name..." and verify the exact visible text "No matching actors". Report the result.

The reviewer allowed operation `c5bddd69cd4b324ed43d3bc5632d2c30` after checking the local URL and arguments. The receipt confirmed typing and matching, no click, status 200 and zero page errors. At 102 seconds, Edge showed “Browser check · passed” under “Waiting for first token…” on request 2. Switching to the concurrent edit session removed the browser result.

Run `e0961639443d476cb454966b9d91d75e` in the existing cinema feature session received this follow-up.

> Edit cinema/index.html to make the existing actor count a polite live status for screen readers. Keep its text and appearance unchanged. Only edit this file.

Operation `19eefdf073dc2d485f41fe22f230f1fe` added only aria-live="polite" to the count span. At 151 seconds Edge showed “Edited cinema/index.html” while request 2 was waiting. Switching away and back restored the same filename at 158 seconds. The visible count in Edge had the polite attribute. Chan produced 70 links and Escape restored 1,593. No screen reader audio was tested.

Removing only the new attribute in a read-only pipeline reproduced the previous HTML hash. Using the reviewed benchmark path as w, all six cases, repeated reset, source links and focus passed. All 14 filter tests passed.

```sh
node --experimental-vm-modules Tools/check-cinema-page.mjs "$w" "$w/node_modules/jsdom" 094cc87e9ef54e8c0292a75ff80de40820e1500246b6bf79ddc34d27a25286f6 971f4c582ee010fbcccf6ab17c8d58d1eea03ee15b2f1bdca6f311b5ee72d565 --reset
node --test "$w"/cinema/filter*.test.mjs
```

Both calls finished as completed turns. Edge showed 4m 9.6s for the browser turn and 5m 4.0s for the edit. The live results were visible about 148 and 153 seconds before the respective final replies. Both sessions restored Send and cleared the live status. These are observations from two turns, not latency guarantees.

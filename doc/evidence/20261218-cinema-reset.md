# Cinema empty state and browser checks on macOS

This is partial evidence for the coding and browser workflows. It uses the existing vue-benchmark workspace, external Edge, Default permissions and CantorServe gpt-oss-120b-4080x2. The cinema files are local benchmark artifacts. A clean checkout alone cannot reproduce the dataset.

## Baseline

The checkout was at `50aaa3c75d4caed0a73b85e870ed907a76f9ec44`. The original HTML SHA-256 was `370e8e545b83bd409bc9d3a3bab05e7c49135fca7885f7b7b9fac4dc8a7bc32c`. Selecting Female and typing ZzzNonexistent in Edge produced zero links and no reset control. The independent page check with --reset failed on message visibility.

## Edit history

Edge session `d7d24359a64e68d35ff958c4d6125963` on runtime SHA-256 `741f2fc71f9c5040cb51115c5b85d778b9f2f553403c621749ef513406e82e1e` started with this request.

> In cinema/index.html, when no actors match, show a “No matching actors” message and a Reset filters button below the filters. Clicking it should clear the search, select All, restore every actor and focus the search box. Hide both when matches return. Preserve the counts, links and Escape behavior. Only edit this file.

* `bf64fe7f885a498392b93f8454bf1d32` recovered from an invalid edit and saved the hidden markup after approval. An empty reply and malformed retry ended the turn with provider_incomplete_action. The saved markup remained.
* `a41f2fdf16da4377a81d8df5214a5d14` asked for a path already named in “Finish the JavaScript in cinema/index.html.” No model request ran. The exact prompt failed the native source contract before beec8ea4 and passed after the change.
* `634bbc2f61104f6ca25f0b50c414f22e` proposed a duplicate render function outside init. The reviewer denied the edit in Edge. HTML SHA-256 remained `baf9b673eb43cb782b45806e03cc878606957408e9f6d87708c8a7a95dade7b3`.
* `2dc84337c14547938d2d724e54147c1b` asked for visibility alone. Both proposals failed edit_anchors. The retry took 130,458 ms to first token. The independent check still failed on empty-state visibility.

## Runtime restart and recovery

The preview owner stopped port 5173 via /server stop. With the runtime idle, an embedded xlang3 SQLite snapshot passed quick_check. Before and after restart there were 2,004 runs, 8,547 messages, 118,553 events and 1,166 operations. Served chat.js and layout.js matched the checkout. The new local runtime SHA-256 was `3ee63cac0b11a40f419512d090f925e7d81389668d8ee5a961f69b7bd5463482` with beec8ea4 and 0f4d99a8. The preview owner `4359707cf1123cf6be73a58f3239e8af` started the same page again through Edge with the following command.

```text
/server start 5173 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5173
```

Edge reported HTTP 200 and displayed 1,593 people (774 male and 819 female). In the feature session, replaying the same request as a41f2fdf in `291c4778f33b4d1a9fce2542dc498c9c` now started read_file on cinema/index.html and a model call. The preview session retained its separate browser request.

The stale-pass native regression failed before the fix. Rebuilding and running the requested_source, posix_mcp_dispatch, posix_commands and chat_provider contracts passed all four. The CLI presentation fixture requires xmind_cli. Invoking the unified xmind binary directly failed its setup. The fixture passed with the rebuilt xmind_cli, including redaction and nonzero exits for missing and failed browser checks.

## Negative control

In the preview owner session, request `a76ff1a83edc4adfaeac63bcbac0d814` was “Use browser_check on port 5173 with expect set to "Export CSV". Report whether this exact text is visible.” The reviewer allowed only the isolated Edge check against the loopback page. The MCP operation `18cb6e761350025467a0823e42ae1c57` succeeded as a transport operation and returned `{"passed":false,"reason":"expect"}`. The tool.failed event and Activity heading “Browser check · failed · expected text not visible” agreed.

The final event was run.failed with browser_check_failed. Edge showed a failed turn and a link to review the failed action. It showed 2 requests, 11,844 input, 82 output, 0 cached, 11,926 total, 3m 58.3s.

## Positive control

In the same preview session, `ab193d49bda04ac3acf502ceb1122c10` ran the following command in the composer.

```text
/server input 5173 "Search name..." "Chan" "Total: 70, Male: 37, Female: 33"
```

The approved MCP action `76fe9696154823c394641e55fafa14ee` reported status 200, zero errors, typed and matched true, clicked false. The UI showed Edge check passed, 0 model calls and 8.00s. Independently, in the external Edge tab, entering Chan showed the same counts and exactly 70 links. Escape restored 1,593 links. This covers the isolated browser peer, not the full native attached-tab workflow.

## Recovered edits and independent tests

Run 291c4778 received an empty stream and switched to a document reply. Operation `b38794e2c50e72bffd5118861ecc4379` inserted two visibility lines in render. The page now showed the message and button. Clicking still left the search unchanged in Edge and in the independent test on HTML `ba4765bb4964eb4829efed7d40ee8704d1e07ac91a09fb8ec8211f791c5b1014`. A second empty response triggered a streaming retry. Operation `957038d99d0add4ac1cd3678a244e49c` added the six-line click listener. Both changes were reviewed and allowed in Edge. The reviewer made no benchmark edits.

Set w to the absolute path of the reviewed vue-benchmark workspace. From the xMind checkout with Node v26.12.0 run

```sh
node --experimental-vm-modules Tools/check-cinema-page.mjs "$w" "$w/node_modules/jsdom" b5f5a09ebcd60215e9b29c5f4e69ad2303d525179c6f356de8a39e9c0a761604 971f4c582ee010fbcccf6ab17c8d58d1eea03ee15b2f1bdca6f311b5ee72d565 --reset
node --test "$w"/cinema/filter*.test.mjs
```

The six cases returned 70, 33, 37, 0, 819 and 1,593 links. All rendered names and hrefs matched the filtered data. Escape, two reset cycles, focus and the single data fetch passed. All 14 Node tests passed. The dataset SHA-256 stayed `f3b54da5219579c35da4c85e6ba795e158c4692dc649177ad852a643d6b17639`. The tracked diff hash stayed `2aa10aa17dbee44e9cbce28c41bb533dcaa34912d0abb235b22cc83a4cf582a0`. Matching source IDs and links does not establish the biographical accuracy of the dataset.

On the external Edge page, selecting Female and searching ZzzNonexistent produced 0 links. Clicking Reset filters restored 1,593 links, selected All, cleared and focused search and hid the button. Female plus Chan yielded 33. Escape preserved Female and restored 819. With no matches again, Tab from Gender focused Reset filters. Enter restored the full list and returned focus to search.

Run 291c4778 finished completed after 9m 54.1s. The expanded Edge table showed five requests. The pairs of input and output token counts from model.usage were (3035,128), (2869,815), (3533,202), (3431,213) and (3761,131). Edge displayed 16,629 input, 1,489 output, 0 cached and 18,118 total. The Metrics tab showed five turns, two failed, one cancelled, 12 requests, five retries and three empty replies. Across all 12 model.usage events, all reported cache counts explicitly and their sum was zero. Input 35,785 plus output 6,052 matched the UI total of 41,837. The session took 23m 41.1s. This recovery needed reviewer intervention and does not demonstrate reliable first-pass generation.

## Natural-language interactive check

In the preview owner session, run `8c081d3f5201472b88594690009e32f5` received the following prompt through Edge.

> Use browser_check on port 5173. Type ZzzNonexistent into the field with placeholder "Search name...", click "Reset filters", and verify the exact text "Total: 1593, Male: 774, Female: 819". Report what happened.

The reviewer checked all five arguments including the loopback URL and allowed operation `96d6400f440697bd9da4cd73ba372a2c`. The MCP result had passed, typed, clicked and matched all true, zero errors and status 200. The runtime recorded tool.completed and Edge Activity showed Browser check · passed.

The run completed. Its final Edge answer described the search and click and quoted the exact restored counts. Two requests consumed 11,844 input and 154 output tokens, 0 cached, over 4m 8.9s.

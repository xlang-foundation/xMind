# Observing unnamed controls through xMind in Edge

## Reproduction on macOS

In the existing vue-benchmark cinema app, open the homepage in external
Edge. The accessibility tree exposed a textbox named “Show: All” and an
unnamed combobox above 1,593 entries. The search field was inserted inside
the select's label. Before editing, cinema/index.html had SHA-256
`f15dcc2c35e1e8a7488243bfbe57f59d3bfe86252817eaf5a2856226d800ff3d`.

The original xMind accessibility action filtered out empty names. The
ordinary snapshot uses action hints, including placeholders and IDs, which
are insufficient for this diagnosis. The first native fixture run failed
on the missing dropdown. After allowing unnamed controls the fixture
exposed typed content in a descendant text node. Skipping field descendants
passed the short fixture. Adding 105 buttons then crowded the nested
dropdown out of the first 100 observations. Walking the accessibility
tree in child order kept the form and marked the partial report.

## Verification

Build the following targets in the existing configured native build on a
Mac with Edge. Run them serially.

```sh
cmake --build "$build" --target xmind xmind_browser_edge_contract xmind_requested_source_contract xmind_browser_session_contract xmind_posix_mcp_contract xmind_posix_commands_contract
"$build/Native/xmind_browser_edge_contract"
ctest --test-dir "$build" -j1 -R '^native_(requested_source|browser_session|posix_mcp|posix_commands)_contract$' --output-on-failure
```

Trial ax36order passed the native Edge exercise and all four CTest cases.
The six edited native files matched the incremental source mirror before
and after testing. Existing unrelated Windows edits stayed outside this
Mac build. Installed binary SHA-256
`b6b083b2dd2f6a705e22d7fc3a163b01c536f114832e0ba76d5907eca4b62c55`.
No pre-restart run, operation, event or inbox row differed from the backup.

## Live WebUI attempts

Use a new conversation in vue-benchmark, Default permissions, CantorServe
and managed Microsoft Edge with login retention off.

1. “Using the attached browser, open http://127.0.0.1:5173/ and check what
   a screen reader calls the search box and the gender dropdown. Is anything
   wrong with the labels?” Run `e779605d2ad141c2ad6690265417dad2` on the prior
   build navigated but returned an empty final reply after retrying.
   Three model requests recorded 6,547 input and 232 output tokens. Preserve
   that failure. A separate server status request in the wrong conversation
   also failed. Restart the preview through its owner.
2. After installation, connect a fresh managed browser in the same session.
   “Using only the attached browser tab, open http://127.0.0.1:5173/ and report
   the accessible names of the textbox and gender dropdown and explain any
   labeling problems.” This more explicit request exercises direct observation.
   Run `82fcebb491cd4619ae4f8fc311124df8` requested separate navigation and
   accessibility approvals. The latter operation
   `49902cb7ecd3d5e413b61efdbc9c2b53` recorded 100 nodes, marked truncated.
   The textbox and combobox names matched the independent Edge observation.
   The answer correctly identified “Show: All” and the unnamed combobox,
   although it characterized the misleading search name as a minor problem.
   The WebUI showed one CantorServe request, 1,458 input, 430 output,
   zero cached, 1,888 total, and 1m 59.8s.
3. “Fix both labeling problems in cinema/index.html. Give the search field
   its own visible label ‘Search name’ and the dropdown its own visible
   label ‘Gender’. Keep the existing search, filtering and count behavior.
   Only change that file.” The reference dataset has 774 male and 819 female
   entries. Direct case-insensitive substring comparison on the data gives
   13 matches for “bai”, five male and eight female. All 14 filter tests
   passed before the edit.

## Partial edits and recovery

Run `c42ff53e0c5246948c045db11ccb1213` read the file. After a malformed
edit, its corrected proposal changed Show to Gender. Approving it produced
“Gender: All” on the textbox and left the dropdown unnamed. The next
proposal removed dynamic input creation while referencing a nonexistent
element. Deny that change. The page continued to work. Follow-up
`8d34a54f29934516a1ec3249e05e59bf` failed twice on malformed edits.
The exact rejected syntax cannot be recovered from those older records.

With the updated renderer select the cancelled run in Activity. The denial
now shows both “Edited cinema/index.html” and “File change · denied”.
The Review buttons focused operations `dea108c41f74bac50d9aa4287f423471`
and `6c2a187cc24b1ddf411c85d700fe720a` respectively in Edge. Neither
operation was repeated. CLI usage and watch replay agreed on five turns,
ten requests, three retries, 28,816 input, 3,952 output and zero cached
tokens. Three failed turns and the cancelled turn remained visible.

The native provider now emits fixed diagnostic categories for invalid
literal edit blocks and gives the single allowed repair a matching hint.
The grammar still rejects combined edits, extra actions, missing delimiters
and unchanged replacements. The provider contract checks exact diagnostic
JSON without draft content. The transcript and Activity use fixed text
for known shapes. Unknown values cannot supply display text.

Trial ax37repair passed the native Edge exercise and five CTest cases
including native_chat_provider_contract. The shared renderer and browser
controller, layout, connection and classic-script suites passed 506 tests.

## Explicit file scope

In a new conversation in the same workspace, send “In cinema/index.html
the search input is inside the Gender label. Give the search input its
own visible ‘Search name’ label outside the Gender label. Keep both filters
working. Only edit this file.” Run `13a624de599942cea79be11929cb597f`
asked which path to edit without making a model call. The clarification
starting “Please edit only cinema/index.html” failed with empty content
after two model requests in `69b15b5f965f49d4b63d85d53185fb43`.

Trial ax38scope passed the same native Edge exercise and five CTest cases.
The scope tests check the read target and reject a different edit path,
multiple files, traversal, URLs and prohibited reads. Install SHA-256
`860d75d7300af5bf2d4c161a8a3c303c3938f4c3d8f232dbf18e5b6da30a695f`
preserved all compared runtime rows. Repeating the original request in
the same Edge conversation started run `77b609f910884ee0bffd8e47b083071d`.
Its first tool read cinema/index.html before the first model call.
The first streamed reply produced `agent.invalid_proposal` with just
`shape=edit_multiple` and `transport=stream`. Edge displayed the repeated
marker or additional action warning through the automatic retry. No
operation was proposed by the rejected attempt.

## Completing the change after timeout

The next edit could not match its source. A later proposal added the
labeled static input. After approval, the old JavaScript still created
a second input. A second mismatch and a provider deadline ended the
turn at ten minutes. The failure card linked the one applied edit. The
last request only had 9,267 ms left. The UI reported partial totals.

Continue in the same session `b8f9786bc1dca2fc52c44f61d0244848`.
Send “Edit cinema/index.html to fix the duplicate search box. Keep the
visible Search name field already in the HTML and make it drive the
filter. Remove the extra search box inside Gender. Make only this one
change.” Run `56665de3affa48e8b3b15b09f02c4bc1` replaced six lines with
the lookup of the existing element. It recovered from an empty response
and completed in 5m 9.2s. The UI reported three requests, 9,763 input,
618 output and zero cached tokens. Only one file operation succeeded.

Verify the three approved edits in order using the before and after
SHA-256 values in the local operation receipts. The rejected operation
is excluded. The after-content hashes matched each next before-hash,
from the original page to the final file on disk.

| Operation | Outcome |
| --- | --- |
| `dea108c41f74bac50d9aa4287f423471` | Changed Show to Gender |
| `9552c7c4f69849a5bb1c3dd425cd0915` | Added the static search control |
| `44093a9869620481e325b938c0589b2e` | Removed the duplicate and bound the filter |

Final cinema/index.html SHA-256 was
`d26ad7b40bb94e03f36917949be4885d4da97cbbcdf8291b24786f260932ee79`.
The benchmark lives outside the tracked xMind source files. No manual
benchmark edits were used.

In independent Edge, reload the site. There is exactly one textbox
“Search name:” and one combobox “Gender:”. Before and after, the displayed
count and actual number of actor links matched at each step.

| Step | Expected and observed |
| --- | ---: |
| Initial | 1593 |
| Enter bai | 13 |
| Choose Male | 5 |
| Choose Female | 8 |
| Choose All | 13 |
| Clear the textbox | 1593 |

From the benchmark root, `node --test cinema/filter*.test.mjs` passed
14 of 14 again. These unit tests cover name matching. Edge separately
verified the labels and live filtering.

For xMind's own check connect a fresh managed Edge and send “Using only
the attached browser tab, open http://127.0.0.1:5173/ and report the
number and accessible names of the textboxes and dropdowns at the top
of the page.” Run `cbf57023cbbd466282033c633f4e6963` used separate
approvals for navigation and accessibility. Operation
`d344b0827a5c51569a632bf9f44039a2` returned the correct names in the
first 100 nodes, with truncation marked. This observation covers the
form at the top of the page.

The answer reported one textbox “Search name:” and one dropdown
“Gender:”. The UI showed one CantorServe request, 1,626 input, 119 output,
0 cached and 1,745 total in 1m 2.4s. Settings confirmed Disconnected after
closing the managed browser. The ordinary Edge tabs remained open.

This is a recovered multi-turn Mac result. It does not prove single-turn
reliability, a user-supplied existing-tab workflow, unexpected redirect
handling, or Linux and Windows qualification.

## Replaying a timeout limited by the turn budget

In external Edge select failed run `77b609f910884ee0bffd8e47b083071d`
in Activity → Run details. Before the renderer change, the alert described
a 10s model time limit and one saved file change. The final attempt
`a35fed487c678731515fc2d4eb0acf8e` had 9,267 ms remaining from a
600,000 ms turn. The journal recorded the same 9,267 ms call deadline,
60,000 ms idle limit and 9,314 ms elapsed when the request failed while
reading the response. No model output arrived.

The POSIX agent caps each request at the remaining turn time. The UI
now identifies that cap on the live clock. On replay the failure card and
expanded turn show the explanation only for a failed final model request
whose recorded deadline matches the remaining turn time. Ordinary idle
timeouts, mismatched attempts and missing evidence keep the generic
diagnosis. Dispatch, retry and approval behavior are unchanged.

With the updated assets on this Mac, the selected run showed the ten-minute
limit, 9.267 seconds remaining and a link to the edit of cinema/index.html.
Open Metrics → Turn 3. The fifth row showed 9.27s for both the call limit
and remaining time at the displayed precision. Switching back to the
successful verification run cleared the warning. The preview still showed
1,593 entries and the correct control names.

CLI session usage and watch replay agreed on five turns, eleven model
requests, three retries and ten usage receipts. The WebUI showed at least
28,409 tokens, matching the CLI's 25,554 reported input and 2,855 output
tokens. Direct watch replay of the timeout returned exit 1 and
`provider_timeout`. The installation retained every compared pre-restart
run, operation, event and inbox row. No model requests were replayed.

Run from the repository root with browser assets available. The four WebUI
suites and shared renderer passed 509 tests. This includes both arrival
orders for history and failure events and a simulated live clock. The
live Edge check used saved events, without deliberately inducing a new
timeout. The installed VS Code extension was not updated in this exercise.

```sh
node --test extensions/vscode/tests/renderer.test.js views/browser/tests/{controller,connection,layout,classic-script}.test.cjs
```

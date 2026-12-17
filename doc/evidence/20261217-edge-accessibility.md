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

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

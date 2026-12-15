# Literal workspace search in the Mac coding agent

The direct agent previously offered list_files and read_file with no native search. [Tool scope and limits](../native-workspace-tools.md#source-search-in-the-macos-and-linux-direct-agent) describe the new read-only path.

## Automated checks

Run from xMind on the Mac with the existing build and installed dependencies. Execute the native and UI checks separately.

```sh
d=.agentflow/macos-web-capability
cmake --build "$d" --target xmind xmind_posix_commands_contract xmind_requested_source_contract -j 5
ctest --test-dir "$d" --output-on-failure --repeat until-fail:3 -R '^(native_requested_source_contract|native_posix_commands_contract)$'
XMIND_BROWSER_TEST_ASSETS="$PWD/$d/ui" node --test views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js views/browser/tests/classic-script.test.cjs views/browser/tests/connection.test.cjs
```

Each native contract passed three times. The command contract used an isolated transient fixture to exercise literal matching, duplicate occurrences on one line, Unicode, directory scope, ignore rules and negation, hidden files, symlink and hard link exclusion, symlinked ignore metadata, binary and oversized files, limits, invalid input, cancellation and traversal denial. The 255 UI tests passed with no skips, including bounded search summaries without query or excerpt text. Compiler and duplicate library warnings remained. The build used existing local changes. The staged direct agent passed a separate Clang syntax check against local headers.

| Input or binary | SHA-256 |
| --- | --- |
| source-search-build3 inputs | 31adb98db367f48f14404107b66f3129a7cdb25d663a46cf4727ee897ff8fdb3 |
| source-search-test3 inputs and binaries | df7b4b89f803ad59a5455e6bd69a4158338b2987b83a15ce7b512abc68e6ff91 |
| source-search-ui1 client inputs, dependencies and assets before deployment | 89400a77755f6fcbc1f9b2235d055d86634a853bb5a68c0e7e0785e8735d2ccb |
| xmind | c39c4e6f040c06ab5c95ed3c3f48b2f53c5f673d90ee8c75bc9e26c7c84ebe34 |
| xmind_posix_commands_contract | d7ad9e99916f75132a2d02759509b1e0ba34567b7e3afd7f19618c42c52a2c64 |

Before and after inventories matched. The Mac release package and Linux were not tested.

## Live Edge check

Use the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44, preserving the modified ref.ts and untracked projects. In Edge session 4359707cf1123cf6be73a58f3239e8af, run be28ba7e55d446b2a4366ae5ff8274eb stopped the owned site. After the idle runtime update, bb17060e7d594841a40a0035ac1b1b9b started it again with explicit approval. Edge displayed 1,593 records.

With Default access and CantorServe gpt-oss-120b-4080x2, send the following request.

> Search packages/reactivity/src for the literal text `toReactive(`. Which files contain it? Give every matching line number grouped by filename, and the total count. Do not edit files or run shell commands.

The earlier build had xmind SHA-256 `2d68e79fa6addb286024c7869c0034521cece83be9cff71550ae215dbf4b604f`. Run d94b75f091374bdda2b3214d6c139603 recorded an empty response at 29538, skipped execution and retried. The run budget was 600 seconds and 16 model calls, with a 300-second request deadline capped by remaining time.

The retry also returned empty. The run failed at 29545 without a single tool execution. Totals were 10,387 input, 96 output and 0 cached in 164.2 seconds. This failure is preserved.

The updated direct agent first recognizes an explicit search instruction and obtains the bounded observation through the actual search tool. It supplies the observation separately from user text before inference, including during recovery. Other searches can be selected by the model. The source contract now covers both explicit search parsing and tool-result projection.

After stop 9fa6c7a284f74aa3b2411719003fc5ff and approved restart 1e596bf262954a5a8dc2605449a4140a, resend exactly the same request in Edge. Run a49ce1ad4f1e46b7854127c57542c641 recorded search_files at 29564–29565 before the model call. Opening Finished in Activity showed packages/reactivity/src, six matches, 13 files and 7 ms. The receipt reported no truncation. An independent `rg -nF 'toReactive(' packages/reactivity/src` located lines 32, 47, 49 and 329 in arrayInstrumentations.ts and lines 125 and 151 in ref.ts.


The reply matched all six line numbers and both paths. Usage at 29615 and completion at 29620 agreed with Edge. One request took 79.2 seconds with 5,110 input, 49 output and 0 cached tokens. The CLI activity showed scope and counts without the query or excerpts.

## Follow-up in the same session

> Now use workspace search in that same directory to find the definition of toReactive. Quote its declaration and explain what happens for a primitive value. Include the filename and line number. No edits or shell commands.

The independent check `rg -n -A2 'export const toReactive' packages/reactivity/src` shows the declaration in reactive.ts at 434 and the conditional at 435. The primitive branch returns the original value.

Run 59c48c8fe69f48d6bd769b3259f477cb failed. The first empty reply triggered a retry at 29629. The second empty reply ended the turn at 29636 with provider_incomplete_action, and CLI watch exited 1. The two requests used 10,273 input, 97 output and 0 cached tokens. No tool ran. This build does not pass the follow-up.

The Vue fingerprint was `e9eec70172f286b83c2604a04818bd0f26138dd74bcb59193c3ab9a6f7551f9b` before and after. Reproduce from the benchmark root with the same starting changes.

```sh
(find packages/reactivity/src -type f | LC_ALL=C sort | xargs shasum -a 256
 git status --short
 git diff
 shasum -a 256 .gitignore) | shasum -a 256
```

## Repeating both turns after adding scoped definition lookup

Repeat the same native build and CTest commands. Both tests passed three times on the ARM64 Mac, including negative checks for unrelated messages, path syntax and identifier prefixes. Clang also accepted the staged agent in syntax-only mode with the local headers. The runtime still included existing working tree changes.

| Input or binary | SHA-256 |
| --- | --- |
| source-search-build4 inputs | 3182428550b46a486e254736692b8fbb5cbe111db19a45eeba5f5a8615b84e5e |
| source-search-test4 inputs and binaries | 09597cc2e6fe1be53276191d80f5643508a9b44c6dcbee276fa8908ed1481412 |
| xmind | a44f5b44b9396a0dcfead47fa80c48b1cea13dff751623786b4996c37bd6e109 |

Edge stopped the local site in 240684122bef49cd9d2f82f67cedffae. All 18 sessions were idle during the update. Approved restart 767ffa5f44a84fbba323dae9fb006557 restored the page and the 1,593 records. The served stars.json matched the file on disk.

Send both prompts above in order without an intervening command. In a separate process follow each run via `xmind watch RUN_ID --after 0 --jsonl --stop-on-input --diagnostics` against the same authenticated backend.

- dfca16f353be4842af473984a43932d8 searched once at 29655–29656. After the empty response at 29663, the retry reused the search. Edge showed the same six correct line numbers. Both requests together used 10,061 input, 183 output and 0 cached tokens in 165.1 seconds. CLI watch exited 0 at 29723.
- 2429975165194472ad63857091941fdc searched at 29726–29727 and read reactive.ts at 29728–29729. The expanded Activity section showed 15 matches in 13 files in 8 ms and the file read in 0 ms. A separate `rg -nF 'toReactive' packages/reactivity/src` found the same 15 lines. One request took 87.8 seconds with 4,949 input, 137 output and 0 cached tokens. CLI watch exited 0 at 29824. No commands or edits occurred during either source question. The benchmark fingerprint stayed unchanged.

## Verifying rendered source

The answer correctly identified reactive.ts line 434 and explained that primitives pass through unchanged. Edge initially omitted `<T extends unknown>` from the signature. Concatenating the model.text events showed the complete signature. The shared renderer now displays raw HTML as literal source and still sanitizes Markdown output.

After installing the updated chat.js, repeat the UI command above. All 256 tests passed, including streaming and saved generic syntax, inert HTML and Markdown formatting. The source-search-ui2 inventory was `439abe6f5ae018e2efd2abbc45ef4076838df5fe7c9a27c44b2ae01a2f5e65c6`. The served chat.js SHA-256 was `2b201f25ef2c79299928f7c03602aaafec9b4d3f628662da3e2119554fb8d198`.

Stop the managed site (73a701a09c714240a16187dca9492e6a), refresh the idle backend and reload Edge. The saved response showed `export const toReactive = <T extends unknown>(value: T): T =>` without a new inference. Approved restart c124b114baa8415eaade3515ce783e8a restored the site. Edge showed 1,593 records and stars.json matched disk. A live VS Code window, Linux and Windows remain unverified for this change. The observed retry and long response times remain reliability concerns.

# Windows CLI and Edge verification, 2027-01-01

## Upstream timeout and project scope

Two separate clean coding attempts ended after the provider reported a timeout in an HTTP 200 stream, about 660 seconds into the affected requests. The second attempt built Release in 219.503 seconds using the corrected local Cargo path. It placed the build one level outside the requested checkout. The build registered 65 tests, but the agent used unittest discovery and found zero. That attempt provides no passing test count.

The compact process instructions now cover project-relative working directories, test runner selection and empty test inventories. For a provider timeout, the worker checks the response, first body and terminal timeout for the same claim. There must be no model output or usage. The extra attempt consumes the same one-retry allowance as the missing-header case and stays within the turn deadline. Activity distinguishes these two causes. The timeout test uses a simulated provider. It does not establish that a live request recovered.

The browser layout tests passed 59/59. The first Windows suite failed test 45 because the two timeout fixtures shared an output filename. After assigning distinct paths the focused test passed in 11.15 seconds. A new full run passed 197/197 in 769.42 seconds. The input inventory hash before and after was `d630d434c383325acf66a230c13fec84a1d5b63d3fca277ca6e8cd12b95c572e`. The executable hash was `e69bfcbd2820e1e48e1da2eabf4603b81204e97f528fcf660dc11b0d72485045`.

## Single executable

The Windows x64 Release build tested for [the original 24 turns](../multiturn-browser-matrix.md) corresponds to `76a1dba5`. The one application image in `out/build/x64-Release/bin` had SHA-256 `8e1cbc416675da051c4ac5bec30ef7f7f69dd64146c60832e46f876df48d5ce4`. CLI, server and worker processes used the same path. No Windows service was installed.

The first full run after the startup record fix failed the patch HTTP fixture during cleanup. After the bounded cleanup correction, the complete CTest inventory passed 197/197 in 758.27 seconds. Before and after input inventory hashes matched at `003591f65ac21fc08ebb0d454581ff9083902d0045beb2115d97729465919edd`. This is Windows evidence only.

## Original browser sequence

The CLI created the session, then sent all 24 messages one at a time through the workspace inbox. All were claimed once with matching prompts and completed using CantorServe GPT-OSS-120B, Full access and one shared Edge tab. The open Web UI followed the running and completed turns. The last selection showed 24 completed runs, and all three link targets matched the displayed URLs. No hints or retries were sent by the operator.

The 42 requests accounted for 3,428.630 seconds of the 3,438.310 seconds of active turn time. This excludes gaps between prompts. The model timer includes transport and any serving delays. It cannot isolate GPU time. The provider reported 460,028 cached input tokens out of 580,696. The private CLI report has SHA-256 `68bed846ecc811b833f6002a582025545c81945413b8d0c09caa5c8a8ef488a8`.

| Turn | Requests | Input tokens | Cached tokens | Elapsed seconds | Browser calls |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3 | 21189 | 13579 | 201.397 | 2 |
| 2 | 3 | 29077 | 19275 | 229.651 | 2 |
| 3 | 3 | 32607 | 24553 | 186.155 | 2 |
| 4 | 3 | 36417 | 26841 | 217.732 | 2 |
| 5 | 3 | 40280 | 29704 | 289.129 | 2 |
| 6 | 4 | 45599 | 31878 | 383.971 | 2 |
| 7 | 1 | 15075 | 4096 | 240.130 | 0 |
| 8 | 1 | 15251 | 13824 | 62.425 | 0 |
| 9 | 1 | 15332 | 14336 | 55.632 | 0 |
| 10 | 1 | 15448 | 14336 | 45.433 | 0 |
| 11 | 1 | 15471 | 14336 | 71.709 | 0 |
| 12 | 3 | 48950 | 45892 | 136.561 | 2 |
| 13 | 1 | 17025 | 4096 | 256.794 | 0 |
| 14 | 1 | 17145 | 15872 | 108.692 | 0 |
| 15 | 1 | 17308 | 15872 | 47.954 | 0 |
| 16 | 1 | 17329 | 16384 | 27.461 | 0 |
| 17 | 1 | 17365 | 16384 | 55.922 | 0 |
| 18 | 1 | 17499 | 16384 | 56.398 | 0 |
| 19 | 1 | 17508 | 16384 | 71.961 | 0 |
| 20 | 1 | 17564 | 16384 | 61.454 | 0 |
| 21 | 3 | 54236 | 51218 | 160.884 | 2 |
| 22 | 1 | 18204 | 4096 | 251.264 | 0 |
| 23 | 2 | 20380 | 16896 | 169.275 | 0 |
| 24 | 1 | 18437 | 17408 | 50.326 | 0 |

- Turns 1–4 each ran a fresh search and snapshot. The first three URLs matched the first three web results in order.
- Turns 5–6 switched to the literal NSA request. Turn 6 included four distinct links from positions 1, 2, 3 and 5, excluding the unrelated NASA result in position 4.
- Turns 7–11 retained the relevant links, recalled the original Webb query exactly and summarized both selected entries in Chinese without tools.
- Turn 12 switched to NASA Hubble and returned the first four links. Turns 13–20 preserved the requested subsets, recovered all four in reverse order after answering 391, distinguished second from second-to-last, and paired the first Webb and Hubble URLs without browsing.
- Turn 21 ran the original search again. Turns 22–24 kept the first two URLs, added the distinct third observed result, then emitted exactly three numbered links in order. The final destinations were `https://www.nasa.gov/gallery/james-webb-space-telescope/`, `https://science.nasa.gov/mission/webb/multimedia/images/` and `https://www.flickr.com/photos/nasawebbtelescope/albums/`.

These checks compare conversation answers with the recorded browser observations. They do not independently verify the content of the linked websites.

## Removing a selected session from another client

The previous browser controller published a replacement list while retaining the removed session's transcript, permissions and run. The updated controller reconciles the selection through its command queue. All 185 controller tests passed, including deletion between refreshes, an intervening empty catalogue and a competing manual selection.

After packaging the client change, test 171 timed out. The Windows event log identified a sharing violation in the local hidden launcher's stop-file reader. The launcher now shares the signal file and rechecks the same process identity on transient read contention. Test budgets stayed unchanged. A fresh complete run passed 197/197 in 762.66 seconds, including test 171 in 9.86 seconds. Input inventory hashes before and after matched at `b393a8a30a841ebd9512170750a00a00eb0711b32f51f4b9ef00f202030a4abd`.

Edge reconnected on the same port after restart. After loading the new client, the operator selected a temporary empty session created by CLI. The CLI removed that empty session. Without a page refresh, Edge selected the original Google conversation, restored its last answer and 24 completed runs, and showed CantorServe, GPT-OSS-120B and Full access again. No inference was replayed.

## Additional browser evidence

The [extended test](../multiturn-project-matrix.md) ran all eight Mars prompts in a fresh CLI session. The 17 model requests took 1,314.698 seconds of the 1,319.332 active seconds. The provider reported 165,678 cached tokens out of 220,655 input tokens. Turns 4–7 used history without any tools. The last search compared actual ordered URLs against the initial search.

Completion did not guarantee factual accuracy. The second answer presented the requested link as the final address, although the snapshot originally exposed only the host. A second session ran the opening two prompts with an exact address comparison. The browser reported a mismatch and GPT-OSS still called the requested URL final. The revised browser tool supplies an explicit explanation on mismatch. Only the next snapshot can confirm a navigation. Neither the comparison nor the explanation reveals the changed address. These are separate cases from the 24-turn Google run.

The fresh two-turn retest after that change returned three results and correctly identified that the second page's final address was unavailable. The snapshot reported `matchesRequestedUrl: false`. Edge confirmed that the address had changed. The first turn used three requests, 13,361 cached tokens and 189.883 seconds. The second used three requests, 19,634 cached tokens and 250.346 seconds. This verifies accurate reporting of missing evidence. It does not retrieve the withheld URL.

## Windows restart and cancellation

The first clean coding run reached the default ten-minute limit before editing a file. Trusted imports applied a coding turn duration only at launch. Ordinary restarts restored the process registry without its duration. The registry now stores the optional duration with its profiles. Replacing the configuration without the override restores default behavior. The SQLite reopen contract checks 45 minutes for the turn and 120 seconds for the fixture command, unchanged executable revision, malformed input rejection and reset.

The first full run with these changes failed test 110. The child had stopped waiting during cancellation. The operation was already cancelled but the owner had yet to commit the undispatched read result. The fixture now observes the same claim within the original five-second bound. It still requires a returned result, no dispatch, exactly two model calls, unchanged history and post-exit retirement.

A fresh Windows x64 Release run passed 197/197 in 758.03 seconds. Test 110 passed in 50.86 seconds. The pre- and post-run inventory hashes matched at `b5ee099e02fc3f879877a5777624678fe150578fb1cff960ab47ea105ec2b6e7`. The deployed executable hash was `e0247ddc0ad4711adf4580482534fe75fb80c525348c6bd41862843880ca3a38`.

## Clean build environment

The second coding attempt lasted 2,699.906 seconds. Eight requests with timing data accounted for 2,618.724 seconds. Of these, 351.443 seconds preceded the first tokens and 2,267.281 seconds followed them. The ninth request was interrupted. Reported usage was 48,919 cached out of 66,728 input tokens and 18,557 output tokens. The 7.081-second CMake configuration failed because Cargo was installed outside the inherited search path. No tracked source changed. This is a failed attempt.

The trusted process profile now accepts an optional `path_extensions` array of absolute directories. Select only trusted tool installation directories outside the workspace. The launcher appends them to the inherited PATH for that profile's children in the listed order. It leaves the machine, parent and unrelated profiles alone. Changing the order rotates the profile revision. Approval records include the directories and tool arguments cannot override them. The test configuration enables this for CMake only.

Shared coding guidance no longer asks for multiple actions or commentary alongside a single text action. The backend still supplies the remaining time and inspection count. A first full run failed two contracts. Test 45 pinned the previous workflow bytes. Both original platform hashes were reproduced before updating the expected hashes. Test 116 encountered a Windows source port collision while connecting to read status. The fixture now uses the same bounded loopback GET handling as its other reads. It never retries writes.

The fresh full Windows run passed 197/197 in 768.09 seconds. Tests 45, 79, 81 and 116 passed in 9.25, 0.58, 9.73 and 34.84 seconds respectively. Both inventory hashes were `a0ebd46013ba828e87d7b3610eab06fcd9417638ecc71af6ee7666c89a1753f5`. The executable hash was `be08e5852053d332c2d63f77ac9808ecfb169d6fba8302e9f70ebf0588262bd7`.

## CLI diagnostics and recovery

A clean coding run stopped before configuration after five requests. Edge showed two proposals with trailing content, first in the stream and again in the document correction. The checkout stayed clean, including ignored files. Neither proposal ran. The existing bounded correction now explains this particular parse failure without quoting any rejected content. A synthetic worker test checks the additional message only for this diagnostic and preserves the count of funded calls and tool effects.

The native CLI originally returned `invalid_watch_response` with diagnostics enabled. The IPC adapter now accepts the ten defined projection fields only on event-page reads with value `1`. The CLI excludes them from workspace identity checks. Watching the saved failure with diagnostics, receipts and search coverage returned `run.failed` and exit 1. Watching the saved browser result returned `run.completed` and exit 0. Neither observation executed the task again. The projected stream includes timing and tool receipts. The full diagnostic log in Edge remains the source for the rejected proposal shapes.

The first incremental compile rejected a standard container operation on the HTTP library's custom header collection. The corrected build passed. Test 71 passed its assertions but the first full run failed during cleanup with Windows EBUSY on the test database. Its fixture now retries temporary file cleanup after verifying ownership and waiting for child exit. A fresh Windows run passed 197/197 in 767.07 seconds with matching inventory hashes `62fb064af36bc4f9de8da89e015202c7cbac4c5eb69ae15802b72dbc21f63c51`. The verified executable hash was `7d78022e4873606081fd9a481153869be78fc470fc2160e5f25fc941a07c7b01`.

## Tool format and Windows toolchain

The first live retest reproduced the trailing-content error on both attempts. The format reminder alone did not resolve it. The adapter now renders call history with the same field order as the example. On a trailing-content rejection the correction can present a tool name followed by one argument object. A new proposal must validate in full. The previous one is discarded. Focused provider and worker tests passed 2/2, then a fresh full suite passed 197/197 in 766.99 seconds. The pre- and post-test hashes matched at `f6364f8fdd3e31c368a7bffd595e86ae7071bb3786b39c651a90d5877c9ab845`. The executable hash was `63ac1cd6f5ba5e01ed702215f7889a9dbb943304973996b20177b9a8b1c26dd8`.

In the next fresh run the first six requests produced tool calls without a proposal rejection. Request five used 8,179 cached tokens out of 8,608 input tokens and generated 4,942 tokens. First output took 22.866 seconds of the 648.387-second request. CMake configured in 8.085 seconds. The Release build failed after 219.028 seconds because the default Cargo 1.80.1 could not use Rust 2024. Request seven returned an upstream timeout after HTTP 200. There was no test result. The local CMake profile now uses the already installed 1.85.1 toolchain directory. The default Rust toolchain was left unchanged.

## Resuming the Windows project test

In session `d48ec1d00e0a40ec8b252b5f0bbc93e1`, the system restarted during the first build. Inspection and review of the lost process preceded a new user turn. That turn completed a Release build in 216.278 seconds but hit the turn deadline before running the registered tests. A further continuation ran all 65 in 70.001 seconds. Test 32, `xlang3_native_library_path`, failed with a Unicode conversion error. The other 64 passed. The operation had returned to the agent, but CTest returned exit 8. This was a reproduction, not a fix.

The model then repeated searches. When a search became unavailable, its prior invocation in the same turn still appeared as a callable example. A format correction could also restore the tool. The chat adapter now shows a historical record for an unavailable call and reapplies the discovery restriction on correction. This preserves the original evidence and does not dispatch a rejected action.

The agent had also requested instructions separately for ancestors of a target directory. The tool description now explains how one request covers ancestors. Refresh and dispatch still check all requested scopes. A new descendant inheriting the identical ordered instruction files need not change the prompt prefix. The comparison uses paths, workspace and file identities and content hashes. It does not classify user text.

The first build of the new tool description lacked the generated header include directory. After correcting that, the file-tool test passed. The following full run passed 191/197. Test 45 had the old expected prompt hashes. Tests 89, 91, 128, 170 and 171 lacked the browser fixture settings after restart. Both platform prompt digests were updated after checking the old digests. The new Windows run used the packaged modules and standard library with the native ASGI fixture.

A clean Windows x64 Release build in `out/build/x64-Release` exited successfully. The manifest check and SDK verification covered the runtime, 31 SDK files, four redistributables and imports of 32 binaries. The eight focused tests passed in 120.77 seconds. The 10,535 input paths and hashes matched before and after that run.

The fresh unfiltered Windows suite passed 197/197 in 784.74 seconds. Both full-run inventories hashed to `c57ab6f27a6b4242dcc322fdcdc645f94d2584a949bdf6c6e669d64c756ded4d`. The executable hash was `c44bd4308399b6436c25d601891a6c014a5573ddf5cb3e413e54deb7e0d177c0`. A repository scan after the suite found one `xmind.exe` in the target's `bin` directory and no `xmind_server.exe`. The server returned on port 53899. The next CLI continuation appeared in Edge with the three earlier failures still visible, GPT-OSS-120B via CantorServe and Full access.

## Deep reads and sibling directories

Continuation `33784fc17cedf8aee242d636a3630577` reached the 45-minute deadline during request 13. No edit or new command occurred. In requests 4 and 8 the agent tried to read in different subdirectories under the same repository instructions. Each first attempt returned a guidance error and no file lines. A subsequent successful read overlapped the range of each rejected attempt. The worker counted these as two overlaps and temporarily removed the read tool. Requests 9–12 reused 0, 1,024, 1,024 and 1,024 input tokens respectively and took 314.071, 350.965, 457.296 and 413.932 seconds. The reuse counts alone cannot identify every reason for a prefix change.

The worker now discards failed read ranges when the matching tool result contains an error and no content. A first implicit discovery below an instruction file publishes that file's directory, so siblings can inherit the chain after a fresh comparison. Previously requested directories stay explicit. The first focused run passed tests 110 and 137 but failed 135 when an updated parent snapshot conflicted with a sibling's old snapshot. Refreshing the other requested chains once resolved this. Conflicting snapshots still fail validation, and no read proceeds on the old instructions.

The two focused file and read tests passed in 5.11 seconds. A new unfiltered Windows run passed 197/197 in 772.66 seconds. Before and after inventories of 10,535 inputs matched at `4885cf8d6b088d55d0dbcd66bde58a2ea294348d7fde5553b20644a4dc83090a`. The executable SHA-256 was `fb496bef72c94cb54c2a0bc33cd33ccad432140bfd188006b099fa62263872b5`. The server resumed on the same port. These are xMind results only.

## Repeated searches and unavailable actions

The CLI created session `7fbd772a1cb848cf9b92cf8cb1523ce6`. The open Edge tab listed it without a manual refresh. During selection the control briefly showed Full access and then Default. Full access was explicitly selected while the first request was still waiting for its first token and verified again before tools ran. The source was clean at the original revision, with ignored build and bytecode files retained. In the first turn CMake configured successfully and CTest ran all 65 in 57.668 seconds. Edge showed 64/65 and exit 8. Test 32 still failed. The model made three identical searches, then proposed an unavailable search twice. Neither rejected proposal ran. The original run failed after 17 requests without an edit.

The next build pauses on two consecutive identical single searches with identical positive matches. It leaves changed results and errors alone. While search is unavailable, a paired search result may include up to four bounded, untrusted read ranges from distinct files. These do not execute tools, change the persisted search results or select a fix. No range is offered for an explicitly routed folder. The page reader description no longer tells the model to call another tool that may be unavailable.

The focused run passed tests 14, 45 and 110. Test 140 required an unconditional reference to search in the reader description. It now checks for path, offset, limit and paging guidance without that dependency. The focused rerun passed. The final fresh suite passed 197/197 in 762.81 seconds with matching 10,537-input inventories `d119dd2a35e247ec969eb735b64da21798ce34f3f55b0e2f9038222d0a4ec429`. The executable hash was `87af5ce879228e4016d1958042a561eddb99f2f203f39f60aa3119514b63b20d`. This suite does not demonstrate a successful repair by a real model.

## An answer containing a patch did not change the project

In `923b47e5cd709a72a9675cae324dab5c` the worker advanced from search to a focused read. After the first guidance discovery it read a sibling source directory without a second guidance rejection. Request 7 reused 15,557 of 18,107 input tokens. The last reply was a standalone patch. The session reported a completed reply with zero operations, unchanged tracked source and no new build or test result. This was not a successful coding task.

The text adapter now withholds the patch opening marker while streaming. A standalone patch envelope after a tool result in an edit-capable request requires clarification via the existing bounded correction. Plain text cannot become a file operation. A model can still show a fenced example or return a patch in text-only mode. The new tests exercise a split marker, both response cases and a separate funded correction without any dispatch.

Focused tests 14 and 45 passed in 20.39 seconds. The full Windows suite then passed 197/197 in 769.54 seconds. The 10,538-input inventories matched at `87e4c9679c85f427431dab5f4f8bf903b543a7a1d361ccba5fe23292cf288bce`. The executable SHA-256 was `56f7224568904c3d8b434ea2403b54c8d31c2741506a10d3d3286e8be8bff0b4`.

## Cache reuse on a rejected tool proposal

In run `8147ec20b796f64fc8df22aa13e262f5`, a failed build target was followed by a successful Release build in 41.822 seconds and the same 64/65 result in 59.468 seconds. There were no edits. Two malformed proposals were rejected and both corrections returned valid calls. The corrections used only 1,024 cached tokens out of 23,595 and 23,791 respectively. CantorServe reported 322.5 and 326.0 seconds to first token. The turn expired on request 13.

An ordinary format correction after a coding tool result now puts a fixed reminder at the end of the temporary wire message. It keeps the original system message, tool restrictions and inspection schema. Other correction types retain their existing formats. A wire test compares all earlier message bytes and the complete prefix of the final receipt. The model owner distinguishes this temporary projection in the request binding.

Focused tests 14 and 45 passed. The first complete run passed 196/197 in 768.27 seconds. Test 72 completed its subscription assertions but Windows returned EBUSY when the fixture unlinked state.sqlite-shm after shutdown. Cleanup now allows five bounded retries after the same ownership checks. The test passed five consecutive runs in 3.88 seconds, then the unfiltered suite passed 197/197 in 753.61 seconds. The final inventories covered 10,539 files and matched at `933b4d4ef7b0faaa78eb4b53d0debf05facc9ee6321e454ac18a2c711875f74e`. The xMind executable hash was `389ad99a9a61def7038dbb0a91712a16a28add5086c4111e5133ce84a1f88b8e`.

## Search misses and invalid tool arguments

In session `7fbd772a1cb848cf9b92cf8cb1523ce6`, run `2461ac8ba84acc21cbb2f42c3c041808` ended with chat_service_unavailable after HTTP 200 without a tool. In `0134c6ade3f73e9ecbede3933dddc89d` request 10 attempted a paused search. CantorServe reused 1,024 of 20,861 tokens and took 283.1 seconds to first token. The correction on request 11 reused 20,480 of 20,941 tokens, took 7.3 seconds to first token and 18.7 seconds to decode. This is one observation after 561d744b. It did not solve the task. The last search had no hits and the corrected action was unavailable again.

After an empty search, xMind can now surface locations from up to three consecutive paired searches with the source call ID. It stops at another tool, user boundary or folder selector. The correction lists the tools available for that call. Test 14 passed in 9.19 seconds. Run `dc529a92a7ccb2cbe84237ffe637fab4` advanced past the first read without a second sibling guidance rejection. The Release build exited 0 in 2.631 seconds. Request 7 returned a misplaced argument array. The run stopped before any edit or test rerun. The last verified xlang3 result remains 64/65.

Test 14 passed but test 45 exposed a missing journal rejection category. The worker and journal now recognize chat_action_arguments_invalid for bounded correction only before visible output. Invalid proposals are never converted into executable calls. Both focused tests passed in 21.21 seconds. The fresh Windows suite passed 197/197 in 758.92 seconds. Inventories of 10,539 inputs matched at `38863f9533764833bc9b8f19f7c636c2947f622ce7e3901decced887a0213f3a`. SHA-256 was `d693e0d171b3403ddf9cff9bb6343424011bfa42650c6ef49a110f480d77c302` for xmind.exe and `30e3e31dab8d6f5b8da52ca5758bd8f70f1088bb42ed1b378d8ffe7afcec2b56` for the manifest. The argument-array case is covered by contracts. Live recovery from that specific case remains unverified.

## Session switching and distinct discovery calls

The new CLI session `13087ab3a53bc1b0c1ee6e88a5ef0b0a` appeared in the open Edge UI without a refresh. When switching from a Full access conversation, the previous selection briefly remained visible before the new session reported Default. Full access was set before submission. The same CLI prompt and running request appeared in Activity with CantorServe GPT-OSS-120B. The renderer now retires permissions with the draft and waits for the selected conversation's acknowledgement. Older revisions cannot overwrite newer ones. The renderer suite passed 368/368 and the browser controller and layout tests passed 244/244. On loading the updated page the permission picker was absent during loading. The live browser connection ended before a second interactive switch could be verified.

The first very-large-integer turn `b2d3e0fd13477bf9c555dea32984b8ac` failed before editing. Two different searches with no matches and a directory listing disabled discovery. Edge recorded chat_action_unavailable twice. The short scan guard now requires a repeated tool, arguments and paired result. The separate inspection budget remains unchanged. Test 110 passed in 50.50 seconds. The unfiltered Windows run passed 197/197 in 795.23 seconds, with identical 10,539-file inventories at `206b9bb9db6774796b6f5ea2f6bd7d3aed072e9fa59fd1c40bf962414d63b00f`. This validates the xMind changes, not the proposed xlang3 feature.

The repository contains one xmind.exe, SHA-256 `65c9b4e673ac94fb914736af477f346d93e11598fa448a343aeed41eb67058f6`. The package manifest SHA-256 is `16f3a5d929596a645deb8a5f5e2bf8720cb268adf42191fe768905a82bbe12f2`. The checker verified 31 SDK files, four redistributables and imports of 32 binaries. The restored owner and its child worker used the same Release image. The owner loaded the SDK runtime and CRT from bin. No xMind service was registered. Automatic approval review blocked deletion of older AppData runtime directories containing five inactive executable copies and several groups of test outputs. They are excluded from the one-image repository count.

A read-only check of session `473ce51cd0d308eb84c40c3df923ca39` after the restart confirmed the original 24 prompts, 24 distinct claimed runs, 24 completions, 42 model requests and 16 acknowledged browser responses. Every returned URL occurred in an observation available by that turn. The final three links matched the first three entries from turn 21 in order. This rechecks the earlier run against stored observations, without submitting those prompts again.

## Unavailable tools in the conversation history

Run `a38e26b5739e2c236f2fed2242ce46d2` continued the same task without coding hints. Discovery passed the old three-call cutoff. After 12 inspections the worker reduced the offered tools. CantorServe returned an archive-shaped JSON record as the answer on request 13. It matched the shape xMind had presented in prior assistant messages. The request reused 1,024 of 16,837 tokens and took 225.1 seconds to first token. The turn failed with no edit or build.

The CantorServe text adapter now puts unavailable calls in explicitly labelled untrusted history alongside the observed results. It preserves narration and available actions in the assistant role, including mixed batches. Only the temporary model request changes. Tests 14, 45 and 110 passed in 72.76 seconds, with 10,540 matching inputs at `f1a7c4473cb50693e2302aff8c23adb640f5c112b18a7dcb7882d22172ddec64`. xmind.exe SHA-256 was `d25180fe501433d4cf56a011b5c544f9ca2114b10653e217af1d1d5323316ce6`. This is a focused test result. The 197-test result above precedes this change.

## Inspection-only completion claims

The model reached the twelfth inspection in run `2f052b28ded5fa9a68bfe057540da812` without repeating an archive object. It then claimed it had applied a patch, built the project and passed the suite. The CLI recorded 13 requests and no operations. The checkout remained clean, with no build tree. This was a failed feature attempt despite the completed run state. It took 808.180 seconds with 126,416 cached tokens of 167,842 input tokens.

The runner and model owner now request one further decision if a coding attempt reaches the inspection checkpoint with no other tools and offers a plain final answer. They use proposal history instead of recognizing English progress phrases. The review uses the existing turn and model budgets. It never executes a rejected call or guarantees the next answer is accurate.

MSVC rejected a source-encoded Chinese fixture, which now uses UTF-8 byte escapes. An initial version reviewing even short inspections failed the directory-listing contract by making a sixth request. That unfiltered run passed 196/197 in 769.83 seconds. After limiting review to the existing checkpoint, tests 110 and 116 passed in 85.25 seconds without changing the five-request expectation. The fresh unfiltered Windows run passed 197/197 in 794.15 seconds. All 10,540 inputs matched at `0b37692cea7ad49518f03ea11ef8db58331799b44b1113313e8b82e8feec3d39`. SHA-256 was `99591f628ecb002ed48d53a44c4f541ee47387df6decce2ce6b762022e14c21f` for xmind.exe and `bf7a29a84e6bdabe6b42c442701c0aad69a121925151d4a4dbe96558d66108b8` for the manifest. No live feature success is claimed.

## History evidence and command boundaries

Follow-up `8dbe4fafe928dcf2474a558531587a68` asked about previous cases and requested no changes. GPT-OSS instead configured a new build directory and ran CTest before building. CTest exited 8 and reported 0% passed, 65 failures out of 65. Its detailed log contained misleading individual pass markers for absent binaries. No tracked project source changed. The model then proposed the same unavailable search twice. The turn failed.

The conversation projection now counts paired process, edit and other results from the previous user request in the admitted history. Only fixed categories and counts enter instructions. Missing or failed records cannot verify previous claims. Loop detection across commands requires alternating inspection groups so a new check after consecutive commands remains possible. The rebuilt executable SHA-256 was `95f76cd4ddd090df0f3b5c57339235e6bbc84e06c3f190a35a024e500388c3fb`. Tests 14, 110 and 116 passed in 93.01 seconds with matching 10,541-file inventories at `8cc5ae91a9af9a08addd2d12ceacb313b83d97addba734ba198b77fabfec2b85`. No live repeat of that failed turn or full-suite result on this revision is claimed.

## Creation during an inspection pause

The independent test request `6cb6313a4894a7c18be8e7df38dbf383` failed after 15 requests and 1,783.214 seconds. CantorServe reported 155,669 cached tokens of 247,213 input tokens. The final proposed patch contained malformed JSON and an invalid new-file hunk. No operation ran. The checkout had no source changes.

The checkpoint retained write_file even though the native coding tool is create_file. It now keeps an already admitted create_file tool during the pause and does not add a capability to a restricted catalogue. The tool guidance distinguishes new-file and update syntax. Nine focused Windows tests passed in 105.79 seconds. Both inventories of 10,541 files matched at `c589bf8f44c3369e4cd9c178934e068ee2717a81bd9c4d96e62199f508b318f3`. xmind.exe SHA-256 was `56990157c44c79f03ff37c0d7b6b75801400612bcc0d770af9ed69508012ae1e`. The focused tests do not establish that the model can finish the feature.

## Checkpoint cache and fresh reads

The mixed-digit follow-up `6bb0379caf83e20e96f5577c554df797` hit the 45-minute deadline in request 17 with no edit. The inspection review continued past a draft about an earlier test but the model went back to listing files. CantorServe reported 1,024 cached tokens on each of requests 13 through 16. Their first-token times were 311.0, 290.5, 310.8 and 315.1 seconds. The width request `549f31ebb7048bf1bd36ea8ee3cc55c7` ended after two rejected searches following a successful new page. No feature work was verified.

The owner now consumes paired read results before selecting the next tools. A confirmed new range can end the temporary discovery pause early. A failed, overlapping or unrelated read cannot do so. The existing CantorServe text adapter can mark a temporary checkpoint as ephemeral and put the subsequent review at the end of a tool receipt. Tests verify the serialized prefix and restricted tools. The effect on live timings is unverified.

The full run passed 195/197. The byte contract still expected the previous patch instructions. Both prior hashes were reproduced using the old template before updating the expected hashes and asserting the new file syntax. The A2A stream test passed its assertions but encountered Windows EBUSY cleaning up state.sqlite-shm. Its owned cleanup now permits five bounded retries after shutdown and directory checks. Both focused tests passed in 13.85 seconds. The unfiltered suite passed 197/197 in 786.66 seconds. The before and after inventories covered 10,541 files at `6ab51a50515255c10057909ebe18cabc510d8467a8f79f742b57464e8fb7590c`. xmind.exe SHA-256 was `25c40d4d9458cd966f85458470fa9ee9c65c8d3a1b155a770a94c1adc173bab5` and the manifest hash was `ae2050335bc5c8918949cca56e879804d5c0690d22ee66e5c68907901af669c8`.

## Current request after tool results

The width correction in `821e6f127a635beb7b3178ab06a9a104` received an answer to the earlier question about missing test results. Two PowerShell commands listed build directories. Neither compiled nor edited the project. The 12 requests used 100,051 cached tokens of 201,335 inputs, taking 1,949.527 of 1,958.733 seconds. No checkpoint review was triggered by these commands.

The text adapter can now restate a short current coding request after a serialized tool result when prior turns exist. It quotes only the original user message at user authority, leaves the transcript unchanged and omits the reminder if the whole quoted request exceeds 2,048 bytes. It does not infer intent. Focused tests 14, 45 and 116 passed in 52.97 seconds with 10,542 matched inputs at `89bd161fa7f4bc6eb382c1324491070b39085b6ebf6d15cf585f205a96069ea5`. The executable hash was `e956655c1a0a947db781029e0de04a3fbeb7694ea2b2391fa4229567918aa475`.

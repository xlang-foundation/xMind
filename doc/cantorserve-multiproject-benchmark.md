# CantorServe multi-project coding benchmark

The user requires multiple projects and multiple user turns per project. Vue alone cannot qualify this work. This matrix evaluates xMind using public source and original tests; it is not an official Aider score or evidence of superiority over Cursor, OpenCode or Codex.

## Fixed project tracks

| Track | Project | Planned consecutive user turns |
| --- | --- | --- |
| Vue / TypeScript | Existing xmind-public-vue-core-20261125, upstream 50aaa3c75d4caed0a73b85e870ed907a76f9ec44 | Add public lazy toValueOrElse with tests; verify consumer typing and single-evaluation/lazy-fallback edge cases; run source typing, reactivity tests and declarations/build checks together. |
| C++ | xmind-public-polyglot-cpp-20261201, public polyglot revision 7e0611e77b54e2dea774cdc0aa00cf9f7ed6144f | Implement all-your-base; implement bank-account while retaining the first solution; run both complete original suites and report remaining failures. |
| Python through xlang3 | Existing xmind-polyglot-python-20261029, same public polyglot revision | Implement untouched dominoes; implement untouched connect while retaining dominoes; run both original unittest suites through xlang3 and report remaining failures. |

Project roots are under D:/CantorAI2026/TestProj. The Python fixture has earlier proverb work, which is preserved and excluded from these fresh exercises. The new C++ fixture contains 26 exercises and 197 original files, plus license/attribution/guidance. Reference implementations, approaches and articles are excluded. Every downloaded upstream blob was checked against its Git SHA and size; identical files share disk storage.

## Execution and grading

Send all model prompts, follow-ups and effect approvals through the actual xMind UI or interactive console. Use fresh conversations scoped to each track in the existing backend/profile. Do not replay settled roots, supply implementation patches manually, coach the model with diagnostic fixes, or edit upstream tests. Keep failures and recovery turns separate. Follow-up turns must retain and validate the earlier implementation.

Use the native C++ runtime and backend-owned saved CantorServe credentials. Models may change with explicit user authorization; preserve the selected model per attempt. Keep model 120s, idle 60s, root 600s and process 120s. Default permissions require actual UI effect approvals. No CPython is allowed: Python execution uses the existing xlang3 runtime and pure source packages.

For C++, preserve original Catch sources and CMake files. Configure EXERCISM_RUN_ALL_TESTS=ON and CMAKE_CXX_FLAGS_INIT=/utf-8, then build the default Debug target, which runs the original tests. A configure-only or implementation-target-only build is not a test pass. Record actual compiler exits, test cases and assertion counts.

For Python, run the original *_test.py unittest discovery in each selected exercise through xlang3. Preserve any runtime compatibility failure as a separate gap. For Vue, preserve the existing toValueOr implementation and all prior tests; use thread-pool unit tests and distinguish actual source typing from unchecked declaration emit. Node built-in unit tests use --experimental-test-isolation=none to avoid console worker windows.

After model work, compare file sets and hashes, check final changes against the requested behavior and run independent checks. Freeze dependencies, tools, SDK and runtime inputs. Record actual command results, supplied token usage and elapsed times; missing usage/cost remains unknown. Verify UI reload restores history with no new inference or effects. First-turn correctness, follow-up retention, repair success and total outcomes are separate measures.

## Initial live result — 2026-12-01

Five new Vue user turns across four advertised models failed before tools: 27B returned HTTP 503 twice; 9B returned 501; the 2B coding model returned 503; GPT-OSS 120B returned 501. There are zero tool calls or operations and no supplied usage. C++ and Python live turns have not started. These are provider failures, not coding correctness results. Model advertisement and the service health endpoint do not prove model readiness or tool/streaming qualification.

The user reports another chat working on the RTX5090 and shawn3080ti eGPU Qwen3.8 27B setup. Contention or loading may affect availability, but no causal link is established. Do not stop, restart or reconfigure that work. Continue ordinary new UI turns once a suitable CantorServe model is available.

All 707 Vue, 200 C++ and 126 Python source/guidance files match the frozen inventories. All prior 19 sessions/44 roots are exact. The profile now has 20 sessions/49 settled roots; never replay any of them. Reload restores the exact 2,528-character rendered history and selected failure/provider/model/permissions. Both 1,710-file development runtime copies verify. Installed 0.1.87 remains preserved. [Exact attempts and compact evidence](evidence/cantorserve-multiproject-20261201.json).

## Additional C++ requests and server ownership

The user authorized more model alternatives and then clarified that xMind should simply request Qwen3.8 27B. CantorServe owns eligible-node selection, automatic model loading and admission; xMind must not pin shawn3080ti or manually manage GPU processes. A fresh C++ 4B request returns 501. A new ordinary 27B continuation with no node constraint returns 503, request ID 8f41c8424187402f9f3a6145bf0f31ed. Neither ran tools.

The user explicitly requested help from the existing “Check Cantor nodes with model” chat. The failure details and automatic-placement requirement were sent, and that chat is investigating. The latest state is 21 sessions/51 settled roots, with all previous root records exact and no replay. The Python track remains prepared and unstarted. [Additional raw receipts and handoff](evidence/cantorserve-cpp-requests-20261201.json).

## Python grader starting check

The original dominoes and connect stubs were tested independently through xlang3 -B. Their unmodified suites run 13 and 10 tests, respectively, with 7 and 10 expected implementation failures and no import/runtime errors observed. All126source/guidance/cache file entries remain exact. This verifies the starting test runner only; it is not an AI coding result or proof that every future solution feature is compatible. [Preflight receipt](evidence/cantorserve-python-preflight-20261201.json).

## C++ grader starting check and setup correction

Both original exercises configure under Visual Studio18, x64 and Windows SDK10.0.28000.0, with all original tests enabled. Their default Debug builds fail on the missing starter interfaces; no exercise test cases or assertions execute. The first preflight also exposed a setup error: CMAKE_CXX_FLAGS=/utf-8 replaced MSVC’s default exception flag. The xMind-authored root guide now uses CMAKE_CXX_FLAGS_INIT=/utf-8 on fresh builds, preserving /W3, /GR and /EHsc. The private existing baseline caches were reconfigured without replacing the original tests, Catch files, CMake files or implementation stubs. Initial failed logs and caches remain preserved.

Only the setup README changed among200project files; all197upstream files and the other two metadata files remain exact. The current baseline is .agentflow/matrix-cpp-all-ready-20261201.json. All5,977selected compiler/header inputs remain exact. Read-only sampling observes the owned CMake/MSBuild/Tracker/compiler chains and hidden console hosts with0visible owned windows. These are independent grader checks, not model coding results. [Receipt, source inventories and raw failures](evidence/cantorserve-cpp-preflight-20261201.json).

## Published 27B input limit and compact agent — 2026-12-01

A new actual C++ UI request uses the published **Qwen3.8-27B-INT4-GPU-4K** alias, with CantorServe responsible for placement/loading and no node constraint. It returns **HTTP 400** before tools. The server repair chat reports context_length_exceeded: **8,733 rendered input tokens against a 3,072-token input limit**, with no GPU inference and measured usage 0. The native receipt has no supplied usage or provider error body; those diagnostic details are attributed to the server chat.

The existing native named-agent allowlist now provides a separate **Compact coding** configuration with only run_process. It was validated through native admin and imported while the exact owned development backend was idle/stopped, then the backend was restarted. The first helper failed after stopping that owner because a ZIP assembly was missing; a private offline filesystem gzip backup was made before successful native import and restart. All previous 21 sessions/52 roots remain deep-exact. The actual new owner 305620/birth 134405972938088637 uses a newly created managed runtime generation with the same verified 1,710-file manifest b71dc23b; the prior generation remains exact. No native source/binary change or new native suite is claimed.

One fresh actual UI turn selects Compact coding, the published model and Default permissions. Its finalized catalogue contains 1 tool/2 presets. It fails **deadline after 63,767 ms**, before any provider response, tool call or operation; worker 223688 is retired/absent with 0 uncertain dispatches. This does not prove that its input fits the model or that the model can complete coding. The configured model 120s/idle 60s/root 600s/process 120s budgets are unchanged.

All 707 Vue/200 C++/126 Python source/guidance file sets and hashes remain exact. Reload restores the exact 418-character rendered history, compact agent, model and Default permissions, with all 22 sessions/53 settled roots deep-exact and 0 inference/effects/replay. All 53 roots are replay-prohibited. The server repair chat is correcting automatic loading/scheduling; multiple successful user turns across all three projects and comparative coding quality remain unqualified. [Complete receipt and compact raw records](evidence/cantorserve-compact-agent-20261201.json).

## Warm CantorServe runs across all three fixtures — 2026-12-01

The development profile now runs Native ece86343 with the same SDK. The normal idle backend handoff preserved all 23 conversations and 54 settled roots that preceded it. The stage and managed runtime each verify 1,710 files. CantorServe selected the serving node from the model alias alone.

The 2B Python baseline had 14 HTTP 200 responses, one successful listing and zero command operations before its root deadline. With 27B Compact coding, Python completed an approved xlang3 lookup with exit 0, then reached the model deadline on its next response. The matching server receipt reports 2,909 input tokens, 59.65 seconds of prefill and 131.24 seconds of decode. The client disconnected at 119.92 seconds, before any visible tool output. C++ reached HTTP 200 and timed out before a tool. Vue recovered from an extra PowerShell flag with a corrected command that exited 0. Its third request produced the fixed HTTP 400 context-limit diagnostic in the actual browser.

The Vue reload restored the same 476-character transcript and context-limit message. All 26 conversations and 57 settled roots match before and after reload, with zero new inference or effects. All 707 Vue, 200 C++ and 126 Python fixture files match their baselines. Implementation, original-suite passes, and successful follow-up turns across the three projects remain open. [Live benchmark receipt](evidence/cantorserve-warm-tool-benchmark-20261201.json).

## Alias-only requests during the CantorServe API stall — 2026-12-01

The native prompt-overhead checkpoint `9b2fd18b` took over the existing development backend. Its 26 conversations and 57 settled runs matched the pre-handoff archive exactly. Both 1,710-file managed runtimes verified.

| Project | REST model ID | Active time | Root time remaining |
| --- | --- | ---: | ---: |
| Python | `Qwen3.8-27B-INT4-GPU-4K` | 61.140 s | 538.860 s |
| Python | `qwen3.8-27b-chat-32k` | 61.943 s | 538.057 s |
| Vue | `qwen3.5-2b-code-32k` | 63.932 s | 536.068 s |

The first saved display value was a distinct model ID. The second and third conversations selected exact IDs through xMind's session model command and submitted new turns through the browser. Each went through the same CantorServe REST route, with node placement left to CantorServe. All three recorded a deadline before an HTTP response, model usage, or any tool effect. Saved-key catalogue discovery returned HTTP 504. The Cantor nodes chat reported severe memory pressure on the API host and later observed a recovered liveness response.

Reload restored all three displayed results exactly. The archive includes 29 conversations and 60 settled runs, with every earlier record intact. The 707 Vue, 200 C++, and 126 Python fixture files match their inventories. Implementation, grading, and consecutive benchmark turns remain open. [Benchmark receipt](evidence/cantorserve-alias-outage-20261201.json).

## Recovered Vue request exposed a malformed read failure — 2026-12-01

The development backend upgraded to `a5cc6faf` and verified all 60 prior roots before admitting another request. A fresh Vue turn used `qwen3.5-2b-code-32k` through CantorServe and recorded four HTTP 200 responses. Usage supplied by the provider was 34,194 input and 367 output tokens, 34,561 total.

Three inspections returned normal file errors. The fourth selected the primary folder and omitted `path` from `list_files`. Its saved failed result matched the fixed worker catch-all digest. The run ended with `dispatch_error` after 154.697 seconds with zero operation records. Reload restored the same rendered result, and all 61 settled runs and the three fixture inventories verified.

Native read admission now returns a tool-level `invalid_arguments` result for a missing required path. A process-code regression delivered that result to the next model request and completed the same run after a corrected listing of `.`. The captured gateway fixture covers this recovery. Live implementation and consecutive project grading remain open. [Benchmark and native validation](evidence/cantorserve-vue-recovered-read-path-20261201.json).

## Python Dominoes across two consecutive turns — 2026-12-01

The development backend upgraded to `885ff41f` and verified all 61 earlier settled runs. Both turns used the same conversation and the `qwen3.5-2b-code-32k` alias through CantorServe.

| Turn | HTTP 200 | Actual benchmark result |
| --- | ---: | --- |
| Implement | 11 | One approved edit to `dominoes/dominoes.py`. The xlang3 pytest command exited 1 because pytest was unavailable. The root reached its 600-second limit. |
| Validate and repair | 7 | Six identical pytest requests returned permission-denied results. No test process or file edit ran. A model request timed out at 529.519 seconds with 70.481 seconds left in the root. |

The independent xlang3 `unittest` grader ran the 13 original tests after each turn. Both results were seven passing and six failing, exit 1. Only `dominoes/dominoes.py` differed from the Python baseline. The two allotted turns left the implementation incomplete.

The second run recorded an owning model attempt and generation and rendered the model-request timeout live and after reload. The first run exhausted the root budget and displayed the legacy deadline message. All 63 settled runs are preserved, and the original tests and Vue and C++ fixture inventories matched. [Two-turn receipt](evidence/cantorserve-python-two-turn-20261201.json).

## Repeated-denial projection and fresh CantorServe requests — 2026-12-01

Native `886aec91` condensed repeated identical controller-denied commands in the model-input history. The idle backend handoff preserved all 63 earlier runs. The Python continuation remained in the same conversation and named the exact original xlang3 unittest command. A fresh C++ all-your-base run used Compact coding.

| Request | Observed result |
| --- | --- |
| Python, turn 3 | History projection recorded, HTTP 200, then model timeout at 120.359 s. No tool calls or edits. The independent exact-command baseline was 7 of 13 passing. |
| C++, fresh compact run | Model timeout at 63.519 s before an HTTP response or tool call. The source, CMake and original tests matched their inventory. |

Both failure messages restored after reload. All 65 settled runs verified, with earlier histories, events and operations preserved. Saved-key discovery succeeded after the C++ timeout. The Cantor nodes chat correlated both requests to native jobs that generated one tool call each and reported 172.49 seconds of stream delivery for Python and 51.41 seconds for C++. The trace is still locating the delivery delay. The new runs leave implementation and grading open. [Live and native evidence](evidence/cantorserve-repeated-command-denial-20261201.json).

## First-body receipts and C++ admission recovery — 2026-12-01

The native backend `618d61a9` records response-body arrival separately from SSE model output. Its first-body events contain an empty object. The upgrade preserved all 65 prior runs and restored the previous C++ failure view exactly.

| C++ run | Result |
| --- | --- |
| Compact 27B 4K | Two HTTP 200 responses and two first-body events. One approved PowerShell inspection exited 1 after a second `-Command` switch. The next model response timed out after body arrival. |
| Existing 2B conversation after selecting the default agent | The native owner became degraded with the new root queued. The verified cold-start recovery recorded `server_restart` for that root. Its event history has no model attempt or operation. |
| Fresh 2B default-agent conversation | Eight HTTP 200 responses, eight first-body events and ten completed reads. The ninth model request timed out. There were zero operation records. |

The server chat measured 12 ms of stream delivery for a successful fresh 2B tool call and continued tracing the unsettled API continuation. The C++ source and original Catch tests matched their saved inventory. No live C++ build or grading ran in this checkpoint. All 68 settled runs are verified, including the retired queued attempt. [Native and live evidence](evidence/cantorserve-first-body-receipt-20261201.json).

## Continued C++ conversation after the placement fix

The C++ conversation that previously stalled after changing agents admitted a fresh default-agent run, launched its worker, and forwarded the exact `qwen3.8-27b-chat-32k` alias to CantorServe. The service returned HTTP 503 with request ID `8501412c2ed84d9dad0810e9dc9a5fef`. The server investigation received that request ID.

A fourth user turn in the same conversation used the authorized `qwen3.5-2b-code-32k` fallback and the command-only Compact coding preset. It received ten HTTP 200 responses and ten first-body events. All nine requested commands omitted `folder_id` and used the primary Vue folder. Four approvals were denied, no command executed, and the controller cancelled the run at 196.692 active seconds. The nine supplied usage frames total 28,263 tokens. The C++ implementation and original tests remain at their baseline. The Vue and Python file sets and hashes also match their previous checkpoints. The backend is healthy and preserves all 70 settled runs. [Run-placement and benchmark evidence](evidence/cantorserve-run-placement-20261201.json).

## Primary C++ workspace and consecutive live turns

The existing C++ folder was registered as its own primary workspace through the upgraded managed browser. Its fresh profile kept process-code execution and the approved-edit policy. It imported the existing CantorServe and process profiles, including CMake. All 71 settled runs in the original workspace stayed exact.

| Turn | Observed result |
| --- | --- |
| Vue follow-up on `qwen3.5-2b-code-32k` | Ten HTTP 200 responses and nine read-only calls, seven successful. Run deadline after 600.002 active seconds and zero operation records. Nine supplied usage frames total 117,569 tokens. |
| First C++ turn on `qwen3.8-27b-chat-32k` | CantorServe returned HTTP 503, request `d487875d6bdb4688bfbfcec9cfa70b65`. The SDK worker and its scope were recorded before provider failure. |
| Second C++ turn on `qwen3.5-2b-code-32k` | Eleven HTTP 200 responses, eleven successful read-only calls, and zero operations. Six consecutive reads of the original test file had identical arguments and complete scoped results. Run deadline after 600.002 active seconds. Eleven supplied usage frames total 125,697 tokens. |

The C++ turns share one conversation and each captured only the C++ primary folder. No implementation edit or original Catch or Vue test execution occurred. The three fixture inventories match their prior file sets and hashes. Both owners remain healthy, and 73 settled runs across the two profiles are preserved for inspection. [Workspace and live benchmark evidence](evidence/cantorserve-primary-workspace-20261201.json).

## Active-turn repeated-read projection

The same C++ conversation continued through native chat on `qwen3.5-2b-code-32k`. All seven successful tool calls were read-only. Five complete reads of `all-your-base/all_your_base_test.cpp` had equal arguments and result bytes. The admitted worker requests recorded one, two, three and four older pairs omitted from model context. The original receipts remain present. The model continued requesting the same file.

Seven requests returned HTTP 200. The eighth returned HTTP 502, request `d49c9bf05b5541bea10a6059697a6ec3`, with 29.716 seconds of the root budget left. The run recorded zero implementation edits and zero original tests. Seven supplied usage frames total 112,900 tokens. The request ID was forwarded to the CantorServe investigation. The workspaces remained healthy, all fixture hashes matched, and 74 settled runs verified across both owners. [Native and live evidence](evidence/cantorserve-repeated-file-reads-20261201.json).

## C++ browser recovery after owner handoff

The same hidden development browser tab restored the C++ workspace, conversation, CantorServe profile, model, Default permissions, and the exact 1,139-character transcript after a managed peer handoff. All 74 settled runs and the 707 Vue, 200 C++, and 126 Python fixture files matched their baselines. The recovery made zero inference requests. [Regression and browser evidence](evidence/cantorserve-browser-peer-reconnect-20261201.json). The last C++ run remains the recorded 2B provider failure. This recovery adds no coding or grader result.

### Fresh Qwen3.8 27B request from the restored browser

A fourth C++ turn in the same conversation requested `qwen3.8-27b-chat-32k` through the saved CantorServe REST profile. CantorServe owned node selection and loading. The request returned HTTP 503 after 2.604 active seconds. The run recorded zero tools, operations, original tests, or supplied usage frames. Reload restored the same transcript and failed selection. The earlier C++ turns stayed exact, and the request ID was shared with the server investigation. The C++ implementation and original Catch suite remain open. [REST attempt and preservation evidence](evidence/cantorserve-cpp-alias-after-reconnect-20261201.json).

## Feedback after repeated complete reads

The native worker now attaches feedback after the third consecutive identical complete read. A scripted model took a different read and finished while the raw results stayed exact. The same C++ benchmark browser restored all four prior runs after the qualified owner handoff. This checkpoint establishes the native and REST request behavior. [Focused validation](evidence/cantorserve-read-feedback-20261201.json).

### Live 2B follow-up in the same C++ conversation

The previously approved `qwen3.5-2b-code-32k` fallback received 15 HTTP 200 responses and supplied 133,578 tokens across 14 usage frames. It first listed the workspace and read the requested exercise guidance. It then called `list_files` 12 times with the exercise directory name in `folder_id`. xMind rejected each call before filesystem dispatch. The run reached the 600-second deadline with zero edits, commands, and original tests. The repeated successful-file-read feedback did not trigger.

Reload restored the failed root and its selections. Loading the older page restored the exact 1,717-character transcript. All five C++ runs and the three fixture inventories matched the expected records and files. [Live REST and tool receipts](evidence/cantorserve-cpp-folder-selector-loop-20261201.json).

## Recovery guidance for an invalid folder selector

The native worker now distinguishes an unregistered `list_files` folder selector from a permission denial. A scripted worker received the specific correction and used the primary workspace plus the relative exercise path. Access checks and the original rejected receipt stayed intact. The same C++ browser and all five earlier runs restored after the scoped owner upgrade. [Native and scripted REST validation](evidence/cantorserve-workspace-folder-diagnostic-20261201.json).

### Live C++ REST result after the folder diagnostic

The same conversation continued with `qwen3.5-2b-code-32k`. CantorServe returned HTTP 200 for all 14 requests and supplied 133,564 tokens across 13 usage frames. The model issued 13 identical invalid folder selectors. Each returned the new diagnostic before filesystem dispatch. The model kept using the invalid selector and reached the 600-second deadline with zero edits, commands, or original Catch tests. The complete browser transcript matched after loading two older pages. All six C++ runs and the Vue, C++, and Python fixture inventories matched. [Live evidence](evidence/cantorserve-folder-diagnostic-live-python-baseline-20261201.json).

### Original test baseline for the next Python two-turn task

Both starter suites ran with xlang3. Transpose passed 0 of 12 tests. Phone Number passed 0 of 21 tests, with 13 failures and eight errors. All 126 Python fixture files retained their original baseline for these two exercises and the saved state of earlier exercises. [Grading receipts](evidence/cantorserve-folder-diagnostic-live-python-baseline-20261201.json).

## Single-folder file tools and standalone Python benchmark

The existing Python folder now opens as its own workspace with an empty conversation history and the configured xlang3 command. The earlier attached Python history remains in the Vue workspace. Fresh single-folder coding requests receive simpler file tool schemas. The scripted REST validation covered the new shape and preserved explicit primary, attached, and counted requests. [Native and workspace evidence](evidence/cantorserve-single-primary-files-and-python-setup-20261201.json).

### Standalone Python live two-turn result

CantorServe routed both turns of the same conversation using the approved `qwen3.5-2b-code-32k` fallback. xMind sent only the configured model alias for routing. All 18 REST responses were HTTP 200, with 195,582 supplied tokens across 17 usage frames. The model reached the intended source and test files with no invalid folder selectors. It made one approved edit per turn.

| Turn | Exercise | Starter | After model edit |
| --- | --- | ---: | ---: |
| 1 | Transpose | 0/12 | 1/12 |
| 2 | Phone Number | 0/21 | 3/21 |

Both live turns reached the 600-second deadline without running the original suites. The first command tried unavailable pytest. The second gave `unittest discover` a test file as its start directory. The scores come from independent runs of the original xlang3 unittest suites. The second turn preserved the Transpose edit and score. Browser reload restored the exact rendered history and both failed runs, with no new inference or effects. [Run and grading evidence](evidence/cantorserve-python-two-turn-standalone-20261201.json).

### Recovery guidance after a failed command

The next native coding request now marks a confirmed nonzero foreground command as failed and tells the model how to inspect the logs and choose an available runner. The xlang3 hint includes the directory and file-pattern arguments for unittest discovery. The scripted REST case preserved a successful command and an exit-7 command in the same tool turn. It decorated only the nonzero result and kept both durable results exact. [Focused native and REST evidence](evidence/cantorserve-native-process-recovery-20261201.json).

### Live Python validation and the planning-path correction

In the third turn of the same Python conversation, the fallback model received six HTTP 200 responses, executed one xlang3 command that exited 1 with “No module named python,” and reached the 600-second deadline. It did not execute either original suite. Independent xlang3 grading again found Transpose at 1/12 and Phone Number at 3/21. All 126 fixture files and both earlier runs stayed exact.

The recorded exit showed that an uncounted planning lease had excluded the browser request from command recovery. The correction passed the planning-enabled scripted REST case. Only exit 7 received guidance, and both raw command results stayed exact. The corrected local runtime restored all three turns without any new inference or command. [Live and qualification evidence](evidence/cantorserve-python-planning-recovery-20261201.json).

### Live confirmation of planning-session recovery

With the same CantorServe 2B fallback, the corrected browser runtime sent recovery guidance after each of two confirmed xlang3 exit-1 results. CantorServe returned HTTP 200 on all five requests. The model switched from an invalid Python module invocation to unittest discovery, then supplied a file as the discovery directory. It reached the deadline without executing either original suite. Independent grading again found Transpose at 1/12 and Phone Number at 3/21, with all 126 files exact. Reload restored all four turns without a new model request or command. [Live run and request evidence](evidence/cantorserve-python-live-command-recovery-20261201.json).

### Fresh single-folder planning sessions in the C++ benchmark

The last C++ run repeated the exercise name in the workspace selector 13 times. Fresh single-folder planning sessions now present relative file paths to the model. The scripted REST and native ledger tests verified the smaller model schema, byte-exact saved tool authority, and the full schema when an existing plan resumes. The corrected C++ runtime restored all six earlier roots. All 200 fixture files and the Vue and Python archives stayed exact. [Native and C++ evidence](evidence/cantorserve-cpp-planning-single-folder-schema-20261201.json).

### Live cached C++ workspace reconnect and exact-model attempt

The previous browser build could not switch from Python to the cached C++ workspace after a backend replacement. The corrected build was qualified against the same failure and then verified in the original browser tab. All Vue, C++, and Python histories stayed exact, with zero model requests or command effects during the switch.

The native C++ console requested `qwen3.8-27b-chat-32k` using the alias alone. CantorServe returned HTTP 503 before tool use. This provider attempt adds no coding score to the C++ benchmark. [Reconnect and exact request evidence](evidence/cantorserve-cached-workspace-switch-20261201.json).

### Live same-conversation C++ Catch pair

After the exact 27B request returned HTTP 503, two ordinary browser turns used the approved CantorServe `qwen3.5-2b-code-32k` fallback in the same conversation. The `all-your-base` turn received 13 HTTP 200 responses and reached the 600-second root deadline. The `bank-account` follow-up received five HTTP 200 responses and ended on a 120-second model request timeout after 459.300 active seconds. Both reached the intended C++ sources with zero invalid folder selectors.

The first turn had two native access denials for the multiply linked `all-your-base/CMakeLists.txt`. The follow-up successfully read its own singly linked CMake file. Each turn proposed header replacements whose literal anchors differed from the unchanged source. These failed before approval. The reported file-change diagnostic obscured the literal mismatch. Neither turn executed a build or changed a file.

Independent default Debug builds exited 1 for both exercises, before any Catch cases or assertions executed. All 200 fixture files and the earlier grader log stayed exact. Reload restored all 42 rendered articles and the selected terminal root with zero new model requests or effects. The existing Vue and Python records also stayed exact. [Live C++ receipts and independent grading](evidence/cantorserve-live-cpp-catch-pair-20261201.json).

### Native literal-match recovery in the live C++ follow-up

The native edit tool reports `edit_literal_mismatch` when the exact occurrence count fails before approval. The scripted streaming REST check failed on the previous binary and passed on the corrected build. It verified the exact diagnostic in the next model request and saved history, then applied a corrected edit through one scoped approval. A separate focused native test passed for real file drift after approval. [Native and scripted qualification](evidence/cantorserve-native-edit-literal-recovery-20261201.json).

The fresh browser request for `qwen3.8-27b-chat-32k` used the model alias alone and returned HTTP 503. The approved `qwen3.5-2b-code-32k` fallback reread the Bank Account header after the first literal rejection. The model shortened its anchors from 179 to 98 and then 44 bytes. All five proposals still missed the exact text, with the final anchor submitted three times. The turn reached the 600-second deadline after seven HTTP 200 responses without an approved effect or build.

Both independent Catch builds again exited 1 at compilation, with zero cases and zero assertions executed. All 200 fixture files stayed exact. Same-tab reload restored all 56 articles and the selected run with zero new inference or effects. The earlier C++, Vue and Python records stayed exact. [Live CantorServe follow-up and grading](evidence/cantorserve-live-cpp-edit-literal-recovery-20261201.json).

### Observed-line editing through Chat Completions

Fresh native coding runs on the generic Chat Completions route can use `observed_lines` in `edit_file`. The range identifies whole lines from a complete native read already delivered to the current model attempt. The backend compares the current bytes with that read and applies the existing approval and stale-file checks. The literal tool form remains available.

The scripted REST case covers a same-batch read that has yet to reach the model, a failed literal replacement, and three repeated complete reads whose latest result receives native feedback. The successful range edit requires one approval, preserves CRLF and the other identical block, and leaves the original raw read records exact. [Native observed-line qualification](evidence/cantorserve-native-observed-line-edit-20261201.json).

### Live Python Transpose provider follow-up

A fresh GPT-OSS request returned HTTP 501 on the streaming tool path. The separate server chat reported a successful plain request to the same model alias. The approved 2B fallback received five HTTP 200 responses and reached the run deadline. Its one executed xlang3 command exited 1 before any tests ran, and repeated denied invocations never executed.

Independent xlang3 discovery ran all 12 original Transpose tests, with 1 pass and 11 failures. All 126 fixture files stayed exact. Reload restored all 64 conversation articles and the selected run with zero new inference or effects. [Python provider and benchmark receipt](evidence/cantorserve-python-transpose-provider-followup-20261201.json).

### Live C++ check of observed-line availability

The rebuilt C++ development backend restored the existing Bank Account conversation and all prior runs. A fresh request for the exact 27B alias returned HTTP 503 before tools, and its receipt went to the CantorServe troubleshooting chat. The approved 2B fallback received six HTTP 200 responses. It returned a complete native header read and made four literal proposals that failed exact matching. It reached the run deadline without selecting a line range, applying an edit, or running a build.

Both independent C++ builds again exited 1 at compilation, with zero Catch cases and zero assertions executed. All 200 fixture files stayed exact. The browser restored all 68 articles, and the pre-reload and post-reload archives matched byte for byte. [Live C++ provider, edit and grading receipt](evidence/cantorserve-live-cpp-observed-line-20261201.json).

### Explicit line retry after a literal mismatch

The backend can include a ready-to-review `observed_lines` proposal in the next Chat Completions tool result. It does so when a failed literal matches one whole-line interval in a complete native read already delivered to the model. It preserves any trailing line break omitted from the old literal and requires a fresh model request and controller approval for the edit.

The scripted REST test reproduced the historical Bank Account whitespace mismatch. The model received no suggestion before the read reached it, then submitted the exact suggested range and replacement after the read. One approval gated the resulting edit, and all saved mismatch and read records remained byte-exact. The previous scripted cases and the native file host contract also passed. [Native and scripted qualification](evidence/cantorserve-native-literal-range-feedback-20261201.json).

### Live C++ retry after the line-range change

CantorServe independently qualified automatic routing and tool streaming for `Qwen3.8-27B-INT4-GPU-4K` on the RTX 4090 eGPU attached to Shawn3080TI. The separately registered `qwen3.8-27b-chat-32k` recipe required a Windows SM120 device with 30 GiB free and had no eligible deployment in the recorded HTTP 503. Both xMind requests selected only the model alias. In a clean browser session, the 4K alias reached xMind’s model-request deadline before any HTTP status or tool call. The approved 2B fallback received HTTP 200 and timed out before its first tool call.

The next 2B turn in the original Bank Account conversation received four HTTP 200 responses. It reused the same 44-byte literal three times and received three exact-match errors. It never issued a fresh read in this turn, so the native line-range suggestion remained ineligible. The fourth request timed out with 166.631 seconds left in the root. No effects or model-requested builds occurred.

Both independent Catch builds exited 1 at compilation with zero tests and zero assertions. All 200 C++ fixture files stayed exact. Reload restored all 75 rendered articles and the selected run. The C++ archives matched before and after reload, and the prior Vue, C++ and Python records stayed exact. [Live model routing, C++ grading and restore receipt](evidence/cantorserve-live-cpp-literal-range-feedback-20261201.json).

### Scoped reread after repeated literal failures

After two identical native literal rejections on separate model calls, without a complete current-turn read of that file, xMind offers only an unpaged read of the affected file for one generic Chat Completions request. The backend checks the returned tool and arguments before dispatch. Normal read authorization and later edit approval still apply. The full catalogue returns on the next request.

The scripted REST regression previously saw all 19 tools in the recovery request. The rebuilt backend completed a five-request case with one authorized read and one approved line edit. A separate wrong-path response ended before read dispatch or any file effect. The three focused native contracts and four prior REST cases passed as well. [Native build and REST receipts](evidence/cantorserve-native-required-read-recovery-20261201.json).

### Live CantorServe reread in the C++ benchmark

A new turn in the existing Bank Account conversation used the approved 2B fallback. Its first two model requests returned identical literal edits and received identical native mismatch errors. The third request used the scoped recovery catalogue. CantorServe returned one exact unpaged `read_file` call. The native read successfully returned all 176 bytes of the same header, with its original SHA-256 and a byte-exact saved tool result.

Four requests returned HTTP 200. The fourth timed out before a new tool call with 210.142 seconds left in the root budget. The model proposed no approved effect and ran no build. Both independent original Catch builds failed at compilation with zero tests and assertions. All 200 C++ fixture files matched their original hashes.

The first browser reload stalled on the last history page. Reloading again and waiting for each older page restored all 82 entries exactly. The settled C++ records matched before and after reload, with all prior Vue, C++, and Python roots preserved. [Live scope, grading, and restore receipt](evidence/cantorserve-live-cpp-required-read-recovery-20261201.json).

### Model history after a successful scoped read

When the exact recovery read is visible, xMind omits earlier plain native literal-failure pairs for that path and folder selector from the model request. A short summary retains the failure counts and points the model at the complete file observation. Saved user messages, read and edit results, and effect records stay exact.

A two-turn native REST replay measured the post-read model messages at 5,753 bytes across eight messages, down from 7,192 bytes across fourteen. The full wire request went from 31,619 to 30,180 bytes. The regression verified the unrelated failure, complete read, approved line edit, and the exact saved history. Both focused native contracts passed. [Native validation and measured request bytes](evidence/cantorserve-native-recovered-edit-history-20261201.json).

### Live follow-up for the model history projection

The new native runtime restored all 17 prior C++ runs. A fresh Bank Account turn through the xMind browser used the authorized 2B model and timed out after 62.829 seconds, before an HTTP status, streamed output, or tool call. The live run did not reach the post-read projection measured in the scripted REST test.

Both independent original Catch builds stopped at compilation, with zero cases and zero assertions. All 200 project files matched their baseline hashes. The hidden replacement tab restored all 83 entries after reload and sequential history paging. C++ archives matched byte for byte before and after reload, and the earlier Vue and Python records also matched. [Live attempt and preservation evidence](evidence/cantorserve-live-cpp-recovered-edit-history-20261201.json).

### Python Connect implementation and follow-up

The existing standalone Python profile was upgraded to Native 4fbed9b4 with the same xlang3 SDK. All six earlier runs matched their saved archives. The exact CantorServe 27B alias returned HTTP 503 before any tool call. With the authorized 2B fallback, the first turn made one approved edit to `connect/connect.py`, spent the full run budget, and ran no tests. The next turn proposed pytest with a duplicated exercise path. The controller declined that command. A later request timed out before a corrected test or edit.

| Independent original suite | Starter or retained baseline | After implementation | After follow-up |
| --- | --- | --- | --- |
| Connect | 0/10 | 2/10 | 2/10 |
| Dominoes | 7/13 | 7/13 | 7/13 |

Both suites exited 1 after each turn. The complete 126-file set differed only at the approved Connect source. Reload restored all 27 conversation entries. The Python, Vue, and C++ records matched their captured archives. [Two-turn Python evidence](evidence/cantorserve-python-connect-two-turn-20261201.json).

### Repeated directory lookups

The live Connect implementation requested the same directory listing twice around other inspections. Both complete results had identical bytes and listed the documentation directory, starter source, and original tests. The native model request now retains the newer exact duplicate and omits the older assistant/tool pair. It keeps intervening inspections and saved history. Changes in the reported directory data prevent collapsing that observation.

The old binary retained both pairs in a scripted REST regression. The rebuilt backend omitted the older pair from the following requests, verified the retained file read and child listing, and saved both original results. The two focused native contracts also passed. [Native regression and build evidence](evidence/cantorserve-native-repeated-directory-listings-20261201.json).

### xlang3 unittest guidance before the first command

The earlier Connect continuation proposed pytest from the exercise directory with the exercise name also prepended to the test file. The controller declined it before execution. The native process tool now shows an explicit xlang3 unittest discovery example and explains how command paths resolve from the selected working directory. The recipe points at the original suite and keeps the ordinary process approval step.

The old binary failed the first-request recipe assertion. The rebuilt scripted REST peer used the supplied recipe with the exercise directory, received one controller approval, and ran two fixture tests successfully through xlang3. The effective arguments included the native `-B` prefix. The working files remained exact. The existing native process executor contract passed. [Native validation and command receipt](evidence/cantorserve-native-xlang3-unittest-guidance-20261201.json).

### Live Connect rerun with the unittest guidance

The Python development profile restored all nine earlier runs before testing the new tool description. A fresh request to the same 2B alias timed out in 64.390 seconds before HTTP headers. The authorized alternate 4B alias returned HTTP 501 before any tool call. Both requests used the same benchmark prompt. The live attempts ended before command selection.

The independent original suites still graded Connect at 2/10 and Dominoes at 7/13. All 126 fixture files matched the pre-run snapshot. Reload reproduced all 29 rendered entries, the two newly settled runs, and the earlier Python, C++, and Vue records. [Live attempts and retained grades](evidence/cantorserve-live-python-xlang3-unittest-guidance-20261201.json).

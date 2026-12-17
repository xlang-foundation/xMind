# Resolving ambiguous edits in the cinema benchmark

## Original attempt

In external Edge on macOS arm64, use vue-benchmark (vuejs/core detached at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44) with Default permissions, CantorServe gpt-oss-120b-4080x2 and [the earlier session](20261217-posix-prompt-files.md). Attach cinema/filter.invalid.test.mjs using Files. Submit this request.

> Add the missing null-name regression test you suggested to cinema/filter.invalid.test.mjs. Keep all existing tests and change only that file. Run both cinema filter test files with Node and report the result.

Runtime 34e910aa, session 1ef86f4bea0a34285dded58786050d3b, run acf6d807749040699c26e9ecf36fb6c6. The original 12 Node tests passed independently. The agent read the source and twice tried to replace a closing sequence present three times, once with a newline and once without. Both edits failed before approval. Activity reported “Text did not match”. The third proposal omitted the tool name. The single repair returned empty content. Edge recorded 4 requests, 14,669 input, 837 output and 0 cached tokens over 387.4 seconds. The agent ran no tests. SHA-256 inventories of tracked and nonignored untracked files, including the nested xlang3 checkout, matched before and after across 14,975 files.

## Changes

The POSIX replacement planner distinguishes excess occurrences from insufficient occurrences without changing how it counts or authorizes replacements. The model still receives content_conflict plus a fixed reason. For excess matches, the correction asks for a unique neighboring statement and preservation of the unchanged anchor. The Activity panel uses allowlisted labels. Historical conflicts keep their original category. A malformed ACTION without a tool name now gets an explicit format reminder on the existing retry only when tools are available. Rejected arguments remain out of that reminder.

## Verification

On macOS arm64 trial br1598, the build input manifest hash was fb35c37c6ae96874ce8ac2fe8e8b27fe39b86e910e2d044007e677f01c5b9d66 before and after. The staged mirror matched 2,923 tracked blobs. Ten serial native contracts passed in 48.32 seconds. Run the following from the configured native build directory and then from the repository root respectively.

```sh
ctest -j1 --output-on-failure -R '^(model_request_contract|native_(chat_provider|application_cli|cli_output|http_cli|requested_source|browser_session|posix_commands|permission_waiter|posix_mcp)_contract)$'
node --test --test-concurrency=1 views/browser/tests/layout.test.cjs
```

All 35 layout tests passed. Coverage includes repeated versus missing text, a correct explicit count, unchanged source after planning, stripping rejected draft contents, correction scope and fixed Activity labels.

The installed xmind SHA-256 was 86bd76ad4f94ec4bbd731c742ccef1822b5d1d3a46a09f846e8f2f9b4eb16e98. After upgrade the prior runs, operations, events and session inbox rows matched the backup. Edge showed 1,593 actors. The saved prompt and attachment payload for run 45399ac5d85f4486b418e8138619bd70 in the same conversation matched the failed request byte for byte. Conversation history now includes the failure.

This time the first proposal reached approval directly. The exact-count diagnostic and missing-tool reminder were verified by the contracts, and cannot be credited with causing this different proposal. The Edge diff contained one addition. After approval the saved file SHA-256 was 794ab35defa69b1b01bdb9ce04d3db6e36f2397f2e3886755abb89a5a0930759. All other inventory entries matched. Both subsequent model attempts returned empty content. The UI reported 3 requests, 11,958 input, 516 output, zero cached and one file change. No command ran in that turn.

Running `node --test --test-concurrency=1 cinema/filter.invalid.test.mjs cinema/filter.test.mjs` independently gave 13 passes but only 12 unique test names. The newly requested null-name case duplicated an existing test in the other file. The previous attachment-only comparison was insufficient to identify a project-wide coverage gap. Require unique cases as well as passing tests.

A follow-up queued during generation was held after failure. After inspecting the saved change, cancel the held entry and submit the same correction asking for a null name with a spaces-only query. The original queued item inbox_07858e5667124944bb545851934cffcb remains cancelled.

## Corrective turn

Run fc39d52d7a684070b3e77f86e7a4b055 came from the same Edge conversation. The first model stream had no usable text. The retry requested a read of the file at 794ab35d. In Default mode the reviewer approved edit 3adfe7e2561825218288e04884b42945 and command 94f4c91f4c25ab67dd13e9b8f1bb63c2 individually. The command used Node 26.12.0 in the workspace root with literal arguments `--test cinema/filter.invalid.test.mjs cinema/filter.test.mjs`. Activity showed exit 0, 13 passed, none failed, cancelled or skipped, and no stderr.

Independent checks against the initial attachment and disk confirmed the new source starts with the entire original file and adds only the test of matchesName(null, '   ') returning false. All 13 test names are distinct. Serial execution of both files also passed 13/13. The SHA-256 of the final file was 7542b8fa5e32d77311a8bb50c2c62747f7d20b128fab11a1a9e99d3c4af1f65e. Only the expected test file differed across the inventory. This is a recovery across multiple user turns. It does not establish reliable first-attempt completion.

After reload, the five requests in the completed turn showed 17,862 input and 401 output tokens, 0 cached, 18,263 total, and 369 seconds elapsed. The five rows showed 3,515/55, 3,274/52, 3,796/209, 4,110/42 and 3,167/43 input/output. All matched the journal totals. Across all 11 turns including four failures, the Metrics tab and journal agreed on 20 requests, 61,954 input, 2,760 output and zero cached. The answer reported 13 passed and zero failed.

## Recovering the text of a held prompt

The original correction above had to be retyped after cancelling the held prompt. The shared renderer now offers **Edit cancelled prompt** after the controller confirms cancellation of a prompt held because its predecessor failed. This restores text only. Review the saved changes and reattach files before sending. The recovery option is temporary and is cleared on switching conversations or reloading after cancellation.

Run `node --test --test-concurrency=1 extensions/vscode/tests/renderer.test.js extensions/vscode/tests/extension-host.test.js views/browser/tests/controller.test.cjs`. All 551 tests passed. They cover ticket and session matching, claim races, existing drafts, Unicode, expired controls and both controllers. The installed VS Code extension has not been tested live for this change.

On the same runtime with updated chat.js (8843aa0c) and browser.js (eb2f7d83), open preview session 4359707cf1123cf6be73a58f3239e8af. During approval of the normal preview start, queue a header question with the oversized Vue bundle, then queue a 275-character text question ending in a Unicode marker and a no-tools instruction. Approve only the preview launch. Verify the site loads and reload the xMind page.

The first queued item produced run 1d01518187214167d22fdb221f166a64 with zero model requests. The second item remained on hold across reload. Enter a scratch draft, cancel the held prompt, and click Edit cancelled prompt. The scratch draft survived. After clearing it and clicking again, the entire original string matched including 名字 beyond the preview cutoff. The recovery option disappeared. Clear the test draft without sending. In the journal inbox_013c86542f99448d8ec5df74486e9d7d was cancelled with no run ID, and the conversation contained zero matching messages. The cinema page showed 1,593 entries.

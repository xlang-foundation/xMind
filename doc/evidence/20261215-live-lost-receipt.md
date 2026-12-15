# Live application response loss during a benchmark edit

On this Mac the [test parent](../../Tools/check-application-lost-receipt.mjs) used the native CLI, external Edge, CantorServe Chat with gpt-oss-120b-4080x2 and Default access. The existing benchmark was vuejs/core at detached revision 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. The dirty ref.ts and existing untracked projects were left intact. The only new benchmark file was cinema/filter.test.mjs.

## Reproduce on a fresh eligible benchmark

Use the existing trusted benchmark with the specified source digest, no filter.test.mjs, the authenticated API port and an unused private journal path outside the workspace. Start once. It makes a billable model request. The journal contains the original envelope. If the file already exists, retain it and use recover with the original journal.

```sh
node Tools/check-application-lost-receipt.mjs start "$PROGRAM" "$PORT" "$WORKSPACE" "$SESSION" "$AJV" "$JOURNAL"
node Tools/check-application-lost-receipt.mjs recover "$PROGRAM" "$PORT" "$WORKSPACE" "$SESSION" "$AJV" "$JOURNAL"
```

In Edge select the recovered run and review the exact operation, path and proposed content. Approve only a safe test creation. After recovery compare the file SHA-256 with the operation receipt and inspect both module and tests before running them.

```sh
node Tools/check-cinema-search.mjs "$WORKSPACE" 80f2b930f58b312c93c06616676d75ec3694924905bdf8a2cb686709969528cb
(cd "$WORKSPACE" && node --test cinema/filter.test.mjs)
```

## Results

1. Session `4359707cf1123cf6be73a58f3239e8af`, request `33d27049-2361-4aa0-8d65-8df2862cd3e9`. The parent discarded the first CLI output without parsing and closed its own observer. The CLI had already received a backend response. This tests loss between the CLI and its parent. [Separate fixtures](20261215-application-recovery.md) drop the HTTP response.
2. A fresh process recovered `app_4cc0b5feaa2ff8d41437f3d75b11381d054180299ca115ed308b1f003c9391fc` without an exec retry. The first model reply failed validation with invalid_action. Activity showed the skipped reply. The second proposed the correct file. Edge showed the full preview. Allow creation authorized operation `4e7a6da60cc462696c5d97b548defb73` only. One admission at 28215, approval request at 28692, tool completion at 28696 and terminal event at 28750. Three model calls totaled 13,942 input, 587 output, 0 cached and 14,529 total tokens. Edge agreed.
3. One create_file operation succeeded. Its SHA-256 matched the 673-byte file, `d974c8de12d08741b32d93692f91dd40fe70a1704028fe71de6d7e7f8d2f8eac`. All five generated tests passed. Eight independent cases and all 1,593 padded names passed. Local lost-live-1 inventories matched for the other cinema files, tracked diff, parent, CLI, caller, schema, Node and AJV. After the service restarted, recovery returned the same run and events. The strengthened operation count assertions passed on replay with matching lost-live-replay inventories.
4. The first cinema start after service refresh reported a port conflict in `636bfeae08e74801bc7515b67ae0fa3c`. After confirming the listener was gone and a loopback bind succeeded, `5647c450ac91478a83dee046c6b1dcb6` restored HTTP 200 and Edge rendered 1,593 entries.

## Returning to live activity

Edge initially required opening Run details to find the CLI turn. The shared composer now offers Show active turn when inspecting an older result. In Edge, send a follow-up about the new file and select the completed CLI run. Type a temporary draft, click Show active turn and verify the draft remains, the shortcut disappears and Stop targets the running turn. Run `5c574700f2e145738863da37983b3f40` restored at 10 seconds. The test draft was cleared.

The nine [focused client suites](20261215-send-ownership.md#focused-checks) passed 672 tests with matching inventories in active-jump-1. The initial missing-button regression remains in active-jump-red. The first isolated index extraction misplaced handlers. After correcting the staged copy, four focused tests passed in active-jump-index2. The served chat.js matched the working source. VS Code rendering of this shortcut and Linux and Windows live recovery still require verification.

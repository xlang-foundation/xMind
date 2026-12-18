# Edited drafts during browser admission

When a POST was still pending, editing the composer and reloading discarded
the edit. The failing regression observed no saved receipt. A scoped reload
now stores the original text for lookup and the changed text for editing.
The same-tab, same-workspace and same-session checks and 60-second expiry
still apply. A previous run or queue lookup uses the original durable ID
and file references. Recovered files are never staged for a new submission.
A new submission replaces the one retained lookup. Unidentified pending
writes and mismatched staged attachments still prevent reload handoff.

## Deterministic transport checks

Use the staged browser directory as XMIND_BROWSER_TEST_ASSETS with chat.js
matching extensions/vscode/media/chat.js. Run from the repository root.

```sh
node --test Native/tests/application_session_usage.test.mjs extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

921 passed. The eight edited cases in connection.test.cjs hold the response
for Send or Queue, ordinary or escaped slash input, with or without a file.
After reload, double-click the separate lookup while the original ID returns
404. Assert one lookup, no new POST and no staged file. Reload again with
the original ID now confirmed. The edited Unicode draft remains and there
is still only one submission. Malformed edited values are rejected.

## External Edge smoke check on macOS

Used the existing Vue benchmark at port 52337 and Default access in
session 4359707cf1123cf6be73a58f3239e8af. During approval of the cinema
preview start, clicked Queue with /server status 5173 and edited the draft
to “Check the cinema preview status again after approval.” The workspace
command was ineligible for queuing. The button was already back to Queue
before reload. The exact edited text survived reload, the approval remained
pending and the draft was cleared manually. Approved the original preview
once. Run d926735116a94da389fe0378802ee60d completed with HTTP 200.
The journal had no message containing the edit and no additional inbox
entry. The preview and xMind UI remained reachable. This live check covers
reload during approval. Only the controlled tests held the POST response.

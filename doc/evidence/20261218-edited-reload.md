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

## Busy workspace commands in Edge

The smoke check exposed a misleading Queue action for /server status 5173.
The new renderer test failed first because Queue remained enabled. After the
fix the combined command above passed 922 tests. The test exercises Enter,
click, a background active run, escaped prompts and checking a previous run.

Rechecked in external Edge in the same conversation. Stop the owned server
while idle and refresh the runtime with the updated renderer. Request the
cinema preview again under Default access. While start is waiting for
approval, enter /server status 5173 and press Enter. Edge showed disabled
Wait and explained that commands cannot be queued. Approve the start.
Run 5b4100eb9ec04e24957e5530e6cd2bcf returned HTTP 200. The exact 19-character
draft remained with Send available and 1,162 turns. Click Send once.
Run 7a51b5ebf4f6431bae6409d1a1b9a847 returned HTTP 200. The composer cleared,
turns rose to 1,163, model requests stayed at 113 and the journal inbox
remained at 24 cancelled and 111 claimed entries. Both sites returned HTTP 200.

The first runtime refresh failed because the local harness tried to recreate
a stale editor FIFO. Removing that unused pipe let launchd recover. The
local harness now treats editor bootstrap as optional. Shell checks separately
verified stale FIFO cleanup and a regular file collision without overwriting
the file. The live server was left running after the harness change.

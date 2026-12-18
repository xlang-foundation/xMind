# Switching conversations while history loads

On macOS in external Edge at 127.0.0.1 port 52337, use the existing Vue
benchmark and open the first fork of the intervals.mk regression conversation.
The fork notice and Metrics scope appeared during Loading. Type
`Unsent fork draft 321` without sending. Select the original preview session
`4359707cf1123cf6be73a58f3239e8af` titled `/server status 5173`.
Both notices disappeared during Loading and the composer was empty.
Return to the fork and verify exact draft equality, clear the test draft,
switch back and send `/server status 5173` once under Default access.

The preview returned HTTP 200, turns rose from 1,157 to 1,158 and model
requests stayed at 113. A read-only journal query confirmed completed run
`ee9e660d4bbb453ca677008aff1e7b29` belonged to the preview session.
No message payload contained the draft. Preview stop and restart for the
asset refresh were separate completed runs in that same session.

The renderer test injects a delayed catalogue before the matching load
acknowledgement. Before the fix the fork notice stayed visible. Fixing the
notice alone exposed the picker reverting to the fork. Run from the repo root
with the staged UI directory in XMIND_BROWSER_TEST_ASSETS. The first combined
run missed that variable and failed to open index.html. With it set all 913
tests passed. The installed VSIX predates this change.

```sh
node --test Native/tests/application_session_usage.test.mjs extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

## Installed VS Code follow-up

Upgraded the isolated Apple Silicon profile from 0.1.140 to 0.1.141
using the [external package procedure](20261218-installed-metric-filters.md)
at revision 95729681. The previous VSIX remains available for rollback.
The new archive SHA-256 was
`64ae15e5eb8cefa972aff737a39d7f459ad27c317d4cd6493b8bcc6af6f8e172`.
VS Code emitted DEP0169 during installation and listed 0.1.141 afterward.
All 25 installed files verified. Installed media/chat.js matched the live
Edge asset byte for byte. The combined command above passed all 913 tests
with XMIND_TEST_RENDERER_ROOT pointing at the new installation.

Open the installed sidebar against a private snapshot of the same journal
with no inference configured. Verify the external bootstrap reports 0.1.141
and CLI usage reports 1,158 turns and 113 requests for the preview session.
Use the nested intervals.mk fork with two consecutive fork #1 suffixes.
Type Draft322 into Message xMind and confirm the value before switching.
The initial paste did not populate the field, so the check used typed text.
Choose /server status 5173 through Conversation history. During Loading the
composer was empty, the fork notice absent and Send disabled. Return to the
nested fork. The notice and exact draft returned. Clear the field and verify
it is empty before closing the test host. Both live sites still returned
HTTP 200. This checks the actual editor transition and draft restoration.
The previous Edge run covers sending. The normal editor profile was unchanged.

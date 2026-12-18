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

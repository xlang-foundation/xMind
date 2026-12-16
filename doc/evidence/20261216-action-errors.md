# Scoped action failures and preserved questions

The editor and browser now label a rejected submission with its action and the identifying fields the renderer needs. Background refresh failures carry no action. They still display a status message, but they cannot reset unrelated controls in the general error handler. The binding omits credentials, raw form input and remote reply text. This does not change backend permission checks.

- A graph answer stays pending across another snapshot of the same owner, node and checkpoint. Submitting twice or using a detached form is ignored. A matching error releases it.
- A nested plan answer keeps the same form, typed text, open section and focus when the same question is observed again. Submission uses the latest owner revision. Replacing the published question gives it a new form. A stale rejection cannot unlock the replacement.
- Settings, context compaction, remote task actions and resume controls each have separate failure handling. General background errors no longer reset all of them.

## Regression evidence on macOS

Trials 1155 and 1157 reproduced unrelated controls unlocking and the nested form being replaced. Trials 1156 and 1158 passed focused tests. Trial 1159 caught an extension test host missing the new helper and incorrect Send error ordering. The browser now acknowledges the submission before reporting a failure and keeps a subsequent context read separate. Trial 1160 passed 700 tests. Trial 1161 checked nested form reuse and retained focus after refactoring.

Trial 1162 failed 13 connection checks because the test page supplied a partial client export. Trial 1163 passed all 66 connection checks after including the production helper. The renderer checks use fixtures. In particular the local server reported `agent_planning=false` and `graph_tree_human_input=false`. These results do not establish live nested planning on macOS.

Trial 1164 passed all 1,010 browser and editor tests. Trial 1165 verified 25 installed entries in the isolated macOS arm64 package 0.1.108 with SHA-256 `d3ba55b023a91cf3660fa7460c009c4c404c40724ab48cd7646b764ff318daec`.

## Local command smoke check

Trial 1166 used external Edge and the installed editor in the Vue benchmark. Type `/ser`, press Tab and select status, then supply port 5173 and click Send. Selection filled the draft without running it. Run `9d8f8be1afc94848912065a8d15b6435` correctly refused to inspect a server owned by another conversation. The editor showed the failed turn in history. Selecting it in the inspector confirmed the same ownership message. The isolated host exited with code 0 after manual quit. The outer launcher returned 1.

Select the conversation that started the preview and submit `/server status 5173` there. Edge run `e36b41bcb4f04c9292b041fc18115cc5` returned HTTP 200 and the loopback link. Both checks restored Send and the journal recorded zero operations and zero model calls for each. The preview body matched the cinema index. The workspace inventory stayed unchanged. This checks local command handling and isolation. It does not exercise a remote provider or a graph submission.

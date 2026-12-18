# Draft revision from an older denied edit

Mac arm64, December 18. External Edge, Default permissions, existing
vue-benchmark. Runtime SHA-256
`122792dec82df2b9912f38c7f8de0cb55b315e728bc6dd4e86236bc788e49b9b`.
After an idle restart the browser served the tested chat.js
`111c3e5efbd5b1c3e8d513a6c42798cb89d3626243d733851c300ea4f6a00287`
and client.js
`c73fe295f7ac7b6a52b19d812801c5c18a47fa6636b62e6dd5af201efccc89f9`.

1. Open Vue session `d315d0b1a75a934ce48ec5eb29021483` (233 messages)
   with an empty composer. Leave Load older messages untouched.
2. In Activity select cancelled run `b72e9ff3269e4a52943608dda97624f7`
   and click Draft revision on the denied replace_file.
3. Check the exact draft against message 2642, which has 139 newer messages.

> Fix the Prettier formatting warning at line 17 of packages/reactivity/src/linkCleanup.ts. Format just that file with the project’s Prettier and verify it passes the formatting check. Keep the logic unchanged.

The text matched, followed by the denial reminder and empty feedback
field. Load older messages remained available. Clicking the button again
kept the draft. Cleared only the exact generated draft without sending.
Operation `d9fecd74a62fc3f7e95fa54049d8cf59` stayed denied and the file
SHA-256 stayed `10cac6d2ddcb2c46f4d4aa3d2c921cd89d1ed9e28e59b17bdf509238938a346a`.
Embedded xlang3 checks showed the same 233 session messages and 1,831
global model starts. The managed cinema preview was restored with 1,593 links.

The initial renderer regression failed because no lookup was issued.
The updated renderer and both hosts passed 891 checks with the following command.

```sh
XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui" node --test extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

Lookup uses one bounded authenticated history page. The selected session,
run, terminal state, original sequence, draft revision and active review
must still agree. Attachments require manual reselection. If the source is
unavailable on that page the user can still load older messages. Installed
VS Code 0.1.138 predates this change. Editor coverage here is automated.

## Installed sidebar and session isolation

Upgraded the isolated Apple Silicon VS Code profile from 0.1.138 to
0.1.139 built from d3458e88. The verifier matched all 25 files against
VSIX SHA-256 `7c81d4ca6a976b12bc448f8f1dda542bb156d4cadef8608b3239960f2c94d8b9`.
The installed client and chat scripts were byte-identical to the Edge
assets above. The editor used its external backend mode and the same
running Mac service. The normal editor profile was untouched.

1. Select the same Vue conversation and cancelled run as above in the
   sidebar. Expand Activity and Tools and changes. Check the operation ID
   and click Draft revision without loading older messages.
2. The resulting draft matched the Edge request, denial notice and feedback
   field. Clicking again reported that the existing draft was kept.
3. Switch to cinema session `3a5b1ac124a80c28d8524d0836cab598` and
   confirm the composer is empty. Return to Vue. The original draft was
   present despite the run picker returning to the latest failure.
4. Clear the generated text and restore cinema. The composer was empty
   and run `80e1fe6ffdf748598569da35cf09c056` remained completed.

Before and after, the journal contained 2,039 runs, 1,182 operations,
1,831 model starts and 233 messages in the Vue session. The operation
stayed denied and the TypeScript file retained the hash above.

The live switch tested a restored draft. For an in-flight lookup, the
host fixtures held the page response until after switching sessions,
including a return to the original session and run. No old result reached
the composer. The browser controller fixture also checked that the new
transcript retained only its current page. All 894 checks passed using
the earlier command with the installed renderer selected first.

```sh
export XMIND_TEST_RENDERER_ROOT="$PWD/.agentflow/macos-web-capability/editor-extensions/agentflow-local.agentflow-0.1.139"
```

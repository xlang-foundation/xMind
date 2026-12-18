# Installed session filters on Apple Silicon

Tested ef2ebe71 in the existing Vue benchmark on macOS. This extends the
[Edge long-session check](20261218-long-session-metrics.md) with the installed
external-runtime extension in an isolated VS Code profile. The regular editor
profile was untouched.

## Reproduction

Use the [external installation procedure](20261215-installed-external-vsix.md).
Set `d` to the absolute existing benchmark harness directory and `code` to
the VS Code CLI. Verify the previous package before upgrading. Keep its archive.
Run from the repository root.

```sh
(cd extensions/vscode && npm test)
vsix="$d/xmind-0.1.140-darwin-arm64.vsix"
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" 0.1.140
"$code" --user-data-dir "$d/editor-profile" --extensions-dir "$d/editor-extensions" --install-extension "$vsix"
"$code" --user-data-dir "$d/editor-profile" --extensions-dir "$d/editor-extensions" --list-extensions --show-versions
export XMIND_TEST_RENDERER_ROOT="$d/editor-extensions/agentflow-local.agentflow-0.1.140"
node extensions/vscode/scripts/verify-installed-client.mjs "$vsix" 66216d12da3fa52f78f000d4dcdb128b3b2b79f42abe022acb42b59d6806f73c "$XMIND_TEST_RENDERER_ROOT"
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test Native/tests/application_session_usage.test.mjs extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

The hash identifies the tested archive. Record a fresh digest for a new build.
The previous 0.1.139 archive had SHA-256
`7c81d4ca6a976b12bc448f8f1dda542bb156d4cadef8608b3239960f2c94d8b9`.
Both installations passed all 25 file checks. VS Code listed only 0.1.140
after upgrade and emitted a DEP0169 warning. The extension suite passed 821
tests. The overlapping combined suite passed 912 with the installed renderer.
Other tests also exercise source modules.

## Live and snapshot checks

In Edge stop the owned preview while idle, restart the local runtime and
connect the installed sidebar using the one-use bootstrap. The restart
preserved 2,203 runs, 9,142 messages, 126,698 events and 1,267 operations.
Runtime SHA-256 was
`aef868302b5566f91a0e9a44b763059662ddf7025c12b0cf81459d5fcf3d7a2b`.
Start the cinema preview again in Edge under Default access. Run
`98643a32201f4dcea156af7cd629f7a9` returned HTTP 200. The page displayed
1,593 records. Both local sites returned HTTP 200 after the editor exited.

Switch from the C++ fork to session `4359707cf1123cf6be73a58f3239e8af`
and open Metrics. Edge and the installed sidebar showed 1,155 turns and
at least 508,084 tokens. The sidebar displayed 50 turns with 1,105 remaining.
Select Failed and compare every displayed turn number with CLI usage.
The first editor observation timed out after this step. Reopen the same
installed client against a private journal snapshot with no provider keys
for Cancelled, With retries and Longest recorded wait. All three lists
matched CLI records in descending order.

| Filter | Turn numbers |
| --- | --- |
| Failed (24) | 1022,942,736,704,699,662,655,654,651,648,643,642,559,558,131,128,119,98,94,68,66,59,58,35 |
| Cancelled (11) | 125,82,67,54,51,47,43,41,39,38,37 |
| With retries (17) | 662,655,654,651,648,644,643,131,128,101,98,94,77,72,67,59,58 |

Longest recorded wait cleared the retry filter and focused request 2 of
turn 1,027 with time to first token of 139.6 seconds. CLI reported 18 retries
across 17 turns. Of 113 requests, 110 reported usage. Recorded totals were
497,150 input and 10,934 output with partial cache data of 33,688 tokens.
These checks used historical requests. Fresh inference, bundled distribution
and Linux and Windows installs remain outside this check.

# Send and Queue after undo on macOS

Before the fix, editing a prompt and restoring its exact text cleared an
unconfirmed submission ID. The connection tests reproduced Send replacing
Check run and Check queue after session expiry. During an outstanding POST,
the same edit sequence also left reload recovery empty with and without an
attached file. No duplicate model call was needed to expose the unsafe path.

The shared renderer now retains the last unresolved ID for its original
draft and selects it only for matching text. A new submission supersedes
that lookup. A changed draft stays editable. An acknowledgement still
uses the revision to avoid clearing newer work.

Run from the repository root with browser assets matching the current build.

```sh
XMIND_BROWSER_TEST_ASSETS=.agentflow/macos-web-capability/ui node --test views/browser/tests/connection.test.cjs extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
```

403 tests passed. The connection fixtures simulate dropped admissions and
authentication expiry. They check the original ID, exactly one POST, a
read-only lookup and reload with original file references. The renderer
tests also cover editing before the lost acknowledgement arrives, undo,
and typing a different draft before the lookup succeeds.

External Edge loaded the updated local service on port 52337 after an
idle restart. Served chat.js SHA-256
`c1ce4cb32c73ef5fdd8246a3f7d1f3a1708c99fedb488ae5ae0b37bc8ecc6c6c`.
Default permissions. The existing cinema session accepted one local
/server start on 5173. Run `ca6d345aeb5446e4b02387f34a53ddfe`,
operation `361c57be55e79a72c2e7904520ce5982`. Edge showed HTTP 200
and zero model requests. The served index matched cinema/index.html
byte for byte. The prior C++ session retained turn eight with four requests
and 16,338 tokens. Live Edge did not inject the dropped acknowledgement.
Installed VS Code and other operating systems remain unverified for this fix.

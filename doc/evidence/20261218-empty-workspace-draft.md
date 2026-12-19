# First draft across a restart · R2 · 2026-12-18

The original interactive Edge test lost an unsent draft after a restart in
xlang3 with no sessions. The browser required a session ID to transfer any
draft. The new regression failed before the fix because no entry was saved.

## Reproduction and result

On macOS 26.7.3 arm64, run the loopback web host with the existing
vue-benchmark/xlang3 root, a fresh private SQLite file, approved edits
and commands, and current browser assets. Use the same port and database
after restart. Leave the provider unconfigured for this test.

1. Open /ui/ in installed Microsoft Edge 159.0.4402.55 (headless via
   playwright-core). Wait for No sessions yet. Type
   “Inspect only the xlang3 CMake configuration.” Leave it unsent.
2. Terminate the isolated server, wait for exit, start it again and reload
   the same tab. The composer restored the exact text.
3. Clear the text and reload again. The composer stayed empty. No POST to
   the sessions or runs endpoints occurred. Before and after, SQLite
   returned zero for both counts. No model calls or project edits occurred.

The regression also checks that a different workspace, an existing session
and interrupted admission records cannot acquire this text. A session that
appears after restoration gets a separate composer. The normal 60-second
reload limit remains in effect. This does not establish recovery after
closing the tab or switching workspaces during active execution.

Native SHA-256 `e74439d8b266c588d158ad182fa54ebd70fd933b6d783cc65b244ff5f8f5fe09`
Served chat.js SHA-256 `bcfd84b4fd15e5a44141bae9a300cff0bf20a88e5706a56b92ffe2eeb4213ef3`

With Node 26.12.0 and XMIND_BROWSER_TEST_ASSETS pointing at the generated
web assets, 599 passed, zero failed.

```sh
node --test views/browser/tests/{classic-script,connection,controller,layout,responsive-layout,stream-deadline}.test.cjs extensions/vscode/tests/renderer.test.js
sqlite3 -readonly "$TEST_DB" 'select count(*) from sessions;select count(*) from runs;'
```

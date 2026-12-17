# Literal prompts in browser and editor clients

Partial R2 and slash discovery coverage on macOS arm64. As in the
[CLI check](20261217-cli-literal-controls.md), type two initial slashes
to send a prompt beginning with one slash. The client keeps the typed
draft for rejection and reload. It uses decoded text for the original
request, receipt comparison and history. Restoring a slash-prefixed
message for editing adds the escape again to avoid invoking a shortcut.
The backend reserves /server, so the escaped command is rejected locally.

## Automated checks

The first three regression cases failed before the change. The browser
never admitted the escaped workspace command as text, the editor never
reached the inbox and the held draft restored /new as an active shortcut.
All five focused tests subsequently passed. The first broader run lacked
the generated UI path and embedded runtime configuration (94 failures).
After configuration 12 connection tests failed because the test page
omitted the shared decoder. Bind the same decoder as the real page and
exercise literal paths through reload with and without file attachments.
The final run passed all 1,103 tests with no skips in 20.67 seconds.

```sh
d="$PWD/.agentflow/macos-web-capability"
src="$d/.native-source-179"
export XMIND_BROWSER_TEST_RUNTIME="$d/Portable xMind"
export XMIND_BROWSER_TEST_HOST="$src/build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_ASSETS="$src/ui"
node views/browser/build.mjs "$src/ui"
node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
node views/browser/tests/reconnect-edge.mjs --literal-slash
```

## External Edge with interrupted responses

The last command serves the generated UI on two temporary loopback
origins. The three changed JavaScript assets matched source byte for byte.
In Send, submit `//server stop 5173`. The client kept the draft and
explained the reserved command. No action reached the test peer.

In both Send and Queue enter `//Users/me/目录 with spaces/file.cpp`.
Each peer checked the exact single-slash path before dropping the POST
response. The first receipt read returned HTTP 401. Edge reconnected
and displayed Check run or Check queue. Reload both pages and verify
the original two-slash draft and control. Click each control once. Both
peers returned HTTP 404, leaving the item unconfirmed. Each recorded two
reads of the same ID and exactly one write.

| Case | ID |
| --- | --- |
| Send | 8e72975ffd404b74a99527c446560478 |
| Queue | inbox_5393c763880d4b2c8233c46790f8b2c1 |

The two temporary tabs were closed and the fixture stopped with Ctrl+C.
This exercise used no model and did not modify the running web server.
Editor coverage used the extension host harness. Installed extension,
live provider and other platform verification remain open for this change.

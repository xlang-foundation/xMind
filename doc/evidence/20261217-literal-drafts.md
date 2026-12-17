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

## Live client upgrade and multi-turn check

After the simulation, install from f87ae5b1 in the [isolated editor
setup](20261217-history-concurrency.md). Keep the prior 0.1.124 VSIX.
Build the external extension with
`node extensions/vscode/scripts/package-external.mjs darwin-arm64 OUTPUT.vsix 0.1.125`.
SHA-256 b71fdd6b7219d003506b6d8b3f165113ea80b891ba391a39ecb7009366cc2646.
The installer emitted DEP0169. All 25 files matched the archive before
and after the 276 installed renderer and history checks. The editor driver
reported the installed external 0.1.125 in the existing benchmark. This
uses in-memory editor secrets and a test profile with workspace trust off.

Stop only the owned cinema preview via Edge. Verify the launchd process
identity, no active runs, pending effects or queued inputs and retain the
old binary, three changed UI assets and a checked SQLite backup. Install
the [f2065d62 binary](20261217-cli-literal-controls.md), replace browser.js,
client.js and chat.js and restart the same job. HTTP served all three
files byte for byte. EXCEPT from backup against current rows returned
no changed or missing entries across 1,697 runs, 7,628 messages, 102,742
events, 921 operations and 110 inbox entries. Edge restored the approved
preview with 1,593 entries. In a new conversation Send rejected
`//server stop 5173` and retained the draft. Reloading the preview
confirmed that it still served 1,593 records.

Use Default permissions, vue-benchmark and CantorServe gpt-oss-120b-4080x2.
The following turns share session 1f19fa8a610f0479616d64377fbac87a.

1. In Edge send “//new is a literal URL path in my app. Write a short
   JavaScript function in your reply that matches this path exactly and
   ignores query strings. No tools or file changes.” Both clients showed
   a single leading slash. Run ae09008752664ca1be4e81278f30b7a6.
2. While streaming, queue “//cancel is another literal route. Give me a
   compact test table covering both routes, query strings and near misses.
   No tools.” in VS Code. Both clients showed one queued item with
   `/cancel`. Entry inbox_61e3ce40859cdef783b662babc86d3c4 started
   d8084bd072a5d4e3a63dd9ceda90246b at 103134 after 103133.
3. In Edge queue “For my router, match raw paths only. Return a single
   JavaScript function route(input) that returns "new", "cancel", or null.
   Ignore query strings and fragments. Reject absolute URLs, dot segments,
   missing leading slashes and non-strings. No tools.” Entry
   inbox_98f7e54fec3e4fe88c8e717bc51a67ad started
   9ad469e26df684971badec6eeea3fe0b at 103603 after 103602.
   Both clients showed 3,382 tokens after turn three, including after
   reloading Edge.
4. From the idle editor send “The router failed on /new?next=https://example.org/new
   and /cancel#/../. These should return "new" and "cancel" respectively.
   Fix it while preserving the earlier requirements. Reply with just the
   corrected route(input) function in a JavaScript code block. No tools.”
   Edge followed 517ea5ed625b4fb9a28b3b9339eeccf0 automatically.
   It completed at 104488. Both clients displayed stream comments while
   waiting, then writing progress and final totals.

| Usage event | Input | Output | Cached | Model ms |
| --- | ---: | ---: | ---: | ---: |
| 103128 | 192 | 414 | 0 | 61,565 |
| 103597 | 607 | 471 | 0 | 72,132 |
| 104157 | 1,137 | 561 | 0 | 81,665 |
| 104483 | 1,761 | 510 | 0 | 94,001 |

Both clients matched all four receipts with 3,697 input, 1,956 output,
5,653 total tokens, zero cache, 309.4 s model time, zero failures,
retries and cancellations. The session had no operations. The editor
reported a marketplace receipt error, so this does not qualify MCP.
After closing the test window the extension host exited 0 and the
development launcher returned 1. The installed files still matched.

## Independent code checks

Read the saved assistant messages without resubmitting. Inspect the
JavaScript before running it. Message 7632 passed five positive and
twelve negative URL checks, but returned true on bare `new`, contradicting
row 15 of the 16 cases in message 7634. For raw paths, extract the first
JavaScript block from each of 7636 and 7638 without edits. Run only the
reviewed blocks under Node with --permission, in an empty VM context.
Block SHA-256 values including the last newline were
d273fdf3e69fe1c3459f1f88346ef18131caed8bce1a9b0101237b268e127a1e and
ac97c1d0a45faba502837cc2493b94ef6d7c35045aef87d49853d8df3169fce9.
For each exported function use the same cases.

```js
for (const p of ["new", "cancel"]) {
  for (const suffix of ["", "?", "?k=x/y#x", "#", "?#", "?url=/cancel",
      "?next=https://example.org/new", "#/../", "?dot=/./", "#/new?x", "?q=a\nb"])
    assert.equal(route("/" + p + suffix), p)
  for (const value of [p, "//"+p, "/./"+p, "/x/../"+p, "https://example.org/"+p,
      "/"+p+"/", "/"+p+"/x", "/"+p+"er", "/"+p.toUpperCase(), "/"+p+"\n", "/"+p+"%2F"])
    assert.equal(route(value), null)
}
for (const value of ["", "/", "/x?to=/new", undefined, null, false, 42, {}, ["/new"], new String("/new")])
  assert.equal(route(value), null)
```

The first raw-path version failed six cases by applying URL and dot
segment checks to query and fragment data. The assisted fourth turn
passed all 54, including the unseen `?dot=/./` case. This is an
independently checked reply, not an autonomous workspace repair.

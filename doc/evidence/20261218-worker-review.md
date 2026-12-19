# Worker cancellation and Vue approval on macOS

Tested on Apple silicon with CantorServe gpt-oss-120b-4080x2. The worker
test and the external Edge test used different builds. The web server did
not include the subsequent change to repeated worker prompts.

## Failure and recovery

A module that appended a marker on import and lacked the requested
function wrote eight markers during a single startup failure. The worker
contract now requires exactly one. Launching the worker can have effects
even before its callable returns.

In two early live pairs, the first cancellation worked. The next identical
request ended with provider_incomplete_action before dispatch
(96dd199313d0b7f9d59693471bc0db4b and cf4bf4c97efc822c50133f84556cc3ee).
For a single explicitly selected xlang tool the provider now sees one copy
of consecutive identical unanswered requests and a warning about unknown
effects. The stored conversation remains intact. Different requests and
intervening receipts survive. The first regression test incorrectly assumed
distinct user messages had no status separator. The corrected test checks
both prompts and the intervening assistant status.

Run from an existing private build directory with the configured credential
file and an authorized benchmark database. The test uses a private SQLite
snapshot, a synthetic callable and real model requests.

```sh
node "$root/Native/tests/posix_xlang_live.mjs" "$PWD/xmind" "$sdk" "$d/ui" "$root/views/browser" "$w" "$db" --review
```

| Run | Review | Stop acknowledgement | Settled | Cumulative writes | Input / output / cached |
| --- | --- | --- | --- | --- | --- |
| d299cbfbbc0105b5300cb75a63192585 | VS Code client | 8 ms | 1,258 ms | 1 | 507 / 35 / 0 |
| 324c1556934fd4817a2b08d9bfc2ed33 | CLI | 9 ms | 1,242 ms | 2 | 537 / 35 / 0 |

Each invocation received a fresh approval. Stop followed the marker write.
The review preserved failure and added no writes. A client test does not
qualify the installed VS Code extension.

## External Microsoft Edge

In the existing Vue benchmark session, turn 8 ran with default permissions.
Run c51556a651ff4b67a944030e45d4c815 followed an expired approval
(430bee550c0d4593b3dc550765de7760). Review showed a three-line comment
becoming four lines in packages/shared/src/general.ts. After approval,
the file diff confirmed only the comment changed. The saved general.spec.ts
and normalizeProp.spec.ts matched byte for byte. xMind ran no commands.

| Expanded request | Input | Output | Cached | Total |
| --- | ---: | ---: | ---: | ---: |
| Tool | 4,572 | 401 | 0 | 4,973 |
| Reply | 3,886 | 70 | 0 | 3,956 |
| Turn | 8,458 | 471 | 0 | 8,929 |

The expanded turn took 357.3 s including approval, with 193.6 s of model
time. Both model.usage events explicitly reported zero cached tokens.
The UI showed lower bounds while waiting for the second reply.

The managed preview on port 5173 returned 1,593 entries. Searching for
Zhang Ziyi showed one female entry and clearing the filter restored the list.
This checks filtering only. Individual identities and sources remain unaudited.

## Build scope

The web executable SHA-256 was
`78259528407248325d5d2060f93f55c8c9ce5b244209fab7ff37d1b779ec4d46`.
The subsequent Mac test executable SHA-256 was
`3792903e54f62a01939c05fd45d58e8a6afc9b5fa1cc01d2232028a1861c4f39`.
The isolated build included the existing local persistence import-root
check and its test. It excluded concurrent build, backend, MCP, runner
and process executor edits. This is candidate evidence only.

The local renderer and controller run passed 461 tests
(`node --test extensions/vscode/tests/renderer.test.js views/browser/tests/controller.test.cjs`).
The MCP recovery contract passed nine cases across direct, chat and client access.
The initial assertion error affected eight native cases sharing the same
test executable. See suite369.log for that attempt and suite370.log for
the rerun in the existing macos-web-capability directory.

# CantorServe stream recovery and Edge Send on macOS

The existing Vue benchmark used Default access, CantorServe gpt-oss-120b-4080x2 and session `4359707cf1123cf6be73a58f3239e8af`. This extends the [pre-HTTP test](20261215-model-interruption.md) to a real HTTP 200 stream. The CLI observed the Edge turn. A separate [Node application scenario](20261215-edge-node-cli.md) covers submission from a parent.

## Reproduce with a fresh turn on a dedicated test server

Stop its managed preview and check that all sessions are idle. In Edge submit once

> Explain how to test a C++ function that measures the union of half-open integer intervals. Give ten concrete edge cases with expected lengths and explain what each catches. Answer from the conversation only. Do not use tools, edit files or run commands.

Checkpoint the sequence after four text fragments. Confirm this is the only active run and there are no tool operations or child processes. Interrupt the test server and relaunch with the same state and the recovery fix from 0484dedf. Resolve the new API port. With local authorization in the environment run

```sh
xmind --port "$port" watch "$run" --after "$cursor" --jsonl --diagnostics
```

Run `8e991a6046f04b4e869ad24c0f0ed863` had one started attempt `ed82b4b568dfdd3385b0f31ef723e791`. After 31403 the CLI returned seven more fragments through 31410, then the interruption at 31411 and run.failed at 31412. Both reported server_restart. Exit 1 was expected. Full replay matched persisted sequences and the terminal cursor returned no further events. No tool ran. Edge reconnected and showed the failure. After reloading the updated assets, the expanded request showed Interrupted and unknown usage. Provider billing cannot be inferred.

Recovery executable SHA-256 was `6aae8f1c156e28768e925c60f5d3875e4e2cfd3d510c3e37ea11b9be52f3f514`. The previous executable was retained locally.

## Follow-up and Send regression

After restoring the preview through command review, ask for the union length of [1,5), [3,7) and [10,12). The first accessible Send lookup timed out before dispatch. The draft remained intact. Edge exposed Queue while both visible text and aria-label said Send. Clicking the existing control submitted one turn, `4376c51f443d42a292ffd29c00d0cf0f`. It answered 8 in 89.1 seconds with 4,948 input, 82 output and 0 cached tokens. The compiled intervals_demo independently returned 8 and intervals_test passed 1,005 checks.

The browser now replaces the button when its action changes. After an idle restart to load chat.js SHA-256 `108460f23075e3e4c0c1c326be780ad66de75a61b519401fef57e5ce5b25f5e2`, submit in Edge

```text
/server start 5173 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5173
/server status 5173
```

Review the literal Node command before allowing the first turn. Edge exposed Queue during approval and Send at rest. The second submission used the accessible Send name. Runs `9a56858b764142209b5c164f785cc680` and `2d7ef69760cb487688054bf36b7f5191` completed once each with HTTP 200. The page showed 1,593 entries and stars.json matched disk byte for byte.

## Test scope

The initial renderer fixture omitted same-origin message metadata. The first browser invocation used an absent default assets path. Both failed attempts remain in the local logs. Corrected runs on the working tree passed 625 extension tests and 83 browser tests. Before and after input inventory digests matched for each suite.

| Suite | SHA-256 |
| --- | --- |
| Extension | 9d9d490cdedb7f86251852ea35525d74f8fc486748a96404cfedb97026d607c5 |
| Browser | c0ee739e58725fef530c287c0b673422672424e0380633ecba6b6b44bfe90412 |

```sh
XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui" node --test views/browser/tests/{classic-script,layout,connection}.test.cjs
```

This check covers the Mac working tree. Installed editor recovery during generation and Linux and Windows releases still need independent verification.

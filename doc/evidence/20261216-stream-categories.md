# Provider stream diagnostics on macOS, 2026-12-16

The [queued C++ request](20261216-edge-queue-restart.md) received HTTP 200 and then a generic stream failure. A replay cannot recover a provider code discarded at ingestion. For future responses the parser recognizes [five more exact codes](../native-interactive-cli.md) and emits fixed diagnostics. No change to CantorServe or automated retry policy was made.

## Reproduction

1. Build the native targets including agentflow_model_stream_contract and xmind. Run CTest with `-R '^(model_stream_protocol_contract|native_application_cli_contract)$'` and Node with SQLite and schema validation available. The stream fixture sends a tool delta and then an error. Each recognized code must reject completion, preserve its fixed category and omit provider text. An array and a lookalike string must keep the generic category.
2. Inspect the application's diagnostics-enabled watch replay. The CLI test validates the JSONL against watch-v1.schema.json and checks all five categories. Offline application-store tests preserve the last unfinished public text for these cases and exclude invalid tool calls.
3. Run `node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs` with the local browser fixture configured. The shared renderer verifies each category under both protocol failure reasons and checks inert preview rendering, including tool and attempt mismatch exclusions.
4. After an idle restart, reload the existing Edge session. Select failed run `b23258b726757c9be1cec1532b072c06` and expand Recorded model protocol diagnostic. Edge displayed `chat_stream_error`, 28.30 s, unavailable usage and Edit prompt. Selecting `dc6c6a413eb74a3f8c4511f4305b09fb` removed the alert. The successful retry remained the newest run. The benchmark inventory, C++ source and executable matched their earlier hashes.

The new classifications used synthetic stream errors. Live Edge exercised the original generic failure only. Windows, Linux and the installed VS Code extension require separate verification.

## Local evidence

The final grouped-1247 run passed 21 selected tests in 46.95 s. Session-views-1248 passed 1,013 tests with zero skips. The POSIX session persistence check passed. The managed preview on port 5173 returned the expected index after restart. Native and renderer input manifests matched before and after each test group.

| Item | SHA-256 |
| --- | --- |
| Native input manifest | 7df0acf726ebe8ed94cfa044f688933648f92cbeedcb0e192efca6d66c972f8f |
| Renderer input manifest | 5252fd2cdf39f60159860c169e2580cbc22bbd6ca124f5110c8aaa218875e810 |
| Installed xmind | 624c950d14ac1248e3f0da8c680670bb8f35d3c611140b1a9d20d604e880d96b |
| Served chat.js | 8028ce747d3c134b4e257f10d91dd44752f8f2d9e8e047640307b97ff2d54928 |

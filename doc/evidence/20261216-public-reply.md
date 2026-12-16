# Empty CantorServe replies and usage receipts

The [previous read-only follow-up](20261216-rejected-write.md#read-only-follow-up-on-the-new-build)
reported output tokens on two HTTP 200 responses without usable text. The
old streaming diagnostic recorded whether a non-null content field appeared.
It could not distinguish an empty string from whitespace. The old JSON
fallback had no corresponding field diagnostic.

## Native checks

For a completed text response with finish reason stop, no refusal and no
usable public text, the adapter classifies the content as missing, null,
empty string or whitespace. For a stream this describes the combined delta
content. An initial empty role chunk counts as an empty string even when no
later delta supplies any text. The classification cannot establish the cause
inside a gateway or model. Unknown fields never become executable text.

The loopback peer returned a stream with null content followed by a JSON
document with whitespace. Neither produced a tool call or a completion.
The exchange stopped after two attempts. The peer also supplied a private
marker inside both top-level and nested usage fields. Before filtering, the
marker reached the native event sink. With filtering it was absent from
the received events and the successful text completion's usage. The known
12 input, 4 output and 6 cached token counts survived.

On the configured Mac build with the matching xlang3 SDK, run

```sh
cmake --build "$BUILD" --parallel 4 --target agentflow_model_stream_contract xmind agentflow_repository_contract xmind_requested_source_contract xmind_posix_commands_contract agentflow_chat_provider_contract
ctest --no-tests=error --test-dir "$BUILD" -R '^(model_stream_protocol_contract|native_requested_source_contract|native_edit_skip_replay|native_application_cli_contract|native_posix_commands_contract|native_chat_provider_contract|model_request_contract|native_anthropic_(request|stream|history)_contract|xlang_repository_contract)$' --output-on-failure
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

The native selection passed 11/11 in 42.73 seconds. Browser and extension
source tests passed 987/987 in 51.00 seconds with the native browser fixture
configured. The 24 selected native inputs and 15,946 client inputs matched
their before-run hashes. Installed Mac binary SHA-256 was
`c5cd72f45a01ef46701d55f9d48a77dbc85da43b5650713b5ffb4e428a09866a`.
The managed preview matched its saved index after restart. These runs do
not qualify the Windows or Linux releases or an installed VS Code extension.

## Live follow-up

After installation, Edge run `cbd2d1460a8b429d9f876d7b6538f4b4` completed
in 2m32.9s with two CantorServe requests, 7,572 input tokens, 313 output
tokens and zero reported cached tokens. The earlier failed attempt remained
visible. The replay returned text, so it did not exercise the new empty
reply diagnostic live. Its [source citations](20261216-read-range.md)
failed independent review.

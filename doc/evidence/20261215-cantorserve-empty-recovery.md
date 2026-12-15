# CantorServe empty reply recovery on macOS

On December 15, 2026 the integrated Mac build passed three focused CTest cases. The native chat provider test uses a loopback Node peer, a fixture credential and the internal exchange function. The public retry entry point rejected the fixture endpoint. Production endpoint selection remains unchanged.

The peer returned an empty SSE completion with private extension text and a usage frame. It checked that the second POST preserved the projected request except for disabling streaming and dropping stream options. Each response supplied a correlation ID, 12 input tokens, 4 output tokens and 6 cached tokens. Both receipts reached the event sink. No private marker or action path appeared in public events.

| Second response | Observed result |
| --- | --- |
| Complete read action | One validated read proposal and one completion event |
| Same text with length limit | Incomplete action, no completion event, retry exhausted |
| Same text with content filter | No tool proposal or displayed action text |

The retry policy also rejected cancellation, kept malformed action repair on SSE and returned file continuation to SSE without renewing the repair allowance. These checks exercise the adapter and policy. They do not run tools, verify database persistence, establish live provider behavior or prove CLI and Edge replay.

## Reproduction

Build the existing native targets and run the focused inventory from the configured build tree.

```sh
cmake --build . --target xmind agentflow_chat_provider_contract agentflow_model_stream_contract agentflow_model_request_contract -j4
codesign --verify Native/xmind
ctest -R '^(native_chat_provider_contract|model_stream_protocol_contract|model_request_contract)$' --no-tests=error --output-on-failure
```

Local logs remain in `.agentflow/macos-web-capability`. Trial 278 failed because the peer expected an unprojected prompt. Trial 279 omitted the provider request ID required for a correlated HTTP receipt. Both returned CTest exit 8. Trial 280 supplied distinct fixture IDs and passed all three cases with exit 0. Native sources matched the integrated worktree, including pending browser work. The pre/post input manifest digest was `29cf0f432927e10046acc90f2c2b7c3eecb8c15b4bed8a4462ae8dca6bab2932`. The signed candidate SHA-256 was `13929ec49e0be237600a2fb192d66002a3963c2c13b113ea3d95113fadd0d61b`.

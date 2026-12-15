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

## Application CLI and Edge replay

The Mac backend and CLI now advertise `agent.incomplete_action_retry` under `watch.diagnostic_event_types`. The default projection remains `progress`. The newer CLI checks the backend capability before advertising the additional event. Strict diagnostic clients should update their [schema](../watch-v1.schema.json).

Trials 281 and 282 passed the native POSIX command contract and the application CLI contract with AJV 8.20.0. Trial 282 added replay of older records missing the wire format. The final integrated input digest was `6a50ba33835048eaf9cf7dbd2bf5482f316191d54464ecb0d5f6a57d59d3a234`. The local service now runs the signature-verified candidate `c1c59d72bd4faef4ff95e68c504d587e8044108444fb5c48bd3bf57cb7d37da7`. The existing Cinema preview was stopped and restarted using its own session. Its served HTML matched the workspace file.

The [application contract](../../Native/tests/application_cli_contract.mjs) disconnects a controlled event peer after the retry notice. The first watch exits 5. A fresh watch after sequence 5 receives only the second attempt and completion. Two usage events total 24 input, 8 output and 12 cached. A repeated usage object on the final message is excluded. Replaying the terminal cursor returns no records. Malformed diagnostic fields collapse to progress.

For real history, use the [four saved Edge runs](20261215-slash-discovery.md) in session `8bea448fc495ddee450605b6a24e4ff7`. Run `watch RUN_ID --after 0 --jsonl --diagnostics`, then watch after the retry cursor and again after the terminal cursor. Each process exits 1 for the recorded failure. Reopen the session in Edge, select Metrics and expand turns 1–4.

| Turn | Retry cursor | First input / output | Second input / output | Total input / output |
| --- | ---: | ---: | ---: | ---: |
| 1 | 37924 | 1623 / 58 | 1703 / 55 | 3326 / 113 |
| 2 | 37941 | 1642 / 60 | 1722 / 58 | 3364 / 118 |
| 3 | 37958 | 1688 / 63 | 1768 / 54 | 3456 / 117 |
| 4 | 37974 | 1467 / 59 | 1547 / 53 | 3014 / 112 |

All eight cache counts were reported as zero. Edge showed the same individual values as the CLI and stored events after reload. Each first attempt showed Retried. Each second attempt failed with an incomplete reply. The CLI linked the retry to the first attempt ID, reported empty and omitted the unrecorded format. The resumed suffix matched the original records excluding observation times. Terminal replay returned no rows. The original events and runtime inventory were unchanged. These were historical failures. A successful live CantorServe JSON fallback remains unverified.

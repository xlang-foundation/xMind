# Timeout evidence by model request

## Mac integration setup

Run grouped-1311 passed 22 selected native tests. Session-views-1312 passed 1,016 client tests. Deployment 1313 passed the local profile fixture and restarted the preview. The Mac runtime SHA-256 was `a4697efe20e5e2a2309bf8802b58f7675261c82a8466689da8239c7b45e42d59`. The session usage schema SHA-256 was `6419a3f83306c3a5085ec04a8100a97a4aea505ae61e50ad3aacc5475a02b50e`. Both sets of tests used the integration tree. The native fixtures cover zero first-token latency, impossible latency, absent output, an unrelated attempt ID, legacy continuation and redaction.

## Replaying an older timeout

In external Edge open [trial 1306](20261216-file-timeout-recovery.md), reload and expand turn 1 in Metrics. Run `xmind --port "$PORT" --workspace "$PROJECT" usage cd77006f5889f328a97a92154bebf361 --json` against the same local backend using the normal authenticated CLI. Validate against [the usage schema](../session-usage-v1.schema.json).

Trial 1314 exited 0 and passed schema validation. Edge and CLI agreed on a continued timeout with partial output followed by a failed timeout without output. Request durations were 480,095 and 119,954 ms, with respective deadlines of 480,000 and 119,836 ms. Both were response-body deadlines. The historical events had no first-token measurement. Neither client invented one.

## New Edge trial 1315

Use a fresh vue-benchmark conversation in Default access and [the original request](20261216-crc-timeouts.md). Select each model explicitly, using Edit prompt to restore the unchanged request after a failure. Keep CantorServe as provider.

- qwen3.5-2b-code-32k run `587f3df83d574b33856861dad6721cb7` returned HTTP 503 model_unavailable, request `5b40f9b053d5414faa6d2400ef99f410`.
- qwen3.8-27b-chat-32k run `81eb8729f1ac403e94890ff0be5dc738` returned HTTP 503 model_unavailable, request `3303db0ffcdc4ac88209f8f7f8a00c73`.
- gpt-oss-120b-4080x2 run `c4ae7a5db8a5459fa4a9c354f16459cf` received HTTP 200, request `3e4f52887b9a463ab5d9aeb04ec3f5ac`. First token 37,624 ms, deadline reached at 480,062 ms. The file continuation request `bd798da8feba4495a3a7419c31db15dc` had a deadline of 119,920 ms and failed after 120,029 ms with no output.

Run the same usage command with session `8fca4e2a7fbac4f6da0f0ce020d038c9`. Live and terminal snapshots passed schema validation. Edge showed 37.62s on the continued first request during the second call and after a full reload. The second request had no TTFT. No token counts were available. The CLI showed the same two timeout phases and preserved the distinction between missing and measured first-token latency.

The three turns failed before tool dispatch. No source or executable appeared. The 32,882-entry inventory matched the earlier CRC trials along with the preflight binary, UI and configuration hashes for this build. No compilation, test execution, Windows or Linux qualification is claimed.

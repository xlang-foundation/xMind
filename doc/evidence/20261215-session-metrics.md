# Session accounting in Edge on macOS

## Independent comparison

Open the existing benchmark session `4359707cf1123cf6be73a58f3239e8af` in external Edge. Select Metrics, expand turn 77, reload the page and repeat. The same recorded values appeared both times. These are a snapshot of this session at turn 80.

| Measurement | Edge | Independent journal check |
| --- | --- | --- |
| Turns | 80 | 66 completed, 9 cancelled and 5 failed runs |
| Failed turns | 5 | 5 failed runs |
| Requests | 53 | 53 budget.model_call.started events |
| Retries | 6 | 6 agent.incomplete_action_retry events |
| Input | ≥236,840 | 236,840 reported |
| Output | ≥5,844 | 5,844 reported |
| Total | ≥242,684 | 242,684 reported |
| Cached input | ≥24,918 | 24,918 reported, included in input |

The comparison used independent read-only queries via embedded xlang3, grouping runs by state and events by kind for that session. Only 52 model.usage events were available. Sum prompt_tokens, completion_tokens, total_tokens and prompt_tokens_details.cached_tokens directly for this fixture. Missing usage must never become a measured zero. This comparison covers the local provider receipts, not an external billing statement.

The [live edit](20261215-live-lost-receipt.md) took 5m 0.0s including the approval wait. Model time was 4m 37.5s. For each attempt, compare the model and first-token duration with actual_assistant_json in agent_model_call_reservations. The requested model is taken separately from the public execution budget.

| Request | Outcome | Input | Output | Cached | First token | Model |
| --- | --- | ---: | ---: | ---: | --- | --- |
| 1 | Retried | 4,691 | 287 | 0 | Unavailable | Requested gpt-oss-120b-4080x2 |
| 2 | Completed | 4,784 | 253 | 0 | 71.683s | gpt-oss-120b-4080x2 |
| 3 | Completed | 4,467 | 47 | 0 | 72.353s | gpt-oss-120b-4080x2 |

No assistant receipt exists for the first reply. The display distinguished the requested model from a receipt and showed a dash for missing latency. The second request completed a tool proposal. The third completed the reply. The browser shows rounded seconds.

## Reproduction and scope

Build agentflow_repository_contract and xmind in the existing Mac build and run CTest with the exact filter `^xlang_repository_contract$`. The initial metrics-red run failed with “Expected an active request.” The corrected metrics-1 run passed with matching before and after input inventories and unchanged test binaries. The build retained warnings including duplicate link libraries. The current native binary SHA-256 is `54077443adc7422c9b276b3e8380c5bd9b53a985c6ed2fc538155dc76a6193ff`. The native build used the broader working tree.

The first renderer regression is preserved in metrics-render-red. The [nine focused suites](20261215-send-ownership.md#focused-checks) passed 676 tests with matching input inventories in metrics-clients-1. Another 298 tests used the staged renderer, client, layout and test sources with local dependencies in metrics-index1. These scopes overlap.

Before refreshing the local backend, the original owner stopped the benchmark server through Edge in run `e7fc00bfecab4c08a53b83b444596f06`. Run `a5e52ab328f5440a86e2db6e382c55a0` restored it. Edge showed HTTP 200 and 1,593 rendered entries. This check does not certify child-agent accounting, other operating systems or a clean release package.

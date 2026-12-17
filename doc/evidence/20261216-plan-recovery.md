# Required plan recovery and saved retry details

This continues [the planned-edit trials](20261216-planned-edit-scope.md) on Mac arm64. The original prose-only result from trial 1414 remains a failed task.

## Findings

The first implementation sent a JSON retry for missing plans even on native tool routes. The JSON exchange is specific to the existing CantorServe text-action adapter. Retry selection now checks that adapter, dialect and wire format. Other routes stay on their ordinary transport. The work plan remains pending and offers only update_plan. A second prose-only response cannot satisfy that requirement.

The watch projector previously erased the reason when a missing plan triggered a JSON retry. CLI recovery could lose the association between the rejected attempt and its retry. The watch schema and saved application ledger now recognize this pair. The renderer labels both JSON and streaming retries, and terminal failures distinguish a missing plan from malformed edits. Four action validation codes use fixed labels without raw model content.

## Reproduction and limits

- Trial 1419 failed native_application_cli_contract after the simulated caller disconnected. On reopening the database, the rejected attempt had no retry_reason. The retained log is `.agentflow/macos-web-capability/cli1419.log`.
- Trial 1420 passed 13 native tests after the JSON allowlist fix. Trial 1421 reran all 13 in 47.44 seconds after adding two controlled exchanges to native_chat_provider_contract. The independent Node peer sends prose over SSE, then either a valid update_plan or more prose in JSON. The contract uses the production adapter, retry and plan classes. It checks two calls per scenario, no proposed workspace operations and no inclusion of rejected prose in the retry prompt. This is component integration evidence. It does not run the entire agent or a live provider.
- In native_application_cli_contract the retryDiskPlan case closes and reopens the caller database, verifies the attempt reason and format, resumes at the saved cursor, checks distinct attempt IDs and totals, then reloads offline. The route checks in native_posix_commands_contract use the same model name with a different endpoint to ensure native tools stay on streaming transport.
- Trial 1422 failed the new renderer assertion because it queried numeric table rows for labels rendered in separate request metadata. The corrected test reads both metadata lists. Logs use the prefix `session-views-` in the same local log directory.

Trial 1424 passed 1,019 browser and VS Code tests serially. Trial 1425 passed POSIX model selection, persistence, isolation, conflict, reset and redaction checks and backed up the previous binary and UI assets. The deployed integrated executable SHA-256 was `ed7ae872102eaa517720c6dc8cc34319cb0bc82ecd3ad8656cce7bc94148b01f`. Source and runtime checksums were compared before and after tests. The approved preview restarted and served the same page.

## Real provider and Edge, trial 1426

In Vue session `5be50cb0bab39c6f64bc9974b37dd05e`, turn 19, run `c7802d621bb34cca8e88a4f025bd33a2`, submit the following through Edge using CantorServe gpt-oss-120b-4080x2.

> Plan first. Then read lines 213-232 of packages/shared/__tests__/normalizeProp.spec.ts. Review the new test. Which assertion would fail if normalizeProps returned a shallow copy, and why? Cite the line number. Read only. Do not run commands.

The first stream produced a prose plan. Edge displayed an unfinished reply, then a missing-plan recovery notice. Event 87947 bound the JSON retry to the rejected attempt. Only after the structured plan at 87958 did the runtime read the requested 20 lines at 87960 and advance to report at 87961. There were no operations or other tool calls. The final answer at 87972 correctly identified line 222, `expect(result).toBe(props)`, and explained reference identity. Verified with numbered source lines, the existing file digest and the workspace inventory. No workspace changes occurred.

Reload Edge and expand the turn by clicking its input count. The first request retained “Missing required plan · JSON retry”. CLI session usage matched the restored rows.

| Request | Input | Output | Cache | Model time (ms) |
| --- | ---: | ---: | ---: | ---: |
| Rejected prose | 3541 | 260 | 0 | 102783 |
| Plan | 3628 | 36 | 0 | 60663 |
| Reply | 4293 | 258 | 0 | 108005 |
| Total | 11462 | 554 | 0 | 271451 |

Edge displayed 12,016 total tokens and 4m 31.5s elapsed. The session contained 39 requests with 37 token reports. The other two remain unknown. This real recovery does not establish repeatability, latency suitability, live repeated-prose failure handling or cross-platform parity.

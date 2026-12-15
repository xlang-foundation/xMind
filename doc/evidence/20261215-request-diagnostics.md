# R7 · Request diagnostics in persisted sessions

On macOS arm64, the local integrated build served external Edge at
http://127.0.0.1:52337/ui/ with the existing Vue benchmark workspace.
This check used recorded CantorServe responses. No prompt was resubmitted.
Binary SHA-256 was `d8a29d584b1f3ec4ed960a9629251cef51ab090c2fcf62c0b1cbbce4326b8fc1`.
Served chat.js matched `f9bf09a138df2da8fb0a33ff18d41b4197dfedbe83cb45bc165b686296c0f55f`.
The build included existing local changes.

## Replay in Edge and a parent app

Select Metrics and expand the indicated turn. For each row use the
authenticated local CLI with the same workspace and backend. Run
`watch RUN --after CURSOR --jsonl --diagnostics` with the cursor in
the table, then repeat with the returned event sequence.
Each first watch emitted the failure and exited 1. Every terminal replay
returned no additional events. All records passed the v1 schema validator.

| Session and turn | Run | Cursor | Observed in Edge and matched to CLI |
| --- | --- | ---: | --- |
| Vue refactor 3 | `aeed723709c019266f1543170d16404c` | 20 | HTTP 429 · Quota exhausted |
| Vue refactor 4 | `6f0fbde7348c71aa6cfb3f9d74f78d97` | 27 | HTTP 503 without a recorded cause |
| Repeat xlang3 14 | `ea6d3267a149e52e38f1df498d013f7d` | 14428 | HTTP 503 · Model unavailable |
| Repeat xlang3 31 | `3ef4b7a3160e509d9e8e2fbb0de168aa` | 19745 | HTTP 429 · Rate limited |
| Refactor covered() 3 | `64c533d1e5d1cba2411fa5b5589fc0d3` | 39640 | Request 3, idle limit 60 s, call limit 300 s, no model output |

Both the transcript and the Metrics tab showed the timeout on the third
attempt. The first completed and the second retried. No phase was guessed
for the older timeout. The [transport checks](20261215-provider-wait-phase.md)
cover attribution for current records.

## Usage reconciliation

For session `1e2f123200e24560d26a0db70e805bf1`, count runs and group
events by kind across those run IDs. Count `budget.model_call.started` and
`agent.incomplete_action_retry` separately. Sum only `model.usage` fields
prompt_tokens, completion_tokens, total_tokens and prompt_tokens_details.cached_tokens.

Before and after the restart, the journal had six turns, two failures, 11
requests, two retries and ten usage receipts. Edge showed ≥26,107 input,
≥1,476 output, ≥27,583 total and ≥0 cached. The ten receipts reported
zero cached tokens. One receipt was absent. Edge explicitly identified
10 of 11 requests for the session rate and 2 of 3 for turn 3.

## Focused regression tests

Four CTest contracts passed in the integrated build. Use
`ctest --test-dir "$BUILD" --no-tests=error --output-on-failure -R '^(native_(requested_source|posix_commands|chat_provider)|xlang_repository)_contract$'`.
The Node application CLI contract also passed with AJV. The following
command passed 685 tests with no skips from xMind under zsh.

```sh
XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui" node --test \
  extensions/vscode/tests/{workspace-backend,editor-selection,client,renderer,extension-host}.test.js \
  views/browser/tests/{layout,controller,classic-script}.test.cjs
```

The synthetic tests covered impossible cache counts, mismatched HTTP
codes, unrecognized fields and an intervening tool breaking attribution.
This replay establishes no fresh provider retry, installed editor result
or Linux or Windows qualification.

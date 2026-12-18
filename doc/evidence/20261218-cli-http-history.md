# Session HTTP diagnostics after reconnect

The scoped CLI now optionally includes recorded provider HTTP status,
recognized code and absolute retry time. See the
[application interface](../native-interactive-cli.md) and
[usage schema](../session-usage-v1.schema.json). This extends the
[watch diagnostics](20261218-http-concurrency.md) to applications
that were offline during a failed turn.

## Recorded failures

On macOS ARM64, a private copy of the benchmark ledger contained 29
provider HTTP failures. One belonged to a deleted session. Both CLI
queries for that session returned exit 1 and no usage snapshot. For
each of the other 12 sessions, compare the diagnostic and default
snapshots by run ID against the terminal run.failed record. The 28
matching requests comprised three HTTP 400, five 429, two 501 and
eighteen 503 responses. All status and code pairs matched. No recorded
failures contained retry times. Removing the optional fields yielded
the default report exactly.

The controlled application test injected a 429 concurrency failure
with retry time 1900000000000. Only the final failed request retained
it. Mismatched codes, private text, oversized times and a stale
failure after restart were excluded. The validator rejected a code
with the wrong status and a completed request carrying failure details.
The repository test separately checked persistent retry time projection.
The application tests used read-only CLI calls with no model dispatch.

## Reproduction

Use the isolated native test build and existing dependencies described
in the [Mac checks](20261218-http-concurrency.md). Run from xMind.

```sh
d="$PWD/.agentflow/macos-web-capability"
build="$d/.native-source-179/build"
cmake --build "$build" --target agentflow_repository_contract xmind xmind_cli -j 3
ctest --test-dir "$build" -R '^(xlang_repository_contract|native_(application_cli|http_cli|cli_output)_contract)$' --output-on-failure
node --test Native/tests/application_session_usage.test.mjs
```

All four native checks and seven offline tests passed. Existing compiler
and duplicate library warnings remain. The build excluded unrelated
worktree edits. With an authenticated local runtime serving the idle
[interval session](20261218-interval-recovery.md), use the following.

```sh
w="$d/vue-benchmark"
session=3d0573ef8d9175829290c10f45999d73
"$XMIND" --port "$PORT" --workspace "$w" usage "$session" --limits --timing --diagnostics --json
node Tools/check-session-usage.mjs "$XMIND" "$PORT" "$w" "$session" --outcomes
```

The installed binary served a temporary private snapshot on loopback.
Both commands exited 0. The Node host and CLI agreed. The 46 turns
had 86 requests, 72 sets of dispatch limits and 79 recorded token
totals summing to 378,309. The snapshot was removed after the check.

## Runtime upgrade

| Local executable | SHA-256 |
| --- | --- |
| xmind | f54ad31c0d60f16ddb390ccdb09d76690b2a3805d4a5962ef011474ab3c4b51e |
| xmind_cli | 1b79797e5758f33faa2e193791d29eba6068e321400a76fb69cc7bffa92c2162 |

The owned preview was stopped in Edge. With no active runs, operations
or queued prompts, the backup passed quick_check. The service restart
preserved 2,086 runs, 8,796 messages, 122,636 events and 1,233 operations.
In Edge, opening Metrics and selecting the missing count for turn 29,
request 5 showed HTTP 400, matching CLI replay. Preview approval
`591ac70d47a8f420d4c3887812317381` restored HTTP 200 with 1,593 actors.
This verifies Mac replay. Linux and Windows qualification remain open.

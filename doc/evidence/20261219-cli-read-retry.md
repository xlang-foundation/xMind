# Application watch and Edge after a read timeout

Reopen the two [Vue recovery runs](20261219-chat-reconnect.md) on the
same macOS ARM64 host. Preserve the saved attempts. These checks make
no new inference request. Use Node 26.12.0, the shared renderer from
57d26762, the existing workspace and the isolated incremental build.

## Before

The application store test failed with zero retries instead of one.
The cancelled request showed finished. In a local GET-only fixture
serve the two journals as event pages of at most 32 rows, starting at
sequence zero. Enable diagnostics and validate against watch-v1.
Initial discovery attempts lacked diagnostic capabilities and workspace
metadata. Supply health, workspace identity and authority before replay.

Serving raw events to the CLI exposed event 131572 but the store counted
zero retries. Changing just that row to the actual backend format with
only rejected_attempt and timeout_kind exposed another problem. The CLI
downgraded it to progress because it required fields removed by the
server. Fix both layers. Keep full validation for raw journal records.
Only diagnostic event pages accept the compact retry, with a validated
attempt ID and idle or deadline timer. Ordinary watch remains redacted.

## Reproduce

Use the [application CLI procedure](20261215-command-replay-cli.md).
Copy the changed native header, cli_main.cpp and posix_commands_contract.cpp
into the isolated source mirror. Build xmind and xmind_posix_commands_contract.
Run these checks from the working tree with the existing build and SDK.

```sh
node --test Native/tests/application_session_usage.test.mjs
node Native/tests/application_cli_contract.mjs "$build/Native/xmind" \
  "$sdk/modules" "$sdk/lib/python3.14" "" "" "" "$PWD/extensions/vscode/node_modules/ajv"
ctest --test-dir "$build" --output-on-failure
```

All nine session usage tests and the application CLI contract passed.
The isolated native suite passed all 58 tests in 91.40 s.
The CLI fixture exercises compact, invalid and private fields with
diagnostics enabled and disabled. The store tests split the finish
and retry across a 100-event page boundary, reject foreign, missing
and nonadjacent IDs and retain measured duration on cancellation.

## Real local backend

After verifying the private server was idle, start the rebuilt binary
with SHA-256 `1be754d34d74120d87fabd5e9ca82f117b972c8839e4a625804652485a3ee64c`.
Use a separate in-memory applicationStore with diagnostics enabled,
the benchmark workspace and compiled watch-v1 validator. Use store.attach
with request_id equal to run_id for each saved run in the linked session.
Reopen the store on the same connection and call sessionUsage for the
two IDs. Compare the full report with the controlled compact replay.
They matched exactly. Open the same session in external Edge and expand
turns 29 and 30. Inspection generated zero submission POSTs.

| Turn | CLI exit | Request outcome | Model duration |
| --- | ---: | --- | ---: |
| 29 | 130 | Unconfirmed on cancellation | 2,969 ms |
| 30 | 0 | Retried after read timeout | 300,040 ms |
| 30 | 0 | Finished with reply | 196,946 ms |

One retry, three attempts and one cancellation. Known usage was 1,626
input, 271 output, 0 cached and 1,897 total, all partial. The first
two attempts had no usage. Edge showed unavailable counts on turn 29
and lower bounds on turn 30. Model time summed to 499,955 ms.
This checks the Mac application client and web renderer on saved runs.
Other platforms and the installed editor still need separate verification.

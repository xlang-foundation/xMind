# R7 · Application CLI timing in saved sessions

The macOS arm64 candidate had SHA-256
822d972891ef83a42d31ecbea055e22f0b45d71c2b9f236c283b4d1bc32d38cd.
The isolated build retained the earlier baseline without unrelated local
changes. Stopped the managed preview in Edge, verified the runtime was idle
and backed up the database and prior executable. After restart the backup
passed integrity checking. No previous rows were lost or changed across
1900 runs, 8246 messages, 113550 events, 1089 operations and 123 inbox items.

## Public interface

For an idle session in the Vue benchmark, supply the local token privately
to the process environment. Use the native API port. From the xMind checkout
run the following with the [usage schema](../session-usage-v1.schema.json)
and the installed editor test dependencies.

```sh
"$XMIND" --port "$PORT" --workspace "$PROJECT" capabilities --json
"$XMIND" --port "$PORT" --workspace "$PROJECT" usage "$SESSION" --timing --limits --json
node Tools/check-session-usage.mjs "$XMIND" "$PORT" "$PROJECT" "$SESSION"
```

The caller used readSessionUsage with limits and timing enabled. The
independent check recomputed timing for every turn and session, removed
the optional field and compared with the ordinary report. The previous CLI
(6b5f5871) read the same upgraded server with limits enabled. All three
reports matched the new combined report after stripping timing only.
These are read-only history checks. They did not invoke inference.

| Session | Paired / requests | To first token ms | After first token ms | Longest wait ms | Run prefix and request |
| --- | --- | ---: | ---: | ---: | --- |
| 64592801c6d5fb34f0936bb6e6819b6f | 1 / 2 | 214002 | 2902 | 214002 | 3100de0c #1 |
| 8c280eb36f7a7c03b338f71adf276b97 | 5 / 5 | 148995 | 84157 | 51371 | 67f315c3 #3 |
| 4359707cf1123cf6be73a58f3239e8af | 72 / 107 | 4757089 | 546010 | 123591 | 52e0dc58 #5 |

The first two match the [Edge and installed VS Code checks](20261217-model-time-breakdown.md).
The long snapshot had 964 turns, 104 reported token totals and 25 recorded
dispatch limits. Restarting the cinema preview added one local turn and
zero model requests. Edge then showed 965 turns, 107 requests and 18 retries.
Metrics displayed 79m 17.1s and 9m 6.0s for 72 pairs. Longest recorded wait
focused request 5 of turn 644, showing 2m 3.6s. Edge displayed 1593 records
in the restored preview and the served index matched the benchmark file.

## Automated checks

The application CLI contract passed twice with the schema validator present.
The final CTest run passed all seven in 34.44 seconds.

```sh
ctest --test-dir "$build" -R '^native_(application_cli|cli_plan_review|cli_output|http_cli|cli_vcs_status|cli_vcs_metadata|cli_vcs_diff)_contract$' --output-on-failure
```

Cases include malformed options, omitted timing, empty sessions, combined
flags, missing or impossible measurements, a zero first token, cancellation,
a retry, tied waits and a partial running request. The opt-in report makes
no claim about why a provider took time to respond.

Using the [Zig setup](20261217-cross-transport.md), compiled cli_main.cpp
and xmind_main.cpp for x86_64-windows-gnu, x86_64-linux-gnu.2.35 and
aarch64-linux-gnu.2.35 with the common flags plus
`-g0 -INative/third_party/cpp-httplib -I../xlang3/sdk -DXMIND_UNIFIED_EXECUTABLE`.
The first Windows entry-point attempt omitted the SDK include and failed.
The corrected build produced six objects. LLVM confirmed the COFF and ELF
architectures. The Mac file utility flagged high ELF section counts, which
LLVM read as 33779 and 33665. Existing u8path deprecation warnings remain.
These checks do not establish native Windows or Linux execution.

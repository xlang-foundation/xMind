# Network idle recovery on Mac and Linux ARM64

External Edge on macOS submitted the [Vue configuration question](20261219-linux-timeout.md#reproduction)
once per backend using Default access and CantorServe gpt-oss-120b-4080x2.
A local relay withheld inbound data and connection closure for one
provider connection after the file read and HTTP 200. Both clients used
their actual network timers. No provider outage was observed or required.
The relay forwarded encrypted data without inspecting it. It selected
the connection using the read-only xMind event journal.

| Observation | [Linux guest](20261219-linux-stall.receipts) | [Mac owner](20261219-mac-stall.receipts) |
| --- | ---: | ---: |
| Idle limit | 60 s | 60 s |
| Stalled request from dispatch | 60.852 s | 60.701 s |
| First request input / output | 652 / 43 | 652 / 43 |
| Recovered answer input / output | 760 / 58 | 766 / 58 |
| Total tokens shown in Edge | ≥1513 | ≥1519 |
| Turn time in SQLite | 101.049 s | 101.719 s |

The relay's client-close interval starts at the first withheld frame.
The Mac recorded 49.987 s from that frame and Linux recorded 60.012 s.
These intervals exclude the wait before a frame arrives. The idle timer
runs from activity received by the client.

Edge reported no update for 57 seconds on Linux and displayed the
60-second idle limit on Mac. Stop remained available. Both expanded
request tables showed a retried second request with missing usage and
first-token time. Each final summary showed lower bounds and survived
reload. Both replies correctly quoted es2016 and esnext. The audit
confirmed a single read, no operations, one silent response-body idle
timeout and a single retry. The read digest matched the Mac source.
Both temporary keys were verified revoked before shutdown.

## Repeat

Follow the [Linux Vue setup](20261219-linux-vue-live.md#reproduction)
with --stall. This mode uses the normal Linux binary, SHA-256
`77811633500e8d0549ab3538fd4c4c2b1e009f7f3450a86e4ea0a4585e21e5cb`.
The guest and input checks passed. The routine Linux relay helper was
renamed to provider-stall.mjs after this run for reuse on Mac.

For Mac use the trusted completed Ninja build with Native/src in its
parent. Stop the Linux fixture first. Set d to the private benchmark
directory, sdk to the runtime bin directory and w to the Vue repository.

```sh
zsh Tools/build-mac-stall.zsh "$build"
unset XMIND_API_KEY XMIND_MCP_CONFIG
node Tools/check-mac-stall.mjs "$build/Native/xmind-stall-only" "$sdk" \
  "$d/ui" "$PWD/views/browser" "$w" "$d"
```

This test-only Mac executable adds CURLOPT_CONNECT_TO for the fixed
CantorServe host to relay port 56387. It preserves certificate checks.
Never distribute it. Its SHA-256 was
`1c4dc36f3375d2c7a3e92fdf95bbc30a15864ed61a346dc0365938e7ba538639`.
The installed service on 56384 remained separate. The first read-only
launch omitted --web-provider-base and showed a disabled OpenAI selector.
It stopped before credential setup. The original harness then passed the explicit
CantorServe URL. The [read-only startup fix](20261219-readonly-provider.md)
subsequently removed the need for this override.

Open http://127.0.0.1:56385/ui/ in Edge, configure a temporary key, submit
the same prompt and inspect the expanded metrics. Reload to verify the
answer, revoke the key, close the test tab and interrupt the harness.
Require MAC STALL PASS. The isolated owner deletes its temporary key file
on normal shutdown and preserves the benchmark journal.

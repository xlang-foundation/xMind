# Stop, reload and change the request in Edge

Use the [live read setup](20261219-live-file-read.md), same isolated
Mac host, Vue checkout, headless Edge 159.0.4402.55, session
`0e1d8473576691509d51d2573006e0a0`, Default permissions and CantorServe
gpt-oss-120b-4080x2. Recorded budgets were 600 s per run, 480 s per
call, 300 s to first output and 60 s idle. This recovery exercise
is separate from the 30-minute Vue build attempts.

> Read packages/shared/src/codeframe.ts and explain how generateCodeFrame works, including its handling of line endings. No changes or commands.

Run `6b28a4a14ff441bab5cc2c8b1db73446` read lines 1–64 at event
131531. After the label appeared and the model request started, click
Stop. Edge observed cancelled status, a hidden receipt and Send in
303 ms including automation. Cancellation was recorded at 131538.
Reload restored that exact cancelled selection. Expand turn 29.
One 2.97 s provider attempt showed Unconfirmed with unavailable token
counts. No usage event was received. Turn duration was 3.05 s.

> Read packages/shared/src/codeframe.ts again. Instead of the walkthrough, give just the context range, the default end offset and the exact line-splitting expression. No changes or commands.

Run `f59b7ccacfb74ac6b48cb0fb99319bd9` read the file at 131542.
Reload immediately after seeing the receipt. The label was empty during
initial selection, then visible on fresh connection and reload 12 and
14 seconds after submission. Both reads matched independent SHA-256
`bd00f1cee2dec77d186e4f678635141c03ae924b24d9ed0da03b762887e8be9b`.

## Timing regression

At 10:01:25 UTC a fresh Edge context showed “Elapsed 81s · Last update
2s ago” while waiting for the first token. The last timestamp was local
replay time. The renderer test reproduced this with an 81 s wait and
1 s since replay. A bound model attempt now supplies the elapsed wait
for both streaming and complete replies, without interpreting a provider
heartbeat as output or deciding a timeout in the UI.

The first revision changed a pre-header traffic label. Preserve its
silence measurement. Run the same suites as the live read check,
including the new case. All 651 passed with no skips in 20.17 s.
In a separate Edge window override only /ui/chat.js with the revised
asset while the same backend request is still waiting. At 10:02:22–25 UTC
the first-token wait advanced from 138 to 139 to 140 seconds. These
measurements used the live backend with a local script override.

## First-output deadline and bounded retry

No model output arrived before the first-output deadline. Provider
signals continued until 131570. Event 131572 recorded a response-body
deadline after 300,040 ms with received_output false. Event 131575
limited the second attempt to 299,903 ms, equal to the remaining run
budget. In a fresh unmodified Edge context, expanding turn 30 showed
the first request retried, tools disabled and partial model time.
With the revised renderer in another context the same live turn showed
337 s elapsed, request 2, retry from saved file read, tools disabled and
37 s pending on the second attempt. No additional user Send was needed.

The isolated native CTest selection passed 5/5 in 8.08 s.

```sh
ctest --test-dir "$build" --output-on-failure -R 'native_web_stream_contract|native_chat_provider_contract|model_stream_protocol_contract|native_provider_history_bridge_contract|native_xlang3_shared_memory_worker_contract'
```

## Completed recovery

Event 131766 returned range 2, default end source.length and
`source.split(/(\r?\n)/)`, matching lines 1, 6 and 18 independently.
Completion followed at 131767. The second attempt took 196,946 ms,
including 158,639 ms to first token. Usage event 131762 recorded
1,626 input, 271 output and 0 cached. The two submissions produced
exactly two runs and two completed file reads across the cancelled and
completed turns. The retry added no tool call. The Vue diff digest
remained identical to the live read baseline. Send returned and the
file label cleared.

After confirming no active work, restart the isolated host. The served
chat.js SHA-256 matched the revised file
`47cba6e810a885a495c1678ad8885f8ac8569a5534860a011316da503a5c78b9`.
Open Edge without overrides and expand both turns. Turn 30 retained
8m 17.0s elapsed and two requests. Totals showed ≥1,626 input, ≥271
output and ≥0 cached, with cache rate based on one of two requests.
Inspection issued zero additional submissions. This proves bounded
recovery for a read-only turn. It leaves latency, recovery after
mutations and the full per-platform qualification open.

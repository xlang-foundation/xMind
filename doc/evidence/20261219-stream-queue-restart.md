# Restart during a partial answer with a dependent prompt

Use the [Mac and Linux inbox suite](20261219-failed-queue.md) and
[usage fixtures](20261219-usage-failure-audit.md). The native case
writes a started attempt and two text fragments to the real xlang3
SQLite journal. It records a cursor after the first fragment, queues
a dependent prompt and closes the owner without settling the attempt.

After reopening, the only new events from that cursor were the second
fragment, the original attempt's interruption and the terminal failure.
Both recovery events identified server_restart. History contained only
the user's message. No operation ran. The request retained the 60 second
idle limit and lacked token counts, first token time and model duration.
The pending prompt stayed held. Reopening again produced no more events
or metric changes. A fresh question waited behind the held prompt.
Cancelling the dependent prompt admitted only the fresh question once.

This exercises journal recovery with synthetic fragments and a counting
executor. It does not exercise a live network restart or verify the
fresh answer. See the earlier [live Mac interruption](20261215-live-model-interruption.md).

## Receipts

- macOS 26.7.3 arm64 passed 60/60 native tests in 43.20 seconds,
  including native_session_inbox_contract in 6.77 seconds. All five
  independent usage tests passed.
- Linux 6.12.115-0-virt aarch64 passed seven scenarios including
  session_inbox and usage_ledger. Local prefix journal-20261220T050717Z-80925,
  archive SHA-256
  `54a0f66cac31c01150f02513e940a45373699069b71a0abfce8991aa4d506275`.
- Replay each interrupted run separately from the Mac Vue benchmark.
  Select the run and its status clock, retain event kinds and sequences,
  attempt IDs, restart reason, start flag, timing and usage fields in a
  temporary single-run journal. Run the ledger on that session. The
  three run prefixes 8e991a6046f04, app_e687b03fa and app_9d5bce93d
  had wall durations of 77,061, 55,982 and 60,314 ms respectively.
  Each had exactly one interrupted request and unknown model duration,
  first token latency, input, output and cache. No private text was
  copied. These are historical observations, not fresh provider calls.

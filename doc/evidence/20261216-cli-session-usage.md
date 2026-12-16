# Session usage from the Mac CLI

On December 16, 2026 the previous local binary rejected the usage command as unknown. Trial 1111 passed 16 selected native checks. Trial 1112 repeated them with terminal and pipe coverage. Trial 1113 passed all 1,000 extension and browser tests. Trial 1114 passed POSIX model persistence, isolation, conflict, reset and redaction checks, then restored the managed preview and owner. The integrated Apple Silicon binary had SHA-256 `aa6bdbc0b6ded9134eb077d35c6e8ac4d4c73b3a7cfbeca04b754e1c205fc41a`.

## Reproduction

Use the [attached CLI](../native-interactive-cli.md#read-session-usage-without-replaying-chat), the existing Vue workspace and the owner token in the child environment. Set SESSION to `d315d0b1a75a934ce48ec5eb29021483` for this machine. Use a fresh current comparison if more turns have been submitted.

```sh
node Tools/check-session-usage.mjs "$PROGRAM" "$PORT" "$PROJECT" "$SESSION"
```

The checker validated the versioned schema and independently summed request rows and coverage. Event count and high-water mark stayed at 76,260, run count stayed at 1,074 and operation count stayed at 547 across lookup. Inputs matched before and after. A separate check compared the piped chat `/usage` record with the direct snapshot and verified terminal formatting. Missing session, invalid token, foreign directory and malformed session ID returned 1, 3, 3 and 2 respectively with zero stdout bytes.

The [independent journal query](20261216-editor-session-usage.md) through event 76244 agreed with the CLI and the reloaded Edge Metrics tab. There were 72 turns, 109 requests, 20 failed turns, 6 cancellations and 18 retries. Of those requests, 105 supplied usage. Reported input was 380,956, output 14,535, total 395,491 and cache 0. All four token sums were partial. Wall time was 8,431,735 ms across 72 turns. Model time was at least 7,721,676 ms across 108 reported durations.

The [last Vitest turn](20261216-vue-command-followup.md) had three requests. Edge and CLI showed the following rows.

| Request | Input | Output | Cache | Model ms |
| --- | ---: | ---: | ---: | ---: |
| Retried empty stream | 4,363 | 65 | 0 | 72,834 |
| Command proposal | 4,395 | 63 | 0 | 70,948 |
| Final answer | 4,556 | 56 | 0 | 72,151 |

The last request reported 72,148 ms to first token. The other two lacked first-token measurements. The turn total was 13,498 tokens over 231,551 ms including approval. This run used the Mac integrated checkout. Windows, Linux and signed release packages require separate checks.

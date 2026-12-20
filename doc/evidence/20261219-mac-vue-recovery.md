# Mac Edge recovery with a queued requirement change

On December 19 Pacific, external Microsoft Edge connected to the
existing native Mac server at 127.0.0.1 port 56384, PID 27324.
The running executable had inode 35186474. The rebuilt file on disk
had inode 35232797. This observation applies to the running server.
The benchmark HEAD was 50aaa3c75d4caed0a73b85e870ed907a76f9ec44,
with prior work retained. The root tsconfig.json matched HEAD.

## Repeat in a fresh conversation

Use the vue-benchmark workspace, CantorServe gpt-oss-120b-4080x2
and Default permissions. The three literal messages are in
[the read-only checker](../../Tools/check-vue-recovery.mjs).

1. Send the first message. During inference enter the second as a
   draft and reload Edge. Check the exact draft and the run ID in Stop.
2. Stop the first turn. Wait for Cancelled and confirm the draft is
   intact. Send it once. Queue the third message while the second runs.
3. Reload Edge again. Check for one queued message, let it start
   automatically, then compare Metrics and expanded requests with
   the journal. No approval should be needed.

Run the checker locally with Node 26 against the trusted benchmark
database. It reads the three-turn session and the project configuration.

```sh
node Tools/check-vue-recovery.mjs "$db" "$session" "$workspace"
```

## Observations

The session in multi378.sqlite was `9bc60f25e723b0cd2583fb579a4a7e22`.
Both reloads preserved the expected state. The journal contained three
user messages, one claimed inbox item, one read of tsconfig.json with
matching SHA-256, zero operations and two correct answers. The answers
gave es2016, esnext and bundler. No prompt was resent.

| Run | Result | Calls | Input | Output | Wall |
| --- | --- | ---: | ---: | ---: | ---: |
| 20f46da258794585974ca1f66e8948f3 | Cancelled | 2 | ≥648 | ≥33 | 16.230 s |
| d7919aecee27446cac0bb62e0169be0f | Completed | 2 | 2,051 | 102 | 54.907 s |
| ad59e00fcdc5127abc7202a9d3b1b997 | Completed | 1 | 2,235 | 56 | 40.797 s |

The first stream returned empty. Its usage was counted. Stop landed
during the retry, which took 867 ms and had no usage receipt. The
expanded row showed dashes. Edge showed 4,934 input, 191 output and
5,125 total as lower bounds, four zero cache reports and one unavailable.
Model time was 1m 51.8s and total turn time was 1m 51.9s.

This tests browser reconnection and cancellation during inference.
It leaves interruption during writes, backend restart, Linux replay and
three consecutive qualifying runs open. The checker cannot observe
composer state or clicks. Those require the live Edge steps above.

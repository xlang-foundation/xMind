# Missing usage on failed provider requests

The independent Edge and editor checker rejected both saved Mac sessions
below with “Unexpected missing provider receipt”. The checker now reads
the next event in the same run after the final attempt, checks the failed
run state and pairs the transport status with exactly one HTTP response
inside that attempt. It accepts HTTP 400–599 when both statuses match and
the specific chat_stream_error case over HTTP 200. Other protocol codes
remain unverified. A timeout elsewhere in the run can no longer excuse a
missing receipt. The 30-turn mixed success grader still requires every
turn to complete.

## Saved journal checks

Use the read-only ledger export in `Tools/check-edge-usage.mjs` with the
local benchmark journal and the session IDs below. For the mixed session
only, pass the set of 26 completed local dev_server run IDs identified by
their tool.completed records. This isolates the token audit from the
separate [mixed workflow grade](20261219-mixed-restart.md).

- `4ff81c7aa3a61772aef6019340f5afa8` had one failed request. The ledger
  returned 31,926 ms of model time and 31,959 ms of turn time. In external
  Edge on Mac, expanding turn 1 showed 31.93 s and 31.96 s respectively,
  HTTP 503, unavailable first token time and dashes for input, output,
  cache and total.
- `a8395563338fa276726da1473b0c58e9` had 31 turns and five requests.
  The last two requests took 163,536 ms (stream failure) and 30,130 ms
  (HTTP 503). Both had null input, output, cache and first token time.
  The [saved metrics check](20261219-stream-metrics.md) covers their UI.

## Repeatable tests

From the existing Mac validation directory run
`node --test "$root/Tools/check-edge-usage.test.mjs"` with root pointing
to xMind. All three tests passed. The fixtures include a reported zero,
absent usage, a partial receipt, a detached timeout and mismatched,
missing, duplicate and unknown provider evidence.

Run [the Linux journal suite](20261219-failed-queue.md) to execute the
same fixtures under Linux without copying private journals. The local
ARM64 guest passed all seven scenarios including usage_ledger and all
three fixture tests. Boot inputs matched before and after the run.
Local evidence prefix `journal-20261220T045527Z-75644`, archive SHA-256
`4efb8a5bda67a7122b2a959c1907db05ce5d3af3e0e4fc0c6ca99cb8b1c7c195`.

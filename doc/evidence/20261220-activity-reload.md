# Live clocks during reload and a separate CantorServe failure

External Edge 159.0.4402.72 ran on the Mac. The development builds
are identified in [source review](20261220-source-review.md#cli-search-coverage-and-replay).
No release claim follows from these checks.

## Live Send

The Vue benchmark was on revision `50aaa3c75d4caed0a73b85e870ed907a76f9ec44`.
In a new session in Edge on port 56384, the prompt was

> Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.

Session `027f852780fb8562c22ccf205f4f9a42` recorded one run,
`d41b33ef06b6456d8133f99a0606341a`. The first poll observed running
567 ms after the click. This single observation cannot establish Send p95.
The local read completed. CantorServe returned HTTP 503 for
`gpt-oss-120b-4080x2` without a specific provider code or retry time.
The response came before the configured first output, idle and absolute
limits of 300, 60 and 480 seconds. There was no usage receipt. No follow-up
was sent. Both Git snapshots were unchanged.

Reopen this session, expand Metrics, reload and repeat. The read-only
[Edge comparison](../../Tools/check-edge-usage.mjs) found one failed
turn, one request, zero retries, 30,084 ms model time and 30,091 ms
turn time both times. Token counts were unavailable. With an empty
composer, Edit prompt restored the exact stored user message. Clearing
that draft left one failed run and zero operations. Successful generation
and multi-turn recall remain unverified in this run.

## Controlled provider delay

The initial live timer probe matched both the clock and a hidden command
result. It yielded no valid measurement. The corrected probe selects the
clock adjacent to the current Activity state. The [source workflow](../../Tools/source-handoff.mjs)
now holds the second request open for 23 seconds, reloads Edge while
waiting for its first output and samples both clocks for 15 seconds.
The same session, run, request number and displayed limits must survive
reload. A quiet period must be visible without a fabricated timeout.
The call timer must disappear after completion.

| Runtime | Session | Model seconds sampled | Longest visible refresh gap |
| --- | --- | --- | --- |
| macOS ARM64 | `847771c2ff515367945c70f1c7f00939` | 2–17 | 1,560 ms |
| Linux ARM64 guest | `32d5b7a102a458e0e68109b5a523285d` | 2–17 | 1,638 ms |

Both passed the two-second target against the browser's monotonic clock.
The Mac also compared every sample to the local journal timestamps.
No guest database was copied to the host. Both workflows subsequently
passed the search, conflict, reviewed recovery, 13-request accounting
and CLI replay checks. The Mac Vue and nested Git snapshots were unchanged.

To repeat, use the existing private benchmark directory and run the
source mode of Tools/check-mac-handoff.mjs. For Linux set EDGE_TEST_SOURCE=1
and run handoff-source via Tools/check-linux-web.zsh with --contracts.
The focused guest run used the current binary and UI overlays. Require
SOURCE CLOCK PASS, SOURCE EDGE PASS, SOURCE JOURNAL PASS and on Linux
XMIND GUEST PASS. The controlled provider delay is separate from the
live HTTP 503 above.

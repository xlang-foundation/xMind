# Queue cancellation, file review and request metrics

Used the [existing xlang3 session and build](20261219-xlang3-readlink.md#selecting-the-source-for-a-combined-request)
on arm64 macOS, headless Microsoft Edge 159.0.4402.72, Default access,
CantorServe gpt-oss-120b-4080x2, profile revision 10. Session
`7dc7455be8a9659eeed4fce14d94a429`, xmind SHA-256
`fff20790d99043b7165a8698f96b1e23328e3141ec58c2fc512a96d0171d5311`.
The first review had a 600 s turn budget, 480 s stream deadline,
300 s to first output and 60 s idle limit.

## Cancel one of two queued prompts after reload

Send this through the composer.

> Review tests/cli/test_readlink.py. Which calls have a timeout, and what is the timeout in seconds? Read only, no commands or edits.

While running, queue these two messages in order.

> Explain why a dangling link matters in this fixture. No tools.

> Based on that review, does the timeout cover the whole test or each call separately? Give the combined timeout budget for the two calls in one sentence. No tools.

Reload and click **Cancel queued prompt 1 of 2**. The journal recorded
`inbox_a95fb3be3723414c900276ca724d41b5` cancelled with no run ID.
The second row `inbox_e1c5120783e6402dab29947f6633883c` remained queued.
First run `28f139c51089467b9761ea9cb1afc370` used a 58,960 ms model
request just to select the explicit path. The file read completed at event
1890. A second call took 87,415 ms and correctly listed the two ln commands
and the interpreter invocation, each with timeout=30. At 2010 this run
completed. At 2012 the surviving prompt started as
`380ff3217118d9c0539853218122e49b`.

The follow-up correctly reported 30 seconds per ln call and 60 seconds
combined. After a second reload the active run ID and both replies
matched. Edge submitted one run POST and two inbox POSTs. The xlang3
run count increased from 25 to 27 and the Vue workspace count stayed
unchanged. The cancelled text was absent from the rendered conversation
and a session-scoped SQL search of messages returned zero matches.

## Check the visible session metrics

Using Node 26.12.0 and playwright-core, open the session in Edge, reload,
wait for the transcript to settle and call
[checkEdgeUsage](../../Tools/check-edge-usage.mjs) with the connected page,
the xlang3 SQLite path and the session ID above. The helper clicks Metrics,
expands every turn and checks the session grid, request rows, turn sums and
first-token times against a read-only journal snapshot. It expects sequential
requests with complete provider usage and handles missing TTFT on failed
attempts. It does not validate concurrent child calls or unmetered providers.

Before restart all nine turns matched, including two failures and 19
requests. The journal and Edge agreed on 51,753 input, 1,911 output,
53,664 total, zero cached and 1,119,911 ms of model time rounded for
display. The cancelled inbox item never became a turn.

## Review an explicit file without a planning request

The original user request failed the source-selection contract before the
change. Added support for standalone Review and Inspect file clauses with
the same workspace read policy. Tests include quoted mixed-case names,
conditional targets, traversal, diff-only instructions and tool vetoes.
The isolated macOS native suite passed 60/60 in 36.10 s. After verifying
both workspaces were idle, restarted with xmind SHA-256
`18a1bf53ac316c982901f8c6810261be860e5403ee175dd2d822024994d0e08e`.

> Review tests/cli/test_readlink.py. What exact link targets are passed to ln, and which assertions check them? Read only, no commands or edits.

Run `9aede35eab7e4a8a912ef066d3f5b8ae` completed the read at event 2060,
before model dispatch at 2062, 20 ms after run start. The source hash
matched the approved timeout edit. The second question was different,
so this checks ordering and call count rather than a controlled latency comparison.

Edge showed a completed answer after reload. It identified the literal
regular target, all three corresponding readlink assertions (str, bytes,
Path), and the target made of 50 long-target components separated by
slashes with its exact assertion. The only tool used was read_file.
The fixture SHA-256 remained
`501d06bb8cc09323631713bee15b3e255bb622b9d27c4984eef115596f93c005`.

| Request | Input | Output | Cached | First token ms | Elapsed ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial selection | 3,582 | 35 | 0 | 54,741 | 58,960 |
| Initial review | 4,212 | 143 | 0 | 67,141 | 87,415 |
| Queued follow-up | 3,605 | 52 | 0 | 54,997 | 60,382 |
| Updated review | 3,678 | 367 | 0 | 74,939 | 130,303 |

The final metrics check after restart and reload included turn durations
and incomplete-action retries. All 10 turns and 20 requests matched,
including two failed turns, two retries, 55,431 input, 2,278 output,
57,709 total, zero cached, 1,250,214 ms of model time and 1,269,738 ms
of turn time. First-token latency remains high. This exercise covers one
session on macOS and does not establish cross-platform qualification.

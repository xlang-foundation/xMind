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

## Stop before first output and switch workspaces

On the same Mac and native build, send the first request in xlang3,
queue the second and leave the third as an unsent draft.

> Review tests/cli/test_readlink.py. Describe all error-handling cases in detail. Read only, no edits or commands.

> Read tests/cli/test_readlink.py. Which exception is expected for an embedded null? Give just the exception type. No edits or commands.

> What does the success marker mean?

Reload after the HTTP response headers and click Stop on
`6612ff3c38f74e3981323faab000af92`. Immediately switch to vue-benchmark.
The browser showed Cancelling and submitted one cancel POST. The first
run received HTTP 200 but no usage or token before cancellation at
event 2354. The cancelled request showed Unconfirmed, 1.02 s model time,
and dashes for TTFT and tokens. Inbox entry
`inbox_9ada72bb03a6429f89db7db6f67d2b19` kept its xlang3 workspace ID and
was claimed once as `745c9827fdfb7f253fc400bdf95f907e` at 2355–2356.
Neither the queue text nor draft appeared in Vue. On return the correct
successor was active and the unsent draft was intact. Both reads matched
the fixture hash. This was a read-only test of the workspace transition.

Reconnecting a separate Edge window showed the Activity clock advance
from 174 s to 187 s. The first-output countdown dropped from 126 s to
113 s even as the UI recorded a provider signal five seconds earlier.
The signal was a stream comment and did not count as model output.

After 21 provider signals the first token arrived at 257,367 ms, before
the 300,000 ms limit. The 257,693 ms request reported 4,153 input,
39 output and 0 cached. The answer ValueError matched line 29. This
exercise did not trigger a timeout. After reload the draft survived and
was absent from messages. Vue's run count was unchanged. The two new
xlang3 runs ended cancelled and completed respectively.

## Cache counts after cancellation

The shared renderer used to round one cached token in 10,000 to 0.0%.
The new regression failed on that case before the fix. Tests now check
both extremes and exact zero, full, missing and mixed cache coverage.
The initial broad invocation omitted assets and runtime settings and
failed in fixture setup. With the existing benchmark assets updated
and the embedded runtime configured, 667 tests passed, zero skipped.
Use the same build and SDK paths as above.

```sh
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_MODULES="$sdk/modules"
export XMIND_BROWSER_TEST_STDLIB="$sdk/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$sdk/lib/worldsense-site-packages"
node --test extensions/vscode/tests/renderer.test.js views/browser/tests/*.test.cjs
```

After checking both workspaces were idle, restarted the owner and compared
the served chat.js byte for byte to the updated asset (SHA-256
`4874697fceec789d9b40020d7fbc11ec1f6d96ef89a069e3294175e5f39e6a55`).
The updated Edge checker accepts missing usage for a terminal cancelled
call or a recorded provider timeout. After reload all 12 turns and 22
requests matched the journal. The session had two retries, two failed
turns and one cancellation. Counts were ≥59,584 input, ≥2,317 output,
≥61,901 total and ≥0 cached. The new note distinguished 21 explicit zero
cache counts from one unavailable count. Model time was 1,508,930 ms,
turn time 1,528,499 ms. The cancellation path was exercised live.
Nonzero rounding cases used controlled renderer inputs.

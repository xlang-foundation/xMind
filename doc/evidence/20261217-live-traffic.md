# Provider traffic during a live follow-up in Edge

## Regression

An invalid traffic event with a high sequence could suppress a valid later
delivery with a lower sequence. When backend timing limits were absent the
last sample could also remain marked recent for the entire call. The new
renderer test initially saw only “Model call 0s” after a valid sample.
The shared renderer now validates run, attempt and sample time before
advancing the cursor. When limits are missing it uses the existing 15s UI
silence threshold for freshness and still shows the sample age. This does
not set a transport deadline or retry a request.

## Live procedure

Use the [ordered edit session](20261217-live-ordered-edit.md) on macOS ARM64
in the existing Vue benchmark. The served chat.js SHA-256 was
`70b25e4d0f607315c5539e4e7532405e1109ad7fa7b2a44e8d851a3cb4a422f8`.
In Edge select Activity and send one follow-up through CantorServe
gpt-oss-120b-4080x2.

> Read intervals.mk and explain how the new decimal regression and the existing hexadecimal regression check the exit status. Give both inputs and the expected exit code in two sentences. Do not edit files or run commands.

Run `5257db90d8764bb5a8bb76dc00576f0d` displayed these observations.

| Elapsed | Activity |
| --- | --- |
| 11s | Waiting for first token, stream comment received 0s ago |
| 16s | No reply update for 15s, stream comment 5s ago |
| 21s after a mid-call reload | Same run and request, no reply update for 20s, comment 10s ago |
| 31s | No reply update for 30s, comment 0s ago, visible row marked stalled |
| 51s | Writing response, seven chunks, first output limit cleared |

The browser inspection surface lacked getAnimations. The stalled flag
was observed directly. Motion and reduced motion still need visual checks.
The live call supplied limits of 300s first output, 480s call and 60s idle.
The missing-limit and invalid-sequence cases used controlled tests.

The journal recorded exactly one read of all 25 lines of intervals.mk.
Its digest matched the previous edit and the current file. There were
three traffic samples, one request, 99 text events, one completion and
zero operations. All six interval files and binaries retained their hashes.
The answer correctly described piping each of `1 2.5` and `1 0xff` into
the demo and checking for exit 2. First token took 50,406 ms and the model
call took 70,557 ms. Request usage matched Edge at 2,342 input, 171 output
and 0 cached. Across two turns, Metrics showed four requests, 12,419 input,
500 output, 0 cached and 12,919 total tokens.

Renderer and layout passed 310/310. The [configured browser and extension
suites](20261217-interval-queue-revision.md#copying-recorded-changes)
passed 1,081/1,081 in 20.66s with zero skips or cancellations. Tracked
browser and extension inputs, staged assets and fixture executable matched
before and after. The local log is traffic-full-79.log. The isolated
installed 0.1.123 extension predates this renderer change.

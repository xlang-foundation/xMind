# Command replay during recovery on macOS

## Native check

Before 047a94a3 the added POSIX command test failed at
`successful command replay after setup`. A successful command lost its
duplicate protection after another tool call even under an explicit
no-retry request. The guard now retains confirmed exits for such a run.
During automatic reply recovery it retains the last successful command
across file reads, listings, searches and output paging. Another potential
workspace effect ends that recovery window. No permission is carried over.

The fixture covers literal arguments, validation profiles, batches,
distinct setup commands, intervening reads before and after recovery,
a subsequent edit, skip counts and exclusion of private output. A real
reviewed child process returned its library location. The test injected
the reply recovery signal, paged the saved output through the command
runner, and submitted the same arguments with a new call ID. The skip
referenced the prior operation without entering approval or dispatch.

Built xmind and ran CTest with
`-R '^native_(requested_source|chat_provider|posix_commands|web_stream|web_request_queue)_contract$'`.
Five passed in 23.51s including the real process check. This does not
simulate a provider transport or prove recovery across separate runs.

## Installed runtime

Binary SHA-256
`fcb640917e517019987c0d26c1823ad230f95dfb2c399a310a747afd3251e49c`.
The backup passed integrity checking. All 1,938 runs, 8,366 messages,
115,187 events, 1,118 operations and 123 inbox records compared equal
across restart. The managed preview returned HTTP 200 and Edge displayed
1,593 entries after reload.

## Real Edge follow-up

Continued [the 90-test conversation](20261217-package-check.md) in
session `82b8968395676c5bf5c2bc7168d4a5b0`, Default permissions and
CantorServe gpt-oss-120b-4080x2, run `ee9410b67e774c54bfa3b8bd6432f903`.

> Now run npm test -- packages/shared/__tests__/general.spec.ts once, then run npm test -- packages/shared/__tests__/codeframe.spec.ts once. Do not retry. Report each test count separately and compare the combined count to the previous shared suite. No edits.

Approved the two literal argument lists separately in Edge.
Operation `ae0f4705bc1ce1fefdb781ae680c306c` passed 5 tests in 1,088 ms.
Operation `33d13749d92be02d8f1652ebcbf9eef4` passed 7 tests in 420 ms.
Both processes exited zero. Independent verification with
`CI=1 node node_modules/vitest/vitest.mjs run packages/shared/__tests__/general.spec.ts packages/shared/__tests__/codeframe.spec.ts --reporter=verbose`
passed 5 and 7 respectively. The tracked Vue diff SHA-256 remained
`2aa10aa17dbee44e9cbce28c41bb533dcaa34912d0abb235b22cc83a4cf582a0`.

Edge reported 12 of the previous 90 tests. Exactly two operations were
recorded. The live model made no duplicate proposal and needed no retry.
Only the native test exercised the duplicate branch.

After reload, the expanded second turn matched the stored model usage and
timing events to the displayed precision. The turn took 252.9 seconds,
including 221.098 seconds of model calls.

| Request | Input | Output | Cached | First token ms | Model ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tool 1 | 3,794 | 41 | 0 | 61,265 | 64,116 |
| Tool 2 | 4,395 | 49 | 0 | 65,968 | 71,915 |
| Reply | 4,750 | 119 | 0 | 68,718 | 85,067 |

The Metrics tab reported two completed turns, seven requests, zero
retries, 24,881 input, 418 output and zero cached tokens. Backend sums
across those seven requests matched. Of 416,476 ms of model time,
379,398 ms elapsed before first tokens. This measures client-observed
latency and cannot distinguish server queue time from inference or transit.

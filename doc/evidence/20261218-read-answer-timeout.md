# Recovery after a silent model response on macOS

## Trigger and scope

The [original Edge run](20261218-posix-workspaces.md)
ce670e238b6941dba87b5337e66cd65b remains failed. After a successful read
the next response delivered keepalives but no output for 300,025 ms.

For a CantorServe inspection turn, the POSIX owner now permits one
answer-only retry after a silent timeout in the response body. A matching
nonempty read_file receipt must immediately follow the single read
proposal. The retry keeps the current request, including instructions
and observed content, disables tools and consumes another model call.
The original deadline still applies. At least 60 seconds must remain.
Cancellation, partial output, a previous timeout retry, an unresolved
ordered read or a failed file read precludes this path. A returned tool
proposal cannot execute on the retry.

The journal keeps the timed-out attempt. The event
`agent.read_answer_retry` links it to the next attempt. Usage marks it
`retried` with reason `read_answer_timeout`. Missing provider usage
remains unknown. No token counts are inferred from the retry.

## Reproduce

Use a completed Ninja build in an existing private directory. The test
builder uses the build's compilation and link commands with a separate
object and executable. Only the test copy of posix_agent.cpp sees the
test provider. Never package these test binaries. The normal executable
has no injection option.

```sh
cd "$build"
python3 "$root/Native/tests/build_read_timeout_peer.py"
node "$root/Native/tests/posix_read_timeout.mjs" "$build/Native/xmind-timeout-peer" "$sdk" "$d/ui" "$root/views/browser" "$w/xlang3"
```

The synthetic peer exercised the actual owner, queue, file reader,
persistence and usage endpoint. All four cases passed.

| Provider behavior | Attempts | File reads | Retries | Result |
| --- | ---: | ---: | ---: | --- |
| Silent timeout then answer | 3 | 1 | 1 | Completed |
| Partial output then timeout | 2 | 1 | 0 | Failed |
| Two silent timeouts | 3 | 1 | 1 | Failed |
| Retry asks for another read | 3 | 1 | 1 | Failed |

For the live test set XMIND_CREDENTIAL_KEY_FILE to the configured file
and use an idle local source database with an active CantorServe profile.
The runner takes a private online backup, sends the test question and
observed source to the configured provider, and removes the temporary
test database. The test injects an immediate response-body timeout
between the live read proposal and live answer. It does not simulate
five minutes of waiting or send a network request for the injected call.

```sh
cd "$build"
python3 "$root/Native/tests/build_read_timeout_peer.py" --live
node "$root/Native/tests/posix_read_timeout.mjs" "$build/Native/xmind-timeout-peer-live" "$sdk" "$d/ui" "$root/views/browser" "$w/xlang3" "$source_db"
```

Run e4d379dcb9c4ba09c7f941939368da56 completed on gpt-oss-120b-4080x2.
The journal contained three started attempts, two provider usage events,
one retry marker and one started and completed tool. The file receipt
recorded eight lines from offset 13 with SHA-256
`5f2141321b5b532499d59eb51f8c6e7667c1af5b7d1c8a9ddfa8ce3a227dd328`,
matching the checkout. The answer referenced CXX and
CMAKE_CXX_STANDARD_REQUIRED ON, consistent with lines 15 and 18.

The normal Mac binary SHA-256 was
`e74439d8b266c588d158ad182fa54ebd70fd933b6d783cc65b244ff5f8f5fe09`.
The first two test builds exposed a raw string delimiter error and a
missing test include. After correction the isolated build passed 58
native tests in 97.87 seconds and 461 renderer and controller tests.
Local logs include build382.log, build383.log, suite384.log and
render382.log. The normal build was started on port 56384. A naturally
occurring timeout on the new build in Edge, Linux and Windows recovery
and installed editor verification remain open.

## Reopening a real timeout in Edge on 2026-12-19

Reused the original failed run above in xlang3 session
`9b20ddee45df5582a0a3d7451eaec340`. The [Mac owner and benchmark](20261219-edge-queue-review.md#stop-before-first-output-and-switch-workspaces)
were unchanged. This is a historical recovery test, with no new model call.

Before the change, the selected run reported a 300 s timeout while reading
the body. Metrics listed three limits without identifying the one reached.
The first call completed in 30,614 ms with 1,130 input, 75 output and zero
cached. After the successful CMakeLists.txt read, the second attempt
started at event 106. Its limit event 107 recorded 300 s for first output,
60 s for network idle and 480 s for the call. Event 134 reported a
300,000 ms deadline, a streaming response and no model output. The second
request has no token receipt. The observed deadline is specific to first
output even though the HTTP response had already begun.

The new tests failed in both event orders before the change. After the fix,
669 shared renderer and browser tests passed with the [embedded fixture
settings](20261219-edge-queue-review.md#cache-counts-after-cancellation).
Tests cover mismatched or missing limits, contradictory output evidence,
idle, full call and remaining turn budgets. The served chat.js matched
SHA-256 `142593ff2e208959402e72f6699053ecd2cf5df4a6c1f7cb35f6afb4acea3166`
after an idle restart. Installed VS Code and other operating systems were
not exercised in this check.

1. In external headless Edge select xlang3, open the session beginning
   “Read the root CMakeLists.txt”, reload and open Activity → Run details.
2. Select the original failed ID. Confirm the first output limit expired
   at 300 s before the 480 s call limit. Confirm no output was reported.
3. With the composer empty click Edit prompt. Compare its 150 characters
   to user message 7 and reload without sending. The draft and selected
   run ID survived. The xlang3 database retained 30 runs, 8 operations,
   2,392 events and 5 inbox rows with no changes to the Vue run count.
4. Expand turn 3 in Metrics. The same limit explanation was present.
   The [Edge checker](../../Tools/check-edge-usage.mjs) matched 11 turns,
   17 requests, two failures, two retries, ≥39,287 input, ≥1,044 output,
   ≥40,331 total and ≥0 cached tokens. The second request's token counts
   and first-token latency were unavailable. Total model time was
   1,352,130 ms and turn time 1,352,452 ms.

This verifies safe draft restoration. It does not demonstrate a new
automatic retry under a naturally occurring timeout.

## Automatic recovery after an explicit review in Edge on 2026-12-19

The test uses the [isolated peer](../../Native/tests/posix_read_timeout_peer.hpp)
in the existing private benchmark directory. The peer throws a response
body timeout immediately after a real workspace read. This first attempt
does not reach the network. The tools-disabled retry uses the configured
CantorServe model gpt-oss-120b-4080x2. The normal service on 56384 and
its database stay separate. The live fixture uses a temporary SQLite
backup of the idle primary owner, removed on exit. An initial setup attempt
using the workspace-only database lacked an active profile and stopped
before submission.

Use the earlier Ninja build commands for both peers and the existing
credential key file setting. Use the primary owner database as source_db.
The optional Edge mode requires playwright-core and Microsoft Edge.

```sh
cd "$d"
NODE_PATH="$d/node_modules" node "$root/Native/tests/posix_read_timeout.mjs" \
  "$build/Native/xmind-timeout-peer-live" "$sdk" "$d/ui" "$root/views/browser" \
  "$w/xlang3" "$source_db" --edge
```

The harness creates an isolated session, opens external headless Edge
159.0.4402.72 on arm64 macOS, verifies Default access and presses Send.

> Review CMakeLists.txt. What languages does the project declare, and is the C++ standard required? Cite the relevant CMake lines. Read only, no edits or commands.

The file at xlang3 revision `a69399c860affb65a04b7ae959df39b0316957a0`
matched SHA-256 `5f2141321b5b532499d59eb51f8c6e7667c1af5b7d1c8a9ddfa8ce3a227dd328`.
Lines 15 and 18 declare C and CXX and require the selected C++ standard.
Limits were 300 s to first output, 60 s idle, 480 s per call and 600 s per
turn. The injected timeout does not consume five minutes of real time.

Session `002bf7df11731eb461b751c6a8ee7d57`, run
`d3199ca4c66148e8b48fc25315675425`, recorded one completed read, two
attempts, one retry marker and one provider usage receipt. After reload
the first request showed missing token counts. The retry showed 1,691
input, 158 output, 0 cached, 33.51 s to first token and 54.55 s elapsed.
The answer referenced CXX, CMAKE_CXX_STANDARD_REQUIRED and ON.

Both direct and model-proposed reads passed all four controlled cases
above. Direct reads used one fewer model request in each case. The CLI
confirmed retry status and reason, missing usage and no output on the
rejected attempt. The repeated timeout and unauthorized second read
were expected failures. No second tool ran.

A second isolated session `21f5bde5c771d2f3a001463d1776f9c5`, run
`5131177b885f456d8fd758afc8e6dcb6`, exercised the expanded
[Edge journal verifier](../../Tools/check-edge-usage.mjs) and the
application CLI with `usage --limits --timing --diagnostics --json`.
One turn with two requests, one retry, 58,682 ms combined model time,
58,701 ms turn time, ≥1,691 input, ≥158 output, ≥1,849 total and ≥0
cached matched the UI. The checker requires the retry marker to reference
the same rejected attempt immediately after its finish within that run.
It excludes unrelated events from other sessions when checking order.
Reload did not generate a new run. The reply included C, CXX,
CMAKE_CXX_STANDARD_REQUIRED and ON.

The isolated binaries had SHA-256
`bdf551a565ad40b02a44de9803901f2fcf816c6236a5734cc8226fa517462c95`
(controlled peer) and
`e2abd77fbdf8d1ac047b4fe578e46e7ab6f9b5d94dbdbae0d72710672b75a2a0`
(live peer). The normal binary remained
`18a1bf53ac316c982901f8c6810261be860e5403ee175dd2d822024994d0e08e`.

The final harness passed again in session
`88da970ed6a1e153628e3faaac1c8360`, run
`dd8851fe778f40b69eea26b3628de4c7`, with the same counts, 54,719 ms
combined model time and 54,741 ms turn time. The existing production
session's 12 turns and 22 requests also passed the metrics comparison.
These controlled failures exercise recovery, not a naturally occurring
five-minute timeout or a release qualification track.

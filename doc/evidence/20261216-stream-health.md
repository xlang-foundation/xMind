# Live event interruption and saved progress

## Subscription and display

After three consecutive HTTP 503 responses on the event stream, xMind allows the existing session refresh to read committed progress while continuing bounded backoff. The rate limit on stream retries remains eight seconds maximum between attempts. A validated observation or delivered event clears the warning. Authentication, identity and consumer errors still stop observation. A normal stream rotation does not display a connection failure. The refresh requires active session map support.

The Edge Activity panel and both composers display fixed connection messages. The selected run keeps its elapsed time and last confirmed progress. During a disconnect the activity indicator and working tool rows stop animating. The editor keeps the last progress label hidden until delivery resumes or a different turn is selected.

## Controlled checks on macOS, December 16, 2026

- Trial 1134 reproduced missing fallback and stale motion. Trial 1135 passed both focused checks. Trial 1136 used the real controller and subscription with a simulated busy endpoint. Session refresh observed completion starting from cursor 8 and drained through 9.
- Trial 1137 caught the still-visible composer progress dot. Trial 1138 passed four focused checks. Trial 1139 passed 1,006 browser and extension tests with matching manifests. The outage and authorization failures were simulated in tests.
- Trial 1140 verified all 25 installed entries in the isolated Apple Silicon editor package 0.1.106 with SHA-256 `7607b4e8ec65a354c0be2e1692e89593706502c93fa4fdae16117ed453b3ec40`. The live browser served matching client, chat, browser and layout scripts.

## Real client observation

Trial 1141 opened the installed sidebar against the existing Vue session with the external backend. In Edge with CantorServe and Default permissions, follow the [read-only review](20261216-activity-settlement.md) with this request.

> Double-check your count by reading packages/reactivity/__tests__/computedReattach.spec.ts again. List every expect inside the loop in source order with line numbers, and distinguish these from any assertion before the loop. Keep it brief. No edits or commands.

The editor moved from the previous completed run to `127e259a951a45bb9563d785e6f0788b` and showed the same prompt, first-token wait and Queue action. The editor's latest-update clock initially differed by about four seconds because it attached later. The elapsed run times matched.

Both clients observed the same failed turn. The first stream returned empty content and the JSON retry returned an empty string. The journal contains one retry, two model calls, no tool calls and no operations. Edge reported 7,131 input and 84 output tokens, zero cached, 7,215 total. The selected failure was visible and Send became available again. The isolated extension host exited with code 0 after manual quit, while the outer test launcher returned 1.

This establishes failure visibility and client agreement. The source review itself failed. No real HTTP 503 outage was induced on the user's service.

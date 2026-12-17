# Repeated local server history in CantorServe requests

In external Edge on macOS, open the existing vue-benchmark session
`d051db182184130e8c124e8414d876d1` and fork immediately before the
[original command](20261217-activity-command-clock.md). Send
“Run /bin/sleep 30 once.” with Default permissions and CantorServe
`gpt-oss-120b-4080x2`. Verify the command and 120-second limit before
allowing once. Expand the turn under Metrics and compare with CLI usage.

| Run | Input | Output | Cached | Requests | Turn seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| 9f1d3d77875947c5b7317c89ec01f744 | 11707 | 76 | 0 | 2 | 218.1 |
| d31d7190b3c84176a5312d5933ecdae7 | 4858 | 121 | 0 | 3 | 132.1 |

The replay in session `76916d27d75b8966bb609be1a42a8f8f` included
an empty streamed reply (1945 input, 34 output, 37.94 s), a successful
JSON retry (717, 35, 15.15 s) and the final response (2196, 52, 38.68 s).
Edge showed one action. SQLite recorded one operation
`31c03d2887dc42fa6305f93867f0e99a` with exit 0 in 30203 ms.
Both CLI watch captures passed the v1 schema. Resuming after 99650
reproduced the last 41 of 42 records exactly after excluding observed_ms.

In both sessions the first 1629 rows matched using SQLite list output
ordered by message sequence for role, hex of content and hex of tool_calls
from the message payload. SHA-256 was
`531195ab6214b5786ce7fde838ed9b681e84538dc882192e59eefa9d7f9c591b`.
The replay binary SHA-256 was
`b220a19c3f5462c25d727be3eb1cb352955961a9e4d64a48e420c57b5ec6f1d0`.

The first request fell from 5825 to 1945 input tokens. Whole-turn input fell
58.5% including the retry. Timing also depends on service load and approval
waits. This single pair cannot establish a general latency improvement.
Only the outgoing text-action history changes. The server and port question
exclusions use English keywords and can miss indirect references.
The regression failed before the change. All three native contracts passed
afterward with CTest filtering on
`native_(requested_source|posix_commands|chat_provider)_contract`.

# Edge queue and recovery on macOS, 2026-12-16

The shared renderer now places a recovery message above the deletion snapshots. Only a failed versioned removal with a verified restart receipt and timestamp receives the verified message. An uncertain removal shows a warning and, for a valid patch ID, the possible hidden sibling. The renderer test covers contradictory state, missing evidence and the absence of a restore action. No live crash was induced.

All 1,013 browser and extension tests passed with Node test concurrency 1. The input manifest digest was `e09f2811e5cbd087bbd08f5d3e84ff02f766eb3d5c7cfe2066d53831fb809edb` before and after. The POSIX session model check passed. Installed the [tested native build](20261216-removal-crash.md) and chat.js SHA-256 `471b8f15db19b58a17b52c9428c9ee12017e5fb7fe848f4ec45aaa3ea503fa5e` after confirming no pending turns or reviews. The managed preview was stopped and restarted via CLI on 5173. Its HTTP response matched cinema/index.html. Browser assets matched disk. Backup files remain local.

In external Edge, reload the existing [digit sum conversation](20261216-creation-restore.md) on port 52337. Use Default permissions and CantorServe gpt-oss-120b-4080x2. Send the first prompt, then queue the second while waiting for the first token. Reload again during generation. Check the in-progress message and queued prompt before the first response finishes.

> Read digit_sum_check.cpp and explain why our implementation handles INT_MIN safely. What digit sum should the test expect? Please keep it brief and leave the files unchanged.

> Using the same function, give me one more nonzero boundary test for the largest signed 32-bit integer. Include the expected result. No edits.

- Run `05c8a57b55944896832a9613fb08f211` read 36 lines. Its recorded source hash matched the benchmark. It correctly explained widening before negation and returned 47. Usage was 3,784 input, 229 output and 0 cached.
- The one queued prompt was claimed once. Run `b23258b726757c9be1cec1532b072c06` started 477 ms after the first model call finished. HTTP 200 was followed by a stream error. Edge showed the 28.30 s failure and unavailable usage. The provider request ID was `0cc4b67adcc549fe931e6eb89bfe34bb`. The saved diagnostic was `chat_stream_error`. It does not identify the provider's underlying cause.
- Edit prompt restored the original text exactly. Send initiated a new run with ID `dc6c6a413eb74a3f8c4511f4305b09fb`. The retry returned 46 for INT_MAX in 73.5 s. Edge displayed 3,679 input, 60 output, 0 cached and 3,739 total, matching the saved usage. The failed attempt remained visible between both answers.

An independent decimal digit reduction returned 47 and 46. The benchmark inventory excluding Git metadata matched before and after, with the C++ source and executable verified separately. This exercises a page reload during generation and a controlled backend restart while idle. Process loss during deletion was tested separately in the native fixture.

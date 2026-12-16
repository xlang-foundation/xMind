# Interrupted file generation on macOS

## Scope

The POSIX runner can request one continuation per run after a streaming deadline interrupts the body of a CantorServe CREATE proposal. It keeps complete lines in memory and drops a partial trailing line. It reuses the existing continuation parser and original run budget. The draft is never a tool call. A completed file still needs validation and normal permission checks. Idle timeouts, cancelled requests, edits, commands and mixed tool fragments are ineligible.

## Reproduction and result

Repeat [the unchanged first message from trial 1302](20261216-described-file.md) in a fresh Edge conversation in vue-benchmark with Default access on CantorServe gpt-oss-120b-4080x2. Inspect Activity during request two, then reload after the run settles. Compare the run's events to its operation records and workspace.

Trial 1306, run `a537cda3050947308c04e1b09e943227`, failed. Attempt `524f957b2bfb8d9f07a89cb70e45d9c5` hit the 480-second deadline after 480,094 ms with output. A single agent.file_continuation event recorded the attempt and timeout without draft content. Attempt `124cc7a9878696407419f130f0696bd1` had 119,836 ms left and received stream comments but no output. It timed out after 119,953 ms. Edge showed two requests and 10m 0.1s. Neither request reported usage. No tool started, no operation was proposed and neither target appeared. The other 32,882 entries matched the trial 1302 hash. No compilation or test result exists.

## Verification

- Grouped-1303 passed 22 selected native tests, including a synthetic interrupted stream, complete-line recovery and rejected continuations. Session-views-1304 passed 1,016 client tests. Deployment 1305 verified the profile fixture and preview restart. Integrated Mac binary SHA-256 was `2442320760804dd07d96a77fec83135f54330c343959da9d466bd08e83388e8c`.
- Live Edge initially labeled the deadline an output limit. Session-views-1307 passed 1,016 tests after correcting the separate browser renderer. The server cached its UI assets until restart. After deployment 1308 a reload omitted the notice because terminal snapshots ignored earlier recovery events.
- Session-views-1309 passed 1,016 tests including terminal replay and rejecting notices after the terminal event. Deployment 1310 waited for the editor helper to exit before restarting. The served assets matched source and the owned preview matched cinema/index.html. Reloading the same run in Edge showed Run failed and the timeout explanation in Activity, including that the draft had not been written.

This proves a bounded continuation request and recovery history in Edge. Successful completion of the continued file, R4, live VS Code behavior and Linux and Windows remain unverified.

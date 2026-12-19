# Read a CMake range before model dispatch

The follow-up to the [failed queued question](20261218-edge-queue-cancellation.md)
ran in xlang3 conversation 9b20ddee45df5582a0a3d7451eaec340 on the same
Mac, Edge, provider and default permissions. The renderer includes the
queue cancellation fix. Use the existing Vue benchmark's xlang3 checkout
at a69399c860affb65a04b7ae959df39b0316957a0. Compare the exact same
user text before and after the native change.

> Read lines 21 through 30 of CMakeLists.txt and quote the XLANG3_EMBEDDED option line, including its default. Do not edit anything.

## Before

Run 16b5e9a645114b189bd697bd327f5526 made the first model request at event
400 before reading the file. An empty stream triggered the existing JSON
retry, which proposed a read. The read completed at event 429. The third
request answered correctly at 441 after 8m 11s total. Edge showed 11,506
input, 210 output, zero cached and 11,716 total tokens. The initial
stream and JSON retry counted toward usage. The earlier failed queue
item was retained.

## Native change and verification

The range parser rejected “through”. Fixing only the separator still
failed the new test because CMakeLists.txt was outside the source list.
Recognize that exact basename, including subdirectories, with existing
workspace validation. Leave generic .txt files outside this selection.
A direct read now also checks prohibitions before returning a path.
Test reversed and oversized spans, unrelated names, suffixes, disallowed
paths and no-tools wording in native_requested_source_contract.

In the existing isolated build with these three native files synchronized,
run the following. The contract failed before the changes and passed
afterward. All 58 CTest tests passed in 91.44 seconds. Build warnings
included duplicate libraries at link time. The four synthetic cases in
the [read timeout harness](20261218-read-answer-timeout.md) also passed.

```sh
cmake --build "$build" --target xmind_requested_source_contract xmind -j 4
"$build/Native/xmind_requested_source_contract"
ctest --test-dir "$build" --output-on-failure
```

## After

Restart only the idle private two-workspace host. Native SHA-256
6815e81e705a36f21c33108aa9fbf58a18bd746a70b52657d9a63455741dab87.
Submit once in Edge and reload. Run d4438f91812248d2a247adf9a4596b30
read ten lines starting at 21. Event 446 recorded the file digest
5f2141321b5b532499d59eb51f8c6e7667c1af5b7d1c8a9ddfa8ce3a227dd328,
matching the checkout. The first model call started at event 448.

The turn completed in 79.7 s. Edge recorded one POST and one model
request with 4,570 input, 62 output, zero cached and 4,632 total tokens.
Both answers exactly matched the single line at index 27 in the source
split into lines. Both runs had one completed tool. Compare the sequence
and usage directly on the secondary database with the two IDs above.

```sql
SELECT seq, kind, payload FROM events
WHERE run_id IN ('16b5e9a645114b189bd697bd327f5526','d4438f91812248d2a247adf9a4596b30')
AND kind IN ('tool.completed','budget.model_call.started','model.usage','conversation.assistant')
ORDER BY seq;
```

The tracked xlang3 diff hash remained
94a95cebd2f4a37b78de7f58e7749b13a80bff842c18f8b6dab585b637c402c7.
These are consecutive turns in a growing conversation. Provider latency
varied and the old run needed an empty-stream retry. This comparison
establishes read ordering and correctness, not a speed guarantee or a
provider-side fix.

# Reconnecting across several pages of messages

On macOS arm64 the shared browser and VS Code pager previously merged the
last 40 messages with its old list even when those pages had no overlap.
The cursor still pointed to the oldest loaded message. Even loading all
older pages could never reveal the missing middle in that view.

The new client uses an overlapping message ID to join pages. Message sequence
numbers span sessions, so numeric adjacency would be unreliable. Refresh
performs at most two additional reads. When the pages still do not meet,
the view starts with a contiguous recent suffix and offers Load older
messages. Previously expanded older content can therefore leave the view
after a long absence. The newest page supplies session metrics. A failed
read preserves the previous snapshot and a session switch retires the old
read. A page crossing its exclusive cursor is rejected.

## Reproduce in external Edge

With XMIND_BROWSER_TEST_ASSETS pointing to the generated UI, run
`node views/browser/tests/reconnect-edge.mjs --long-activity --late-activity --history-gap`.
Open the printed URL and check History row 1 through 4. Press Enter in the
fixture terminal. The next event exposes 81 more messages to the client.
The Edge accessibility snapshot contained exactly 85 numbered rows in order,
with no missing or repeated number. After reload the visible range was
46–85. Two clicks on Load older messages yielded 6–85 and then 1–85, again
in exact order. The button disappeared. This used simulated events and no
inference, workspace writes or native run replay.

## Independent read-only replay

Use the benchmark database in read-only mode. Select seq from messages for
session 4359707cf1123cf6be73a58f3239e8af where execution_run_id is null
and seq <= 7586, ordered by seq. Only the 1,717 sequence numbers were read.
Map each sequence n to an object with seq n and id msg_n. Supply those
objects through an in-memory historyPage implementation using the last 40
records before the exclusive cursor, with the oldest returned ID as the
next cursor if more remain.

For each gap in 0, 1, 39, 40, 41, 79, 80, 81, 119, 120, 121, 500 and 1600,
hide the last gap rows, select the session, load one older page, expose
all rows, refresh once and page back to the beginning. At d5ebb55f, gaps
above 40 omitted gap minus 40 rows, including 460 at 500. With the updated
client each refresh returned an exact suffix in at most three reads.
After paging, all 13 lists matched the full ordered input exactly.

## Build and automated checks

The local server on port 52337 served client.js SHA-256
`26d7b20fcfc0779d1b833c15e2f491d87b819070b1456271315c62497021359e`.
The first disjoint-page regression failed on the old code. Run
`node --test extensions/vscode/tests/client.test.js` for 143 passes.
With the configured native fixture, `node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs`
passed 1,088 tests with zero skips or cancellations in 20.67 seconds.
The tested source, staged UI and fixture hashes matched before and after.
The installed VS Code package has not been upgraded in this check.

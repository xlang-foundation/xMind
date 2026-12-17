# Earlier Activity in Edge on macOS

Previously the 100-row limit discarded the oldest finished row and counted
running actions against that limit. The regression test saw only 99 finished
rows with one action still in progress. The new view keeps 100 finished
rows alongside live work and provides earlier summaries in pages of 25.

Earlier rows retain display text and projected evidence in memory for
the selected run. They exclude raw output, review controls and original
arguments. Switching runs clears them. Reload reconstructs them from
delivered events. These are snapshots when the row leaves the recent
list. For later reconciliation consult the operation record. Memory for
these summaries scales with the number of actions in the selected run.

## Reproduce

The largest stored run in this benchmark had seven tool results. Use
the controlled HTTP fixture from the repository root with the updated
browser assets to exercise the long run.

```sh
export XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui"
node views/browser/tests/reconnect-edge.mjs --long-activity
```

In Edge open the printed loopback URL. Open Activity, Finished and
Earlier activity. The heading reported 100 recent, 28 earlier and one
earlier failure. The first page covered 4–28. Older displayed 1–3.
Expanding file-0.js exposed the failed read, src/file-0.js and its
1 ms duration. The initial version moved focus to the document body at
the boundary. After the correction and reload, pressing Enter on Older
kept focus on Older. Newer returned to 4–28 with focus on Newer.
Both controls announced their disabled state at the respective boundary.
Close the fixture tab and interrupt only its foreground process.

After reload, the real runtime still displayed the completed intervals.mk
read of lines 1–25 for run 5257db90d8764bb5a8bb76dc00576f0d, with no
earlier page. No new model request was needed.

The [configured extension and browser suites](20261217-interval-queue-revision.md#copying-recorded-changes)
passed 1,084/1,084 in 20.67s without skips or cancellations. Tracked UI
inputs, staged assets and fixture executable matched before and after.
The local log is history-full-82.log. The served layout.js SHA-256 was
791949d0e6d96f0072c1aaf9a7a240efa1563177b7f4e8a23608ef898b3551f5
and layout.css SHA-256 was
e12821235cacc815f09207ffea40bf39d2b5541db453f77a7427ff16c4f5d0a0.

[Follow-up verification](20261217-earlier-receipts.md) covers delayed results after paging.

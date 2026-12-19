# Delayed queue acknowledgement and cancellation on Mac

On 18 December PST, continue the [workspace-switch exercise](20261218-pending-workspace-switch.md)
using the same host, permissions, model, timeouts, build and Edge version.
The desktop was locked. The installed Edge browser ran headlessly.

## A delayed 202 followed by a workspace change and reload

In xlang3 session 9b20ddee45df5582a0a3d7451eaec340 ask “Read the root
CMakeLists.txt and quote the line that sets CMAKE_CXX_EXTENSIONS. What
does that setting mean? No changes.” While running, queue “From the same
file, which option enables the static embedded runtime subset and what
is its default? Quote the option line. No changes.”

Use CDP Fetch at response stage on */v1/sessions/*/inbox. Delay only
the POST response. The native server returned 202 at 06:58:26.830 UTC on
19 December. Switch to Vue before releasing the reply. Confirm an empty
composer in Vue without the queued text. Return to xlang3, check that
the original draft and Check queue are visible, reload and click Check
queue. The composer cleared. Edge recorded one run POST and one inbox
POST. SQLite held one new item, inbox_9f67b8571896459a9d6c4a9bb0b938d5.

Run e0ca06f8940d466c84d3e7f72b60f23a completed one read_file for
CMakeLists.txt at event 314. It correctly described line 19,
`set(CMAKE_CXX_EXTENSIONS OFF)`. The first turn ended at event 370.
The queue item was claimed by 10be19cda03033ee4ed85911297d72a8.

The queued turn **failed**. The provider returned an empty stream and
an empty document with HTTP 200. Events 385 and 394 preserve those
observations. The JSON retry had a 300 s deadline. No follow-up tool ran.
The run failed at event 396 with provider_incomplete_action. Both
prompts appeared once in Edge. SQLite increased by two runs in xlang3,
one inbox row and zero Vue runs. The first turn and the queued turn
showed these journal totals in Edge. Cache was explicitly zero throughout.

| Turn | Input by request | Output by request | Total | Time |
| --- | --- | --- | --- | --- |
| Initial | 2114 + 3636 | 43 + 87 | 5880 | 107.0 s |
| Queued | 3562 + 3563 | 52 + 52 | 7229 | 124.2 s |

## Cancel a queued item while its original acknowledgement is unresolved

The previous renderer continued offering Check queue after cancellation
consumed the ID. Two regression tests first failed for unchanged and
edited prompts. The fix releases only a matching confirmation for this
session and cancellation ticket. A third test covers a late check result.

In the existing Vue benchmark, /new created 8c2f749b6fe87498b064f3c984cd2f83.
While run e5015dec4a864226858972fd35952fb5 was active, queue “If there is a
follow-up, identify which sanitizer the Makefile uses. No edits.” Delay
the 202 until xlang3 is selected. Return to Vue. With Check queue still
visible, click Cancel on inbox_25cf021afa8449d1bdb97169f940904e. Edge
sent one inbox POST and one DELETE. The button returned to Queue,
the cancellation notice explained the next send, the exact text was
retained and SQLite showed cancelled with no run ID. Clear the test draft.
No queue POST was repeated.

The deployed chat.js SHA-256 for the cancellation test was
43d81c642eac8a8dd1992cfc0853f1dbbbdaa73918f46a576237e0d2e3d29ea0.
Using the same Node test command as the workspace-switch exercise,
750 tests passed, zero failed. These are Mac checks under injected
acknowledgement delays. The provider responses were live.

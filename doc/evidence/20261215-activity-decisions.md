# Browser Activity decisions on macOS

Run `node --test views/browser/tests/layout.test.cjs`. With separate activity and operation IDs the initial regression reported Preparing instead of Review (layout-225.log). The updated layout passed 22 tests (layout-226.log). The new case delays a ready event and an approval snapshot until after executing, then sends an old approval after a denial. It checks the header count, visible state, accessibility label, duration, expandable evidence and final row count for two edits to the same path.

The running service cached its original JavaScript. After an idle restart the response at /ui/layout.js matched SHA-256 c884f6e9cb40cc632aab7491e6c1a876adb7654a546dc9911a8ba28f3368c72c. The cinema preview was restored and its response matched cinema/index.html.

In external Edge, reload the local UI and open Activity in the existing Vue benchmark.

1. Open CLI session 1c569208. Under Run details select the recorded run starting app_a304b011. Expand Finished. The read and edit are separate. The edit shows intervals_test.cpp, Denied and 3309 ms. Its accessible description includes denied. The parent run remains cancelled. Events 35927–35932 contain the approval request, explicit denial, tool failure with duration and cancellation for permission_denied.
2. In the same session the edit for app_6f41f290 shows Cancelled.
3. In the [standalone plus test](20261215-edge-add-test.md) session the three finished rows show intervals.mk Read, intervals.mk Edited (23758 ms) and make Ran (13854 ms). The completed session was restored after inspection.

The maximum event sequence stayed at 37667 and the UI, runtime and benchmark input inventory matched before and after inspection. No saved request was resubmitted. These Edge checks cover history. The delayed live messages were exercised in the renderer test. They do not establish live timing under real network reordering or editor parity.

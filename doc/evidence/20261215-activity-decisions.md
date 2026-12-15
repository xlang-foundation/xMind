# Browser Activity decisions on macOS

Run `node --test views/browser/tests/layout.test.cjs`. With separate activity and operation IDs the initial regression reported Preparing instead of Review (layout-225.log). The updated layout passed 22 tests (layout-226.log). The new case delays a ready event and an approval snapshot until after executing, then sends an old approval after a denial. It checks the header count, visible state, accessibility label, duration, expandable evidence and final row count for two edits to the same path.

The running service cached its original JavaScript. After an idle restart the response at /ui/layout.js matched SHA-256 c884f6e9cb40cc632aab7491e6c1a876adb7654a546dc9911a8ba28f3368c72c. The cinema preview was restored and its response matched cinema/index.html.

In external Edge, reload the local UI and open Activity in the existing Vue benchmark.

1. Open CLI session 1c569208. Under Run details select the recorded run starting app_a304b011. Expand Finished. The read and edit are separate. The edit shows intervals_test.cpp, Denied and 3309 ms. Its accessible description includes denied. The parent run remains cancelled. Events 35927–35932 contain the approval request, explicit denial, tool failure with duration and cancellation for permission_denied.
2. In the same session the edit for app_6f41f290 shows Cancelled.
3. In the [standalone plus test](20261215-edge-add-test.md) session the three finished rows show intervals.mk Read, intervals.mk Edited (23758 ms) and make Ran (13854 ms). The completed session was restored after inspection.

The maximum event sequence stayed at 37667 and the UI, runtime and benchmark input inventory matched before and after inspection. No saved request was resubmitted. These Edge checks cover history. The delayed live messages were exercised in the renderer test. They do not establish live timing under real network reordering or editor parity.

## Live reconnect during approval

On this Mac in the same C++ benchmark conversation, use external Edge, Default permissions and CantorServe gpt-oss-120b-4080x2. Open Activity, send each prompt once and compare the CLI watch and review IDs with the browser. For each approval, record the time, reload the tab, click the row and deny the proposed operation.

1. “Edit intervals.mk to clarify the comment above the standalone plus sign test. Explain that a sign alone has no digits. Leave every recipe unchanged and do not run commands.” Run 6a0bd6b1e6f94cdab4ff0d97291c7433 restored approval 91d7910292fd71a98eea69830e9702d1 once. Elapsed time advanced from 82 to 88 seconds, but the edit row fell from 12 to 2 seconds. The final denied row showed 27432 ms.
2. After correcting the timer, “Edit intervals.mk to clarify the comment above the minimum signed 32-bit endpoint test. Explain why the expected length is 2147483648. Only change that comment and do not run commands.” Run 4f5c329b824548739e0d580745188bf6 received HTTP 200 followed by chat_provider_error_event. No approval was produced. Edge described an empty or invalid response. This remains a provider diagnostic gap.
3. “Run make -f intervals.mk check and tell me the exit code and test count. Do not edit any source files.” Run c413be33a31546cf9f2388288fa3d860 recorded an empty response followed by one retry. The CLI stopped for approval e4d4f728b8329814aead7525192027d7. The make row advanced from 11 to 14 seconds across reload, matching the quiet time. Request 2 and the single approval persisted. After denial Edge showed one finished make row at 22979 ms and Send returned. The journal showed one admission, one pending operation, one denial and no execution. Pre/post inventories including the C++ files and binaries matched.

The clock uses per-tab, per-workspace storage for up to 100 tool start sequences and receipt times per retained run. No tool arguments are stored by the clock. A new tab or unavailable storage cannot reconstruct an unobserved start. The renderer tests separately deliver early operation events with matching IDs in distinct runs and late tool results after settlement.

The first layout regression failed with two Preparing rows (layout-228.log). The first broader invocation lacked the built asset path (layout-230.log). With XMIND_BROWSER_TEST_ASSETS pointing at the installed UI, Node tests for layout, controller, connection and stream-deadline passed 208/208 (layout-234.log, matching input digest 36fd056264b73ddb630698520a23489af2a5a4672d39786f7e00602fdb8953e1). The live browser used integrated assets including existing local changes. Served browser.js and layout.js were compared byte for byte with the workspace after restarting the idle service and restoring the preview.

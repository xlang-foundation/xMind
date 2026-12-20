# Stop during a model wait with a queued edit

## Failure and fix

In Linux ARM64 trial switch1450, the provider received the request and
Edge never displayed the model clock. A diagnostic repeat passed. Trial
switch1452 then recorded a run start 337 ms and a request start 341 ms
ahead of the receiving browser. Both events arrived. The browser rejected
the timestamps permanently and showed only observed time. A new renderer
test and an Activity test both failed before the change.

The editor and browser now retain a valid start up to one second ahead.
They wait for local time to reach that timestamp before displaying the
clock. The matching attempt retains its limits. Larger future timestamps
are rejected, and an interrupted request cannot reappear on a later tick.
This change affects presentation only. Provider deadlines are unchanged.

## Edge workflow

Run [queue-stop](../../Tools/queue-stop.mjs) with the private development
runtime and SDK described in [source review](20261220-source-review.md#cli-search-coverage-and-replay).
Use `node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" queue-stop`
in the existing benchmark state directory. For Linux run the
`handoff-queue-stop` case of Tools/check-linux-web.zsh with --contracts.
Here the Linux VM used the focused guest with current runtime and UI
overlays. The provider was a controlled local TLS peer. Edge 159.0.4402.72
ran on the Mac for both platforms.

The first request waited for headers. Edge queued a file creation,
reloaded, checked the queue ID, selected run, model limits and Stop scope,
and clicked Stop. The next turn started in the same session. Invoking the
old Stop control again issued no request. Edge denied the file creation
and sent a third prompt. The peer verified that the original connection
closed before recovery. The CLI and journal recorded two cancellations
and one completion, one claimed queue item and one denied operation.
No file was created. The Mac Vue and nested Git checks were unchanged.

| Runtime | Session | Request start relative to browser receipt | Stop pending | Successor selected |
| --- | --- | ---: | ---: | ---: |
| Mac | `464172ea1c5d5a1105e61aa5a3a22167` | −23 ms | 25 ms | 474 ms |
| Linux 1 | `3f8e1eed18b023a1460867496f6d090d` | −474 ms | 22 ms | 1,004 ms |
| Linux 2 | `d7c8983faebb29da81b363f9ab5ae6ec` | +62 ms | 39 ms | 969 ms |
| Linux 3 | `8970a317b96751ca0dc14fcd14170681` | +92 ms | 21 ms | 971 ms |

Times start just before the automated click. Pending measures the returned
click with an immediate disabled Cancelling control. Successor selection
measures the visible change of run ID. The journal checks final outcomes.
These are focused development runs. Live generation and release qualification
remain open.

## Automated checks and deployment

The first broad invocation missed the browser asset path and embedded
fixture settings. The second supplied only the assets. They failed 118 and
21 tests respectively. Using the existing xlang3 runtime, ASGI host and UI
as in [the configured run](20261219-stream-metrics.md), all 1,274 Node
tests in the browser and editor test directories passed without skips.
The input inventory and all 16,198 file hashes matched after the run.
The idle Mac service restarted on port 56384. Served script bytes matched
the tested files and Edge reconnected to the benchmark with Send enabled.

| Asset | SHA-256 |
| --- | --- |
| chat.js | `d0eb0ad5cc3bde5d768bb760913e7327e6d6b0f9460e731e1fef9f7ecc1bf38e` |
| layout.js | `b5e23b402c02e806e360cca0123cf213fb73b23f88f9458aea0d08644916c5f3` |

## Stop request and acknowledgement loss

A separate Edge run exposed a transient warning. When a Stop POST never
reached the runtime, the next poll replaced the failure text with
“running” and “Waiting for model…”. The selected request was still waiting.
The shared renderer now keeps an alert for that run alongside normal
progress. A new Stop attempt, settlement or leaving the run clears it.
A stale error cannot move the alert to the next run. The warning is local
to the view. Reload reads the current state from the runtime.

Set `EDGE_TEST_STOP_LOSS=1` when running the queue-stop checks above.
The browser aborts the first POST before delivery. Check the alert after
the next status update, the unchanged queue ID and one attempted POST.
Explicitly click Stop again. At the response stage, Edge observes HTTP 202
and drops the acknowledgement. Require STOP ACK LOST 202 in the console.
Only the two clicks targeted the original run. No automatic POST followed.
The selected run changed, its alert cleared, the queued edit required
approval and Deny prevented creation. The third turn completed. The
journal and CLI agreed on the three run IDs and one request per turn.

| Runtime | Session | Explicit retry pending | Successor selected |
| --- | --- | ---: | ---: |
| Mac | `d83ca6e3c19bb57c265c4a60ac0236a8` | 38 ms | 516 ms |
| Linux ARM64 guest | `6b6f0519b9ca30aeaf0c35767730edc2` | 30 ms | 1,096 ms |

Edge 159.0.4402.72 on Mac drove both runs using the controlled TLS provider.
The Mac workspace and nested checkout snapshots matched. The updated
chat.js SHA-256 was `5f87f8a50f5750b11997cb0620d34d22c7a76e91aec39875248c095490ae6acb`.

The configured browser and VS Code Node suite passed 1,274 tests with
zero skips. The 16,198-file inventory matched after the run. The idle
Mac service restarted and served the tested chat and layout files.
Edge reconnected to the selected benchmark with Send enabled.

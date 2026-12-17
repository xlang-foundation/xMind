# Activity motion and saved history in Edge on macOS

The shared chat progress dot used to pulse independently of Activity.
Stop could also leave the Activity animation running until the backend
changed state. Three new or extended checks failed before the change.
The shared chat indicator is now static. Activity enables motion only
while running, connected and outside review, input and cancellation.
Each row also has its own freshness and phase checks. Both animations
require the no-preference media query. History uses a static disclosure
arrow.

## Controlled stall and disconnect

From the checkout, use the existing generated UI assets and start the
loopback fixture. This mode holds a second model request open after an
empty reply and serves no real model or workspace.

```sh
export XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui"
node views/browser/tests/reconnect-edge.mjs --retry-progress
```

Open its printed URL in Edge, select Activity and inspect computed
animation names. Chat showed none. The Activity status dot initially
showed activity-breathe. At 15s without an update the visible row was
stalled and the dot showed none. Interrupt only the fixture from its
terminal. Edge displayed Reconnecting to live updates, with motion off,
the original request number and an advancing clock. Close the fixture tab.

## Real history

In the running Mac WebUI reload [the interval session](20261217-live-traffic.md)
and open Activity. Expand Finished for each of the two runs. The following
rows appeared once each. Every dot and SVG path had computed animation
name none. Selecting the latest turn again restored its single row.

| Turn | Action | Visible evidence |
| --- | --- | --- |
| 1 | Read intervals.mk | Lines 1–24, 0 ms |
| 1 | Edited intervals.mk | 21,281 ms |
| 1 | Ran make | Exit 0, 1,180 ms process |
| 2 | Read intervals.mk | Lines 1–25, 0 ms |

The original journal recorded 6,723 ms for the entire command tool
including review. Its [process receipt](20261217-live-ordered-edit.md)
matches the narrower process time shown by Edge. The session still had
two runs. The cinema preview continued serving its original index.

## Verification scope

The 39 layout tests passed. The [configured browser and extension suites](20261217-interval-queue-revision.md#copying-recorded-changes)
passed 1,082/1,082 in 20.66s with no skips or cancellations. The tracked
browser and extension inputs, UI assets and fixture executable matched
before and after. Local log motion-full-80.log. The Mac served these
SHA-256 values.

| Asset | Digest |
| --- | --- |
| layout.js | b8590dafecd2c5433beaf79adada74028c5383ebaacecf67e78deba6bab0a11b |
| layout.css | 376f3f8180dde03383fff8ca07ef3f583ae67911bb937597139ca21c7bcf1e68 |
| chat.css | 8651ff92bb5f7edeb4bbb41fadac7cf74722b773932dfbd0bf81724871592958 |

The reduced-motion check inspected parsed CSS rules. The system setting
was unchanged. Cancellation used renderer events. The installed VSIX
predates this style change.

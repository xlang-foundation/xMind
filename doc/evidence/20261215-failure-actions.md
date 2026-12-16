# Reviewing a failed run

A failed response can follow a completed edit or a command with a nonzero
exit. The failure card summarizes saved operations owned by the selected
run. **Review** opens the corresponding Activity section and focuses the
record. It does not select a permission decision or execute a tool.
The summary describes historical outcomes. It cannot establish the current
contents of a file or the absence of side effects.

## Reproduce on the retained Mac benchmark

With the matching local API token in `XMIND_AUTH_TOKEN`, use the API port
of the idle Vue benchmark service. Run from the checkout with Node and
the editor dependencies installed.

```sh
d=.agentflow/macos-web-capability
node Tools/check-failure-actions.cjs "$port" "$d/vue-benchmark.sqlite" "$d/ui/index.html"
```

The [replay checker](../../Tools/check-failure-actions.cjs) reads failure
events from SQLite in read-only mode and retrieves operation records from
the loopback API. It drives the shared renderer and browser layout in
JSDOM. It switches to Files before each review and checks the Activity
panel and the focused operation ID.

| Saved run prefix | Failure | Recorded actions |
| --- | --- | --- |
| 64c533d1e5d1 | Provider timeout | Edited intervals.hpp |
| e10aa63786f8 | Incomplete reply | Edited intervals.mk |
| app_0da48a84 | HTTP error | Two distinct commands each exited 1 |
| 494155d23b08 | Provider timeout | Command exited 0 |
| 3c3252d88418 | Uncertain process effect | Timed out. The saved operation had since been reconciled. |

All six review clicks reached the expected operations. Only the initial
ready message reached the host. Database counts stayed at 653 runs,
326 operations and 44,016 events. The first standalone invocation used
the wrong relative dependency path. After correcting it the checker passed.

The [nine Node suites](20261215-edge-draft-recovery.md) passed 775 tests
without skips in layout-459.log. The renderer tests cover both event
orders, duplicate snapshots, changed outcomes, foreign operations,
unverified paths, stale controls and private output. The served script
matched the tested checkout. This verifies a Mac development deployment.
Interactive Edge and installed editor checks remain open.

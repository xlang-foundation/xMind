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

## Edit the original prompt after a failure

The Mac service now returns run and session IDs with each turn's metrics.
The shared renderer matches the selected failed run to its first user
message in the loaded transcript. **Edit prompt** copies only its text into
an empty composer. If the message is on an earlier page, load older history
first. Reattach files and review completed operations before sending. The
button cannot approve or submit work. Pending submissions, unresolved
receipts, existing text and attached files prevent replacement.

On the same Mac the service update stopped and restarted only the owned
Cinema preview. The two administrative turns were `app_a248bad9bbdb` and
`app_08ac2efb92a7` (prefixes). The new native executable SHA-256 was
`8e37e998fa4829ac0cded9e5f6a615dfeadeb8ab752b4cb6ad476bd25ebf7b91`.
The served chat script SHA-256 was
`cefa54750476fb6e09477fe9f597edac9b02ea2be03a1661aa1bc40eb01dbe79`.
The integrated build included pending changes. Seven focused native tests
and the subprocess suite passed in `refactor-473.log`.

Repeat the replay command above against that backend. The first attempt
encountered HTTP 404 for a deleted session. The revised verifier expects
that rejection and never restores deleted prompts. Its initial expanded run
closed JSDOM before the final mutation observer drained. Waiting for that
callback fixed the teardown error. The final verifier checked six review
buttons across the original five operations scenarios, then compared all 84
available failed prompts to the stored user messages, loading 26 earlier
pages. It preserved a nonempty draft in each case. Only the initial ready
message reached the host. Counts before and after were 655 runs, 327
operations and 44,032 events.

The working tree passed 680 editor tests. The initial browser run lacked the
asset directory. With XMIND_BROWSER_TEST_ASSETS pointing to the installed
UI, all 243 passed. A separate Git export of the view files at tree
`a700fb046b8bf0cda9fa7fa90ea821e36ccbeab4` passed 674 editor and 242
browser tests with zero skips. The [inventory](../../Tools/view-contract-inventory.mjs)
now checks these staged counts. Both inventory tests passed. The export's
sources, dependencies and built assets retained aggregate SHA-256
`d4ff7c8c0ec40a3a268f3487d4b925eedb05be300805899172e528b6866ee86d`
across the suites. The staged renderer passed the same 84-prompt check.
These are DOM and loopback checks. The Mac screen was locked, so this
button still needs interactive Edge verification.

## Direct recovery outside the loaded transcript

A subsequent Edge test exposed a paging gap. On the previous build,
**Edit prompt** restored the 326-character command prompt from run
`app_0da48a84` and preserved a typed Unicode draft. For the older
interrupted run `app_e687b03f` the button remained absent even after
loading one additional page.

The updated shared history pager reads the earlier user message on demand
using the selected session and the failed turn's saved sequence range. It
uses a real later message as the exclusive cursor. It reads at most 1,000
messages and does not change the existing paging cursor. If the message
cannot be confirmed, load older history manually and retry. The renderer
checks the request ticket, current selection, attached files and draft
revision again before inserting text.

The updated replay command above restored 84 prompts including 30 outside
the initial page. The read-only check observed 655 runs, 327 actions and
44,032 events before and after. The application posted no new work.

The integrated Mac workspace passed 682 editor and 244 browser tests
(`ui-478.log`). The Git export of the view files from tree
`1b631177b94c45e983f580cdb824597b66d99579` passed 676 editor and 243
browser tests with no skips (`staged-view-479.ext` and `staged-view-479.web`).
Both reviewed test counts passed the inventory check. The aggregate hash
of sources, assets and dependencies remained
`0abaeee96e032413b3aa32fe30d0ec3ec8d8c487f22e644c568658125f50fdb6`.

The running server still served the earlier script bytes after file
replacement. Restarting the idle service and its own preview loaded the
updated scripts. All served scripts matched the integrated source files.
The corresponding preview stop and start runs had prefixes `app_ec645685`
and `app_50780de1`. The native executable stayed unchanged.

In external Edge on this Mac, reloading the same conversation restored
the selected interrupted run. One click copied its 222-character C++ test
question into the composer. The count of visible message fork controls
remained 11, the older-history control remained available and no submission
occurred. After clearing that test draft, the earlier timeout run
`b74d74a4710b44d88fb939bab3496a2c` supplied a second recoverable prompt.
Both runs belong to session `3d0573ef8d9175829290c10f45999d73`. No hidden
provider context or previous attachments are copied by this feature.

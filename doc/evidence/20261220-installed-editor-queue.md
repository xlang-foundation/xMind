# Holding queued edits across the installed editor and CLI

A real VS Code sidebar and the native CLI used the same Vue benchmark
session. A loopback TLS peer withheld the first answer until both clients
had queued a file creation. It then returned HTTP 503. The sidebar
showed the failure. The CLI listed the first request with
`previous_turn_failed` and the second with `earlier_prompt`.

After opening another conversation and switching back, the sidebar still
showed both items. The CLI cancelled the first. The remaining item
moved to the front and stayed held because the earlier turn had failed.
Repeating its enqueue with the original request ID returned the hold.
The sidebar cancelled it and offered its exact text for editing. A late
CLI enqueue with that ID exited 1 with empty stdout. A point lookup
confirmed cancellation. A new question completed in the same conversation.

Both native journals showed exactly two cancelled inbox records, each
with its original ID and text and no run ID. There were two turns, one
failed and one completed. Neither queued edit entered user history or the
second model request. No effect operation was recorded and neither target
file appeared. The graphically installed Linux extension also passed its
upgrade, rollback and removal checks.

| Target | Trial | Session | Failed turn | Completed turn |
| --- | --- | --- | --- | --- |
| Mac ARM64 | editor1676 | 5e3a4d7e72487d92dd39835210567d39 | b458c035a6644f62a644597852e4b1f6 | 5145b01f50a64cc2a68e8776eade4e4d |
| Linux ARM64 | sidebar-20261220T163840Z-62940 | 4314ee82b38ca5fffc9057ae02cc3695 | 940adf7f53744adcaa2fc4a19ff0d45d | 5d960f02a3d0482aa5ad9cb5c209d1a0 |

## Reproduction

Use the [installed editor setup](20261220-installed-catalogue-delay.md)
with version 0.1.170, EDITOR_TEST_QUEUE=1 and EDITOR_TEST_DELAY unset.
Run the Mac discovery scenario and the Linux graphical launcher separately.
Use the [overlapping discovery runtime builds](20261220-catalogue-delay.md#overlapping-requests-before-the-first-response)
(xmind-handoff-only and linux-xmindcat1663). The Linux run used the
0.1.169 predecessor. Require EDITOR HELD QUEUE PASS and HELD QUEUE
JOURNAL PASS. The before and after input checks matched on both.

Three earlier Mac trials failed in the test driver. Editor1673 counted a
cancelled draft offer as a queued row. Editor1674 parsed empty stdout on
the expected rejection. Editor1675 tried to call an optional usage
fixture on the new peer. These logs were preserved. The implementation
under test stayed unchanged. This check covers a controlled outage and
conversation switch. A live dispatch across a full editor restart still
requires separate evidence.

## Failure while the installed editor is closed

With EDITOR_TEST_QUEUE=restart the first response stays pending until
the installed VS Code process exits successfully. The native runtime
stays up. The CLI first observes both queue IDs without holds. The test
then releases the HTTP 503 and checks the two hold reasons through the
CLI before starting a new editor process. On both systems the new
process showed the same session, failed run, HTTP status, queue order
and original request IDs without manual selection. The cancellation,
late enqueue rejection, draft and final journal checks above passed.
The bootstrap supplies the backend connection on both launches, so this
does not test persistence of editor credentials.

| Platform | Trial | Session | Failed turn |
| --- | --- | --- | --- |
| Mac ARM64 | editor1678 | 1447c7196917e906a1a7d71b113c526a | 568315b3a452423ba269f83f445436b3 |
| Linux ARM64 | sidebar-20261220T164047Z-64590 | 692dd99b46729225ad024da16d807d41 | 0ad1a2b7e7894ebf96c4033682f99662 |

Input inventories matched. These were controlled provider failures.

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

## Approving queued code after an editor restart

Use the same runtimes and installed VS Code 0.1.170 with
`EDITOR_TEST_QUEUE=review`. The first editor sends a question and
queues a request to write a small sum function and its tests in the
existing Vue benchmark. Only after the editor process exits does the
controlled provider finish its first answer and propose a file creation.
The native backend stays running. The CLI checks the original inbox ID,
its claimed run and the exact proposal. The file must still be absent.

The second process must restore that session and queued run without a
manual switch. Under Default access the test verifies the proposal ID
and exact new file contents, approves creation and separately reviews
the absolute executable and literal arguments for
`node --test queued-sum.test.cjs`. Both tests must pass. The driver
checks the model's tool receipt, verifies both approved operations
against the journal and runs the two tests independently. The Mac
driver only removes the temporary file when its contents match the
fixture. The Linux VM discards its temporary storage on shutdown.

The TLS fixture supplies the source, proposed actions and answer. This
checks the editor, native runtime, actual command execution and approval
flow. Live model generation is still required for qualification.

Initial two-launch trials editor1680 and
sidebar-20261220T164312Z-66293 passed. The extended trials also compare
expanded request rows with SQLite and CLI usage. The first turn has
one request. The queued coding turn has three.

| Request | Input | Output | Cached input |
| --- | ---: | ---: | ---: |
| Initial answer | 101 | 10 | 0 |
| Create file | 102 | 11 | 35 |
| Run tests | 103 | 12 | omitted |
| Report outcome | 104 | 13 | 64 |

The coding turn must show 309 input, 36 output, 345 total and ≥99 cached.
The session must show 410 input, 46 output, 456 total and ≥99 cached.
Only 307 input tokens have corresponding cache counts. The check compares
the CLI rate to 99 / 307, request durations and time to first token to
the journal, and model time and total turn time to the sidebar.

| Platform | Trial | Queued run | Model time | Total turn time |
| --- | --- | --- | ---: | ---: |
| Mac ARM64 | editor1682 | ae99d9e16b637dfb62e728ffd0324c91 | 580 ms | 2693 ms |
| Linux ARM64 | sidebar-20261220T164419Z-67854 | 382f8e17ae78bd578d1de7140c8f32a0 | 1251 ms | 5266 ms |

Both trials passed with matching input inventories. Times include the
deliberate wait for the first editor to close. Total turn time also
includes review waits. These figures do not measure live provider speed.

After adding the review path, the failure-while-closed scenario passed
again on Mac (editor1684) and Linux (sidebar-20261220T164507Z-69401).

## Changed command inputs

With extension 0.1.171, use the two-launch procedure above with
`EDITOR_TEST_QUEUE=changed`. The CLI approves creation while the editor
is closed. Once the command is awaiting review, the driver verifies
its arguments and the file contents, then appends a comment to the test.
The restarted editor approves the same command. The edited file must
survive, the operation must fail before dispatch, and the CLI must report
`command_input_changed` for the failed turn. Only three requests can
reach the controlled model. Repeat with `EDITOR_TEST_QUEUE=review`
and unchanged input to check that execution and both tests still work.

Mac trial editor1686 reproduced the defect. Operation
`b3e2410fbc2ca51be8bb03c7fb68fc58` executed the changed file and exited
zero. In editor1690 the operation stopped correctly but CLI usage omitted
the reason. Rebuilding all consumers of the watch protocol resolved it.

| ARM64 platform | Changed trial | Rejected operation |
| --- | --- | --- |
| Mac | editor1692 | 587f631d9e0154ad7f26ec831a20e5f8 |
| Linux guest | sidebar-20261220T165408Z-75936 | f5573d939e69d900c349e0abccefda12 |

Mac test runtime SHA-256 was
`596570dc10fb1eab82fe06fcd8db78e3ca584d28359bc36e03816cc7673a0081`.
Linux guest runtime SHA-256 was
`5fb82d0c0f9e470a8008efb651e9adec428f671b399849c843e964aa4137590b`.

The unchanged controls passed in editor1693 and
sidebar-20261220T165449Z-76426. Both approved the command, completed
the two tests, repeated the tests independently and checked usage.
Both Linux trials also verified the installed extension files, rollback
to 0.1.170 and removal. The shared browser and extension suites passed
1,284 tests with zero skips in suites1700.

The POSIX check covers literal workspace file arguments to
`run_command` already observed in this turn. It does not interpret
shell scripts, expand options or discover dependencies. A file could
still change between verification and the process opening it.

Regular Mac runtime xmind1697 SHA-256
`902f033cb07b11cd0374b6f4b3237404f414064f3390b88aaf047ee1b5ad24fb`
passed the application CLI contract (mac1698) and the separate Edge
MCP deny and allow checks (mac1699). Accessibility was unavailable.
After an idle restart with both database counts preserved, headless
Edge 159.0.4402.72 connected to the Vue workspace on port 56384.
In live1702 the catalogue request returned HTTP 504 after 30.1 seconds.
The selected model remained unchanged, Send stayed enabled and retry
was available. This check sent no inference request.

## Recovery after rejection

The extended `EDITOR_TEST_QUEUE=changed` scenario submits a third
message in the restored sidebar after the failed run becomes visible.
The user asks for the final comment without running or editing the
file. The controlled provider requests a fresh read and checks the
returned contents byte for byte, including the new comment. It rejects
unanswered tool calls and orphaned results in either follow-up request.
The sidebar must show the quote with the failure banner cleared. Open
a new session, switch back and verify the selected run and usage again.

The CLI must retain `command_input_changed` on the second turn.
The journal must still have exactly the successful creation and failed
command. The three turns account for one, two and two requests.
The fixture supplies 515 input and 60 output tokens. Four requests
report 164 cached input tokens in total and one measurement is
unavailable, so the sidebar displays ≥164. These counts exercise
partial reporting independently of live CantorServe availability.

| ARM64 platform | Trial | Completed follow-up run |
| --- | --- | --- |
| Mac | editor1705 | ed56715aab984c5dbf405f48b1edcd93 |
| Linux guest | sidebar-20261220T170027Z-81927 | 56b3c3f156fc4a938d1c502f7b27eb16 |

Both passed on the 0.1.171 installations and test runtimes identified
above. The backend remained running through both editor launches.

## Stop while a command awaits approval

Use the installed sidebar procedure above with `EDITOR_TEST_QUEUE=stop`
and the matching extension version. In the first editor process, submit
a question and queue the sum test request. Once VS Code exits, the CLI
approves the queued file creation and records the pending command's
review ID. Leave the file unchanged. In the second process, inspect
the exact Node argument vector and click Stop on the run that owns
the command. The Stop and Allow buttons must disappear.

After cancellation appears in Metrics, submit the original approval
from the CLI. It must exit 1 with empty stdout. Require a cancelled
operation, no decision actor and a transition directly from awaiting
approval to cancellation in the journal. The prior file creation
must remain successful. The follow-up reads back the first line from
the same file. Reject unmatched tool calls and extra model requests.
Switch sessions and reopen the original session to check usage again.
Expect three turns with one cancellation, no failures, five requests,
515 input, 60 output and at least 164 cached tokens.

The controlled TLS peer supplies the proposals and answer. The native
runtime, CLI, installed VS Code processes, SQLite and workspace file
are real. Both machines use ARM64 and Linux runs in a guest on the Mac.
The backend stays up throughout the editor restart.

| Runtime | Extension | Trial | Cancelled operation |
| --- | --- | --- | --- |
| Mac | 0.1.172 | editor1723 | 5b6ba4efd3dbc1bdd31d29150d0afc7a |
| Linux | 0.1.172 | sidebar-20261220T171620Z-91273 | 628bd8340dc63fef0407dc7fa6a47657 |
| Mac | 0.1.173 | editor1727 | 3f80cb8772c125929f148ea030d6bf9b |
| Linux | 0.1.173 | sidebar-20261220T171725Z-93708 | 1d6224f95ad98891d534b59a5bf91813 |

All four trials passed. Both Linux trials also verified upgrade,
rollback to the prior version and uninstall. The Mac installs used
the isolated benchmark profile and emitted Node DEP0169. The 0.1.173
client digest was
`a5f6ec86cf57f031c29d89ce983c574dd7a142cbae13aa3e672ac6a04553708b`.
The Linux x64 package was built without running it.

As a positive control on 0.1.173, repeat with `EDITOR_TEST_QUEUE=review`.
Mac editor1729 and Linux sidebar-20261220T171818Z-95237 approved the
creation and the command separately in VS Code. The two Node tests
passed in xMind and independently on each platform.

## Pre-existing command input edited during approval

Use the installed 0.1.175 extension with the same discovery and Linux
X11 drivers above. Set `EDITOR_TEST_QUEUE=existing`. The fixture creates
`queued-sum.test.cjs` exclusively in the existing benchmark before the
first turn. The scripted TLS peer proposes `node --test queued-sum.test.cjs`
on turn two without a preceding file tool. With VS Code closed and
approval pending, the driver appends a comment. Approve from the second
editor process under Default access.

Before the fix Mac editor1754 failed with an unexpected follow-up model
request. The retained handoff-26b3b151e4345a25d9f4 journal recorded
run_process succeeded with exit code 0 on the modified file.

| Test | macOS ARM64 | Linux ARM64 guest |
| --- | --- | --- |
| Changed file | editor1757 | gui1758, sidebar-20261220T174010Z-10830 |
| Unchanged control, EDITOR_TEST_QUEUE=review | editor1759 | gui1760, sidebar-20261220T174103Z-12374 |

Both platforms recorded one failed operation with reason
`command_input_changed`. The editor said the command did not start.
Turn three read the new comment. Session switching retained the correct
run and usage (4 requests, 413 input and 49 output tokens). In the
control, creation and command were approved separately and both Node
tests passed inside xMind and in an independent run. Linux also passed
extension rollback and removal.

The additional POSIX check compares identity, size, mtime and ctime for
regular files named directly by workspace command or server arguments.
It does not read file contents or follow symlinks. It cannot cover
transitive imports, paths embedded in flags, parent traversal, paths
absent at proposal, or edits between the final check and process access.
The Mac TLS test binary was 4372d5888faf7945913cab92c6fcbf1cbf0cde5e7ea31d69ea7a9d35eae82ef8.
The Linux binary was c6757b95aaf87780a5d3cb67579809189ba8cbdb241b18b733dd4872554092f9.

Mac application CLI contract mac1761 passed on the regular binary
9ca39af3366066a40daf41e1a9a00024a779419907f9409b8c4d71becaef1c11.
External Edge 159.0.4402.72 passed draft preservation, retry timing,
HTTP history and resume with a controlled 503 on Mac retry1763 and
Linux switch1764. These checks do not establish live inference.
The idle Mac service switched to this regular binary after backups
before1762. Both journals retained their row counts and /ui/ returned 200.

# Windows service shutdown and single-server acceptance

## Service status in the tray and terminal, 2027-01-01

At `37461f7b` the desktop service check retains the last Windows status
from the same observation that verified the owner. A Windows service that
exited with an error and one that stopped cleanly previously looked the
same in the CLI. The companion displayed “Reconnecting” in both cases.

The service contract injected start pending, stop pending, a clean stop,
a failed stop, a failure during discovery, a change of PID during discovery
and a recovered owner. It checked the diagnostic states and tray titles.
Only the recovered owner supplied a usable port. A failed status remains
visible even when a recovery observer can still wait. No result asserts
that Windows will restart the service.

The service and tray contracts passed in 0.11 seconds. All 96 native CTest
registrations then passed in 166.60 seconds. All 7,742 validation paths and
hashes matched before and after. Inventory SHA-256 was
`14f2aee211b252bf98e8803fad2141e77db2ee7b5593d022fe3ec2d7005be526`.
The 101 Node-dependent registrations remained excluded by request.
Packaged xlang3 separately passed 18 workspace and seven storage checks.

The x64 Release executable SHA-256 was
`67ddfca86ea9bceac1e1a84726d2e04770b0c8b093397737a998fe78abbcd083`.
The package matched all 1,730 manifest entries, 31 SDK files and ten icon
sizes. The packaged `server-status` observed the existing portable owner
through `lrpc:17642`. Its PID, generation and Web UI port matched the
earlier ready observation. The Shell reported one icon belonging to that
PID. The duplicate tray test retained the existing window.

The desktop remained on its earlier running image. No Windows service was
installed. Service status transitions were tested with injected inputs.
The live check did not exercise a service failure or render the companion
under a separate login.

## Service lifecycle

The x64 Release build at `bb1c2f7d` separates the Service Control Manager
(SCM) handler from callbacks that close the inbox and stop the listener.
It advances pending checkpoints on actual milestones. This follows
Microsoft's [control handler guidance](https://learn.microsoft.com/en-us/windows/win32/services/service-control-handler-function)
and [status reporting rules](https://learn.microsoft.com/en-us/windows/win32/api/winsvc/nf-winsvc-setservicestatus).
With [non-crash recovery enabled](https://learn.microsoft.com/en-us/windows/win32/api/winsvc/ns-winsvc-service_failure_actions_flag),
a failing stopped status could have restarted the service after an
operator explicitly stopped it.

The lifecycle test used the production controller with a recording status
sink and a simulated owner. A real stop callback waited for release on
another thread while the test verified that the control handler returned.
Repeated stop controls caused a single callback. Both stop and OS shutdown
produced one final stopped status. A cleanup error after shutdown produced
a failing process result while the SCM status still honored the stop.
Failed startup publication, failed readiness publication, an unexpected
normal return and an owner exception all reported failure. The test
checked the exact checkpoint sequence and which controls each state accepted.

No Windows service was registered. The local token was unelevated.
This check did not deliver a real SCM control, write a Windows event,
restart a service, boot Windows or operate another user's session.

## Service discovery during restart

Revision `62017440` keeps the result of the installed service check through
workspace discovery. Previously, a client checked the service PID, discarded
it, then looked up an owner independently. The tray companion used IPC
alone. Now both clients check the Windows service PID before and after
the xlang3 observation. A service change invalidates the sample, including
the Web UI port. Workspace connection checks the same PID and generation
again under the store locks without waiting there for scheduled recovery.

The native service contract injected service transitions during the IPC
probe. It checked replacement of PID 712 by 713, reconnection to the new
generation and port, mismatched PID, zero generation, intentional stop,
failure and start pending. The stopped and pending cases skipped IPC.

On this machine no service was installed. The exclusive test started four
fixture processes and used the actual service lookup and xlang3 endpoint.
The tray lookup observed portable owner 35572 with generation
`1798781480651766800`. Both installed-only lookups returned empty.
Three contenders observed the same owner and discovery returned offline
after exit. This test opened no tray or browser.

All four focused contracts passed in 0.90 s. The full x64 Release native
inventory passed 96/96 in 154.68 s. The 101 Node registrations remained
excluded. All 7,731 input paths and hashes matched before and after.
Inventory SHA-256 was
`aa055aa5975147a10f75176c4bb97d06eeb91598ce2afd98555692bdab9b2dbb`.
The build emitted C4819 and C4996 warnings. All 1,730 package entries
and ten icon frames matched. The executable SHA-256 was
`5f7401e8bfb5e02671c1ca56534586c95345846709591a466e566aadd9ef0198`.
The desktop app stayed closed.

## Acceptance by gate

The references below are results from the revisions named in each record.
The current native run does not repeat old desktop exercises. No settled
model run was replayed.

| Gate | Available Windows evidence | Remaining live checks |
| --- | --- | --- |
| Packaging and ABI | [Packaged client](single-server-workspaces-windows-20261231.md), [SDK generation checks](single-server-ipc-windows-20261231.md), [SDK file pairing](single-server-sdk-pairing-windows-20261231.md) and [version rejection](single-server-faulted-startup-windows-20261231.md) | Installed service image and desktop client in separate sessions |
| Startup race | [Two cold clients and duplicate serve calls](single-server-workspaces-windows-20261231.md), [five fixture rounds and simultaneous packaged startup](single-server-startup-race-windows-20261231.md) verified one owner. The packaged test also verified one Shell tray icon after a duplicate tray request. | Portable Windows startup passed. Installed service and cross-session checks remain separate. |
| Faulted startup | [Packaged discovery with controlled peers](single-server-faulted-startup-windows-20261231.md) covered slow, silent, occupied, mismatched and crashed hosts | Actual service initialization failure under SCM |
| Storage | [Earlier live move](single-server-storage-windows-20261231.md), [review and missing databases](single-server-storage-review-windows-20261231.md), [interrupted publication and NTFS to ReFS round trip](single-server-storage-recovery-windows-20261231.md) and [rendered Edge preview](single-server-edge-reconnect-windows-20261231.md) | The rendered preview was cancelled before copying. The live move is a separate test. |
| Shared activity | [CLI detach and Edge review](single-server-shared-clients-windows-20261231.md) preserved IDs and updated the open view | Live client reconnection after an installed service failure |
| Isolation | [Folder selection](single-server-workspaces-windows-20261231.md), [active work during a switch](single-server-workspace-switch-windows-20261231.md), [two Edge tabs and upgrade recovery](single-server-edge-reconnect-windows-20261231.md), [app grants](single-server-app-grants-windows-20261231.md), [browser scope](single-server-browser-scope-windows-20261231.md) and [owner model defaults](single-server-owner-models-windows-20261231.md) | A second Windows user and separate interactive sessions. The Edge run waited for a human decision during the switch. |
| Parallel goal | [Branches, join, cancellation and stale evidence](single-server-parallel-goals-windows-20261231.md), [admitted revision at the model boundary](single-server-goal-context-windows-20261231.md), [dispatch after a revision](single-server-goal-dispatch-windows-20261231.md), [Full access during cancellation](single-server-goal-access-windows-20261231.md) and [live GPT-OSS proposal and review in Edge](single-server-model-review-windows-20261231.md) | The review identified missing sign-off but incorrectly described pre-existing inputs as generated files. |
| Recovery | Separate [worker](single-server-worker-crash-windows-20261231.md) and [owner](single-server-interrupted-command-windows-20261231.md) crashes, [approval recovery](single-server-approval-windows-20261231.md), [queue recovery](single-server-dispatch-windows-20261231.md) and [lost replies](single-server-receipts-windows-20261231.md) | Recovery with a real installed owner and attached clients |
| Service lifecycle | [Portable recovery](single-server-windows-service-20261231.md), [observer retry](single-server-observers-windows-20261231.md), [desktop discovery](single-server-desktop-discovery-windows-20261231.md), [service token checks](single-server-service-token-windows-20261231.md) and the controller test above | Boot, service and worker privileges, automatic restart, throttling, intentional stop and interactive reconnection under SCM |

Linux and macOS remain unverified. The [POSIX handoff](single-server-ipc-windows-20261231.md)
records the stopped Linux prerequisite build and separate OS acceptance
steps. No platform-wide support claim follows from these Windows checks.

## Earlier build and inventory at `bb1c2f7d`

The initial test compilation lacked the standard chrono header. After that
correction the focused service, IPC session and owner contracts passed in
2.52 seconds. The x64 Release build emitted code-page and deprecation
warnings. All 96 native Windows tests matched the CTest inventory and
passed serially in 154.42 seconds. The 101 Node-dependent registrations
were excluded by request. All 7,728 validation paths and hashes matched
before and after execution. The inventory SHA-256 was
`7a82152d7eb8980a59bbc56d00668f621e2176e4612bfc1a7913f75a9025a55c`.

The executable SHA-256 was
`0a0521983f073a3cb4f7af4b860f9b55900f04e9726b42b9378ef6c635bbb2ab`.
The package matched all 1,730 manifest entries and ten embedded panda
icon frames. The desktop app stayed closed. Windows reported no xMind
process or tray window and no listener on the previous UI port.

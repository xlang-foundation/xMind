# Windows service shutdown and single-server acceptance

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

## Acceptance by gate

The references below are results from the revisions named in each record.
The current native run does not repeat old desktop exercises. No settled
model run was replayed.

| Gate | Available Windows evidence | Remaining live checks |
| --- | --- | --- |
| Packaging and ABI | [Packaged client](single-server-workspaces-windows-20261231.md), [SDK generation checks](single-server-ipc-windows-20261231.md) and [version rejection](single-server-faulted-startup-windows-20261231.md) | Installed service image and desktop client in separate sessions |
| Startup race | [Two cold clients and two duplicate serve calls](single-server-workspaces-windows-20261231.md) retained one owner. The [four-process fixture](single-server-startup-race-windows-20261231.md) forced simultaneous offline observations in five rounds. | Simultaneous cold start of both packaged serve calls alongside both packaged clients |
| Faulted startup | [Packaged discovery with controlled peers](single-server-faulted-startup-windows-20261231.md) covered slow, silent, occupied, mismatched and crashed hosts | Actual service initialization failure under SCM |
| Shared activity | [CLI detach and Edge review](single-server-shared-clients-windows-20261231.md) preserved IDs and updated the open view | Live client reconnection after an installed service failure |
| Isolation | [Folder selection](single-server-workspaces-windows-20261231.md), [app grants](single-server-app-grants-windows-20261231.md) and [browser scope](single-server-browser-scope-windows-20261231.md) | Second Windows user, separate interactive sessions and workspace switching during active work |
| Parallel goal | [Branches, join, cancellation and stale evidence](single-server-parallel-goals-windows-20261231.md) plus [admitted revision at the model boundary](single-server-goal-context-windows-20261231.md) | Live model task proposals and evidence review |
| Recovery | Separate [worker](single-server-worker-crash-windows-20261231.md) and [owner](single-server-interrupted-command-windows-20261231.md) crashes, [approval recovery](single-server-approval-windows-20261231.md), [queue recovery](single-server-dispatch-windows-20261231.md) and [lost replies](single-server-receipts-windows-20261231.md) | Recovery with a real installed owner and attached clients |
| Service lifecycle | [Portable recovery](single-server-windows-service-20261231.md), [observer retry](single-server-observers-windows-20261231.md) and the controller test above | Boot, automatic restart, throttling, intentional stop and interactive reconnection under SCM |

Linux and macOS remain unverified. The [POSIX handoff](single-server-ipc-windows-20261231.md)
records the stopped Linux prerequisite build and separate OS acceptance
steps. No platform-wide support claim follows from these Windows checks.

## Build and inventory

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

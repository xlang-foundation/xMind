# Recovery of a claimed inbox prompt on Windows

A server could persist a prompt and assign its run ID, then exit before
the worker entered the runner. Startup previously treated that root like
an interrupted execution. The native repository now records an unused
dispatch in the same transaction as the message, claim and execution
budget. It removes the record before invoking the worker.

## Validation boundaries

The tests used temporary xlang3 SQLite stores. Reopening the stores at
controlled transaction boundaries exercised the real startup recovery
code. The cases included the following.

* An untouched root survived two restarts, including a restart after
  readmission while waiting for a worker. Its original run ID, message,
  budget revision and single queue event survived without duplicates.
* A root with a consumed dispatch record failed after restart even though
  it still had queued status. A second dispatch claim was refused.
* Changed model identity, budget, execution authority, access and goal
  revision prevented recovery. Changing the goal or access during the
  post-recovery wait also prevented dispatch. A dependent input stayed
  held after a failed admission.
* Cancellation of a recovering root succeeded once. A repeated request
  could not claim or retire that same recovery again.
* A separate Windows test used the production AgentRunner for admission,
  reopened the database and passed the restored claim through AgentService.
  A recording worker verified that the dispatch had already been consumed.
  It executed once and completed the original run. A final reopen returned
  no pending input or recovery. No provider request was sent.

This applies to workspace-bound inbox claims with a recorded execution
identity. Direct submissions, pre-existing claims without proof of an
unused dispatch and already executing operations remain subject to their
existing interruption rules. The checks did not start the desktop app,
simulate an installed Windows service crash, or invoke a live model.

## Build and inventory

The MSVC x64 Release build at `7b9f3977` passed the expanded inbox
contract in 10.06 seconds. The serial native suite matched the generated
inventory and passed 96 of 96 commands in 159.97 seconds, including
the inbox test in 9.98 seconds. The 101 Node-dependent registrations were
excluded by request. The pre-test and post-test inventories of 7,720
inputs and binaries matched at SHA-256
`d8d8b15fdaf1ad5c3dddf45e4515d28e3a0238ec84ced75720292fd1fee7dbe4`.
MSVC emitted code-page, deprecation, conversion and shadowing warnings.

The packaged executable SHA-256 was
`835f3817155eaebe46a1ee52fd07be337f791beafae1c5e2d50b14817c35d48d`.
All 1,730 manifest entries and ten embedded icon frames matched. After
testing, Windows reported no xMind processes, no tray window and no
listener on the prior UI port. The desktop service remained closed.

# Session goal validation on Windows

The x64 Release test used native revision `d8c9cc23`, xlang3 SDK
`36c72701`, local xlang3 IPC and a disposable workspace. The packaged
`xmind.exe` SHA-256 was
`e14e038073d28349727a8f182dadfc54f2e2b77c9e53dbf83c41f03b4a6860ac`.
The CLI and browser used the same backend. No provider was configured and
no inference or user workspace was involved.

## Native contracts

All 96 native CTest cases passed in 155.02 seconds. The other 101
registered tests require Node and were excluded by user instruction.
The native commands matched the generated inventory after accounting for
the hidden Windows launcher. The input and binary inventory SHA-256 was
`3de562f3c57c1087b60595f8a5f7ec5b0c56047d0b5d45660536b4c06bf88070`
before and after the run. The new goal test is registered independently
of Node detection.

The test ran two read_file tasks, reached a human gate, revised the goal,
rejected stale input and cancelled the old graph. A second graph ran two
reads and a dependent join. An explicit review had to name completed
nodes in the same graph. An accepted review survived database reopen.

A separate controlled interleaving held two children in running state
at the persistence boundary, revised their goal, cancelled one and recorded
a late completion from the other. The old join could not start. A stale
admission rolled back without creating a run or an attempt. This exercises
the repository race without claiming a timed interruption of a live model.

## Packaged client checks

* The CLI created a session, observed revision zero, saved revision one
  and ran a registered graph. After both reads it paused for review.
  Saving revision two cancelled the first graph. The historical response
  retained both completed reads and the cancelled gate.
* The second graph returned the contents of all three fixture files.
  The goal was in review until accepted. Submitting the first run as
  evidence for revision two failed with exit code 1. Accepting the second
  with the left and join nodes completed the review.
* After an identity-checked stop of the idle test owner, the next client
  started a different generation on the same endpoint. Both goal responses
  matched their earlier bytes. The console takes `cli` before connection
  options. A trial with `cli` after the options was rejected. The supported
  `xmind cli [options] --resume SESSION` command showed the current goal,
  all three tasks and the superseded revision via `/goal`, `/tasks` and
  `/goal 1`.
* Edge initially displayed the serialized objective and criteria. The
  shared chat renderer now uses the explicit goal revision to show a heading,
  objective and ordered criteria. The test workspace used the supported
  backend upgrade to load the new asset. Edge showed both revisions, the
  cancelled first run, the selected completed second run, and all three
  completed nodes under Activity. Both CLI responses remained byte-identical.
  The native inventory remained unchanged. The 1,730 manifest files matched
  in the package and the upgraded runtime. Only the isolated owner was retired.
* Windows extracted distinct icon resources at 16, 20, 24, 32, 40, 48 and
  64 pixels. All ten PNG frames through 256 pixels matched the executable.
  The 16-pixel corner alpha was 6/255 and other checked corner samples were
  transparent. Edge loaded the 64-pixel asset at 24 by 24. A background
  screenshot timed out, so this browser check used the rendered DOM.

This verifies explicit goal control and restored history. Model-driven
decomposition, automatic review, live detach and reconnect during execution,
installed-service failure recovery, other OS users, macOS and Linux remain
separate checks. The existing desktop tray was left running.

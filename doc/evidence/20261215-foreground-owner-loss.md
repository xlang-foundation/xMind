# Foreground command cleanup on owner loss

On macOS arm64, a hard backend exit left an approved foreground command and its descendant alive. The original failure is in foreground-test-red.log. The command fixture bounds its own lifetime to 12 seconds. After the fix, the same test observed the command, descendant and entire process group gone and recovered the interrupted operation as uncertain.

## How it works

Before dispatch, the POSIX launcher starts a copy of the current executable as a process group leader. This guard accepts a private Unix socket on standard input and receives an empty environment. It takes no target PID or command arguments. A ready byte confirms the guard has started. The backend spawns the approved foreground executable directly into that group with its original arguments and output pipes. This keeps the command PID and wait status available to the backend.

On normal exit the backend releases the guard. If its owner dies, the guard observes socket closure and terminates its own group. An unexpected guard disconnect during execution also causes the backend to retire the group. Cancellation and timeouts use the group ID separately from the command PID. The guard cannot undo filesystem writes. Recovery keeps the operation uncertain and retains the failed turn for inspection.

Persistent servers follow the [separate service lifecycle](20261215-service-recovery.md). A process deliberately leaving its assigned group can evade group cleanup. This mechanism provides no sandbox and cannot prove the absence of external side effects.

## Reproduce

Run from xMind using the configured Mac build. CTest uses the native build directory for temporary fixtures. The owner-loss test forks an isolated owner before opening its database, waits for both command PIDs and the group ID through the journal, kills only the fixture owner and verifies retirement before reopening the database.

```sh
d="$PWD/.agentflow/macos-web-capability"
cmake --build "$d" --target xmind xmind_posix_commands_contract -j 4
ctest --test-dir "$d" -R '^native_posix_(commands|owner_loss)_contract$' --output-on-failure --repeat until-fail:3
```

For the background regression, repeat the completed-turn check from the linked service procedure with the current executable.

## Results

* The initial owner-loss test failed with a surviving foreground process. The revised test and the broader native command contract each passed three consecutive times in foreground-ctest-1.log. The latter includes approval, denial, file creation conflicts, paged diagnostics, a failed command, service management and cancellation of a running tree.
* Build input lists matched before and after foreground-build-2. The CTest inventory digest matched at `aa1372145fa45eaf2cf0941aa6599d9f73df83f245f7907d04c2414c4eaa8226`. The build included earlier pending command and file changes and emitted compiler and linker warnings.
* Tested xmind SHA-256 was `2c8374e4e770c4e4d93f5cca1685258d8967b167de9d81616cf2716eafc99743`. The command contract SHA-256 was `0e7379c37cb2795db3a17813f948355e79dedf48bbfdb0906332fddfdd76c7d1`. A separate smoke check launched the actual executable detached with a connected Unix socket, observed the ready byte and verified normal release and termination on disconnect. An earlier attempt using a one-way stdin pipe timed out.
* service-restart-guard.log confirmed that the short-lived persistent listener survived owner loss and blocked duplicate dispatch while its port was occupied. Its status remained uncertain on a second recovery. The normal xMind UI and cinema site stayed online during testing.

These checks used the local native command owner and a controlled executable. A live model was unnecessary. Linux execution, Windows process ownership, command escape from a group and service reattachment are outside this result.

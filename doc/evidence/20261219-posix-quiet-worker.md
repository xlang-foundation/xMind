# Stop and timeout after the command driver exits

The [command contract](../../Native/tests/posix_commands_contract.cpp)
launches a real worker in the command group. Its parent prints the worker
PID and group ID and exits with status zero. The worker ignores SIGINT,
closes both output streams and sets a 10 second safety alarm.

On macOS the first test cancelled before dispatch. After synchronizing with
output, the original runner left the worker alive under PID 1 and recorded
no termination field. The first fix passed on Mac but Linux failed with
“Could not isolate remaining command workers”. The guard can now create a
temporary group if joining the owner's group is unavailable. This also
covers a guest with inherited group zero.

The guard leaves the command group after the driver is reaped and the pipes
close. Its PID still reserves the group ID. Stop waits for this handoff in
the fixture. A second run uses a two second command deadline. Both cases
require a specific cancellation or timeout reason, an uncertain operation,
a complete output artifact and verified retirement. Independent probes of
the worker, guard and process group must all return ESRCH before fixture
reconciliation. Normal background cleanup has a five second grace period
before the supervisor interrupts remaining workers.

## Reproduction

On a configured native build run the following with the xLang3 SDK.

```sh
cmake --build "$build" --parallel 2
XMIND_TEST_CMAKE="$(command -v cmake)" XMIND_TEST_NINJA="$(command -v ninja)" \
  ctest --test-dir "$build" -j3 --output-on-failure
```

For the Linux ARM64 guest use the contracts mode of
[check-linux-web.zsh](../../Tools/check-linux-web.zsh). This run reused
the previous guest's verified test archive and appended a newc overlay
with the rebuilt linux-commands as /commands and linux-xmind as /xmind.
Each scenario booted separately. Require the quiet worker success line,
status zero and guest PASS. The test checks same-group descendants only.
A worker that detaches into another session needs separate containment.

## Results

[Recorded output and SHA-256 values](20261219-posix-quiet-worker.receipts)
cover 60 passing native tests on macOS 26.7.3 arm64 and 11 passing guest
scenarios on Linux 6.12.115-0-virt aarch64. Both command suites printed
the quiet worker success line. The Mac service was idle at restart.
Read-only checks of both journals matched row counts and digests before
and after restart for sessions, runs, messages, operations, credentials,
the session inbox and events. The local UI returned HTTP 200. These were
native process tests. Browser interaction and Windows were outside this run.

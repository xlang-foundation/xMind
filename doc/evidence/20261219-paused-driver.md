# Stopping a suspended build driver on macOS and Linux

The native command fixture launches one worker in a different group and
one unresponsive worker in the driver's group. The driver blocks SIGINT
and suspends itself before waiting for the interrupt. It must forward
the interrupt by retiring its separate worker and collecting its status.
An independent alarm bounds fixture lifetime if cleanup fails.

Both ARM64 platforms initially failed with “timeout left a live process”.
The runner had verified retirement of its original group while the
separate worker was still alive. Local logs are mac953before.test and
cmd953before.commands.serial.

The runner now signals its group with SIGINT and checks the unreaped
direct child with waitid. If the child is stopped, the runner sends that
child SIGCONT so it can handle the pending interrupt. The original
500 ms grace period and forced group shutdown remain in place.
Interrupted work still requires reconciliation. A driver that refuses
to forward interrupts or a process that deliberately detaches can
still leave effects outside the managed group.

## Verification

Both ARM64 targets passed the command, foreground owner loss and server
owner loss contracts. The explicit Stop and deadline tests check that
the driver, both workers, guard and original group are gone. The standard
owner loss cases cover running commands and servers. They do not
simulate a suspended driver losing its owner.

On macOS the three contracts passed in 40.92 seconds. The additional
CMake and Ninja checks retired worker 7089 on Stop and worker 7108 on
timeout. Sibling 7085 survived both. Rebuild the xmind and
xmind_posix_commands_contract targets and run

```sh
XMIND_TEST_CMAKE="$(command -v cmake)" XMIND_TEST_NINJA="$(command -v ninja)" \
  ctest --test-dir "$build" -R '^native_posix_.*(commands|owner_loss)_contract$' -V
```

For Linux use the [web guest setup](20261219-linux-mac-edge.md) with
the commands, owner_loss and server_owner_loss scenarios. The local run
appended a newc archive containing the rebuilt linux-commands as /commands
to edge-20261220T021450Z-46938.tests.cpio. Each scenario booted separately
using journal-20261220T051251Z-82022.vm and Image685 and returned status
zero and XMIND GUEST PASS. The Linux run used the native fixture without
the additional CMake and Ninja checks.

The idle Mac server restarted on port 56384 with matching database table
digests. Edge 159.0.4402.72 on the Mac passed the workspace, session,
composer, Activity and Metrics checks on both rebuilt servers. This UI
smoke check did not send an inference request.

| Artifact | SHA-256 |
| --- | --- |
| Mac xmind | 4f1e8dfb0995a7bc1879e383f5925f6480a344e820137aa3a300bf9888b495ce |
| Linux xmind | f8ec88299138846a4d973358fe3c35ad80f3c4720f537c8756a01fa847070676 |
| cmd953.cpio | a0ba033a29789ce7dff32f7c876304acb658efb732c374db5dc493bf960d5167 |
| ui953.cpio | 2af377a147bd9765b1a9b9b08bc07367d65212a4526e2fee86132756eb0c64e5 |

## Follow-up after abrupt owner loss

The earlier owner-loss check used a running process and a same-group
worker. The expanded foreground case now suspends a driver that ignores
hangup and blocks SIGINT, with a separate worker group and a second
worker resistant to interrupts. An independent test parent kills the
xMind owner with SIGKILL after dispatch. It checks for ESRCH on each
reported PID and the original group, then reopens the database and
requires a failed run and an uncertain operation. The test never
retries the command. The server owner-loss case remains separate.

Before the change, both ARM64 targets still reported a live driver after
150 probes spaced 20 ms apart. The Mac report identified PID 7493 and the
Linux guest reported PID 370. Logs are mac954before.test and
cmd954before.owner_loss.serial. The fixture alarm bounded the leftover
workers. No owner-loss fixture process remained on the Mac.

An orphaned process group with a suspended member can receive SIGHUP
before the guard observes socket closure. The guard now ignores hangup.
On loss of the control socket, it sends SIGINT and then SIGCONT to its
own pinned command group while the driver may still be present. This
lets the driver forward the interrupt even if the operating system has
not resumed it. After the driver exits and the guard parks elsewhere,
it skips SIGCONT. The original 500 ms escalation deadline remains.
The guard does not signal a caller-provided PID. The driver still needs
to cooperate for workers outside its group. A resumed process may run
code before escalation, so interrupted effects remain uncertain.

Use the reproduction commands above. Repeat the foreground test on the
Mac with `ctest --test-dir "$build" -R '^native_posix_owner_loss_contract$' --repeat until-fail:2`
and boot the Linux owner_loss scenario twice more. The independent
foreground_guard_contract also now hangs up the guard with a stopped
worker and requires the worker to exit by SIGINT before forced cleanup.
Run it with the [standalone build procedure](20261219-linux-mac-streams.md).

| ARM64 check | macOS | Linux guest |
| --- | --- | --- |
| Suspended driver after owner crash | 3/3 passed | 3/3 passed |
| Command, foreground crash and server crash suites | 3/3 passed | 3/3 passed |
| Standalone guard protocol | Passed | Passed |
| Edge on Mac against rebuilt backend | Passed | Passed |

Mac CTest completed the three suites in 41.01 seconds. Real Ninja Stop
and timeout retired workers 7912 and 7916 while sibling 7898 survived.
The Mac backend restarted while idle with matching database snapshots.
Both web checks used Edge 159.0.4402.72. They covered session, workspace,
composer, Activity and Metrics without live inference.

| Follow-up artifact | SHA-256 |
| --- | --- |
| Mac xmind | a62759cfc96e1746b6ab2da1f8d367c849985dd8af6391815a5d9707273c3199 |
| Linux xmind | 4c2ae24f043e0094fa440d5955076e27d2c9aefd6de97294ebff16fb13bc95f9 |
| cmd954.cpio | be9e1415c0de7fb43b874701bc29a188c8fe0f0db99cd1feed68a79cafc2c52e |
| ui954.cpio | 0099322deb0e6d7744e89ec51a9f17c6ba72dc3930d25215270fdafa9ef88f07 |

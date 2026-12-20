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

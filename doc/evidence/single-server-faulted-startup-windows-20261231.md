# Windows startup faults and packaged discovery

The x64 Release development build used xMind `6c64d80d` with xlang3
[`f9c86f71`](https://github.com/CantorAI/xlang3/commit/f9c86f710cabf0279a617590ea12644af128a5c1).
The packaged executable SHA-256 was
`6b145cce430f542eb9b685d8110bb8e7904b447ca196ef5c3bf5b434f8e8f83e`.
The runtime DLL SHA-256 was
`fef9636965be05f5a5e504e18de65969fb80d86c6f2ad1064ec12e17ee4b4c7d`.

## Fault cases

Build the opt-in `xmind_startup_peer` target with tests enabled. It takes
the real discovery address. Run each case separately and only on a machine
where `xmind server-status` reports offline. The peer requires a free
machine mutex and exits on its own. Start it with `--exclusive SCENARIO`
and wait for its listening line. Use the packaged client with
`XLANG3_LRPC_TIMEOUT_MS=0` to verify the discovery budget independently
of the default transport timeout. Run `serve` for the slow case. For the
others use `--profile-root UNUSED_PATH workspaces` with a new, absent path.

| Peer | Client exit | Client time (ms) | Observed result |
| --- | ---: | ---: | --- |
| slow | 0 | 2367 | Waited for readiness and exited silently |
| silent | 2 | 5031 | Discovery timeout while peer stayed alive |
| incompatible | 2 | 76 | Rejected wrong service version |
| occupied | 2 | 84 | Foreign service did not answer xMind discovery |
| unowned | 2 | 78 | Rejected a valid-looking endpoint with no owner lock |
| crash | 0 | 2146 | Peer died during startup with exit 73, client returned an empty offline catalogue |

Times are from client process creation to writing the exit receipt,
rounded to milliseconds. No case created the unused store. Each ended
offline after peer exit. The crash case exercises read-only discovery,
without a model request, tool execution or automatic replacement.

The first harness expected exit 1 for conflict cases. The CLI uses 2 for
these errors and 1 for offline status. The initial silent case reported
an incompatible endpoint near the deadline. The first crash fixture used
CRT exit and terminated with Windows status `0xc0000409` while the client
reported a failed call. The final fixture terminates only its own process
without CRT shutdown. The client rechecks the generation once after a
disconnect within its remaining budget. All six cases were rerun.

## Build and validation

The SDK native host, owner ACL and capacity tests passed. All 11 cases
passed the [paired performance comparison](https://github.com/CantorAI/xlang3/blob/f9c86f710cabf0279a617590ea12644af128a5c1/doc/performance/ipc-thread-deadline-20261231.json).
The Windows workflow, its staging script and the runtime revision check
must all select this SDK. The existing hosted pin lacks the deadline API.
The local CI update also adds 15 missing test names to the inventory,
giving 197 local registrations plus the hosted OAuth trust contract.
Publishing the workflow requires GitHub workflow permission. Hosted CI
was not executed as part of this run.

The full incremental build succeeded. All 96 native tests passed in
155.39 seconds. The other 101 locally registered cases require Node and
were excluded. The 7,701-entry inventory of inputs, tools, test commands
and native binaries matched before and after the run. Its SHA-256 was
`fb2029c1396a205a1317b43a3c37d0307839a6dbc5cc55fbf00f62351e8b6765`.

The existing isolated two-workspace installation was upgraded with
`--upgrade-backend`. Its completed revision 1 goal, attempt and accepted
evidence were byte-identical to the earlier CLI result. No run was submitted.
The Web UI published its port after IPC became ready. Once published, both
a duplicate `serve` and a no-argument invocation exited silently with zero
and preserved the owner PID, generation and web port. Both package and
installed manifests verified all 1,730 entries. Only the isolated test owner
was retired. The pre-existing desktop process remained running.

The executable contains all ten panda PNGs from 16 through 256 pixels.
The tray contract verified antialiased coverage in all four corners at
16, 20, 24 and 32 pixels. The following rows show icons extracted from the
packaged executable by Windows at 16, 20, 24, 32, 40 and 48 pixels.

![Windows panda icons on light and dark backgrounds](xmind-panda-windows-small.png)

This verifies the resources without replacing the existing tray icon.
The machine has no registered XMindServer service and the development
session is unelevated. Installed service recovery, other user accounts,
macOS and Linux were outside this run.

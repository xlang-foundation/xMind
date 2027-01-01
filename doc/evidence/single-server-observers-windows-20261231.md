# Windows run observation after owner exit

## Confirmed cursor recovery

At `8fba7bc8` the native request session test invokes the same
`watch_jsonl` implementation as the CLI. A synthetic service over real
xlang3 IPC accepted a watch at 19, emitted event 20, then reported
`cursor_unavailable` at 20. The fresh snapshot at zero contained the
completion at 29. The observer sent exactly three GET requests, warned
on stderr and emitted just 20 and 29 with the original run, session and
request IDs. This simulates loss of an event prefix. No persisted events
were deleted and no model or user session was involved.

Separate bound-response cases rejected an invalid initial cursor, an
unrelated conflict, a second conflict on the snapshot, denied access,
changed identities, an old sequence and missing terminal evidence. An
empty running snapshot with an outstanding approval stopped for input.
These checks cover the JSONL client. They do not qualify other event
consumers or exercise a live installed-service restart.

The focused request and inbox contracts passed in 13.45 s. All 96 native
Windows tests passed in 156.17 s. The 101 Node-dependent tests remained
excluded. All 7,732 validation paths and hashes matched before and after.
The inventory SHA-256 was
`fdc4406cb5e39b9f2fb1ebe2f8b33c74ee86079a60d211a8e54f842ad93a8f90`.
The x64 Release build emitted C4819 and C4996 warnings. All 1,730 package
entries and ten icon frames matched. Executable SHA-256 was
`7347ae27de419feaf10c9913e3a1a4f7be0fecaf12c05be2eb99647bd01f3bd5`.
The packaged application remained closed.

## Earlier owner reconnection check

The x64 Release build at `dbae58b6` adds reconnection for managed CLI
observers. After confirming the previous PID and creation time have exited,
the CLI uses the existing protected workspace record. It requires the same
store, folder identity and credential before accepting a new owner. The
replacement must pass the normal native IPC authentication and workspace
checks. The observer repeats only the interrupted read, once.

The native request session test used a real xlang3 IPC endpoint and a
synthetic service. The service interrupted the first event page after
cursor 19. The recovery callback supplied a new fixture identity. The
second read requested the same cursor and adopted a fresh authority.
A wrong credential was rejected before sending a replacement request.
A second read failure did not start another reconnect. Ordinary GET,
POST and DELETE failures never invoked the recovery callback.

The Windows service policy test checked stopped states, start pending,
process mismatch and intentional shutdown. Only an existing observer
waits through an SCM failure delay. The upper bound includes the longest
configured restart delay of 120 seconds plus 30 seconds for startup.

Both focused contracts passed. All 96 native Windows commands matched the
generated CTest inventory and passed serially in 159.32 seconds. The 101
Node-dependent registrations remained excluded by request. All 7,720 file
names and hashes matched before and after validation. The inventory SHA-256
was `10cb9919e476d323ad40024bfb8ecf4291de04858d5d365793b847bc3a1d0b61`.

The packaged executable SHA-256 was
`5ec58e008ff5b41a02d58f40eb6f8d16a3ad650df1f59737f2faf0aa20ebab5b`.
All 1,730 manifest entries matched. Each of the ten PNG frames in the
panda icon matched the executable, including the 16-pixel frame.

The packaged EXE was left closed by request. The test did not exercise a
live CLI across a real owner restart, an installed Windows service, or
recovery of a pruned cursor. A cursor outside the recorded run still
returns an explicit error. No Linux or macOS build was run.

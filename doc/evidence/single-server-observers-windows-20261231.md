# Windows run observation after owner exit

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

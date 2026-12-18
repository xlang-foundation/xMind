# Trusted xlang3 callable worker on macOS

Tested the native xmind executable on macOS 26.7.3 arm64 with the same
isolated build and two pre-existing persistence changes as the
[earlier Mac build](20261218-mac-native-build.md). Base commit 782addb0.
Candidate SHA-256
`c0543e4bf163459dd6801c174469140807497ec2bf1d44d3cbc528fd6ffb448f`.

## Failures observed

- First build lacked declarations for kill and getentropy. See local
  `worker350-first.log` under `.agentflow/macos-web-capability`.
- Importing the Python JSON module from the listener thread hit the Darwin
  stack guard. The parent waited 30.76 seconds for an IPC failure
  (`worker350-failed.log`, xmind crash report at 11:04:28).
- Importing it on the worker main thread moved the same failure to the
  concurrent caller (`worker351-failed.log`, contract crash at 11:05:17).
  The implementation now uses the existing SDK value adapters directly.
  The adapters bound nesting to 24 levels. The parent checks depth before
  conversion and the worker checks the received and returned values.

## Verification

From the source mirror with the same temporary credential environment as
the earlier build, run

```sh
cmake --build build -j4
ctest --test-dir build -R native_xlang3_shared_memory_worker_contract --repeat until-fail:3 --output-on-failure
ctest --test-dir build --output-on-failure
```

Three consecutive targeted runs passed in 13.18 seconds total. The contract
uses a real child and the xlang3 shared-memory transport. It exercises
nested values, embedded NUL and Unicode, session reuse, serialized calls,
queued cancellation, active cancellation within three seconds and rejection
of an empty capability. POSIX checks include PID separation, exclusion of
a parent environment sentinel, abrupt owner exit, SIGKILL during a delayed
call, failure within three seconds and a fresh PID on the next explicit call.

An independent run sampled direct children by parent PID and executable
path with ps. For each observed worker port it opened the corresponding
`/xlang3_lrpc_<port>` with shm_open read-only. After the contract exited,
all six observed PIDs were absent and each name returned ENOENT
(`check357.log`). This observation excludes the separate owner-loss helper.
It applies to the final build only.

The full Mac suite passed 58 of 58 in 90.03 seconds (`suite356.log`).
Build warnings included deprecated spawn and path APIs and duplicate
libraries. The server still rejects `--python-tools-config` on POSIX.

## Scope

This is process isolation for trusted code with normal user privileges.
There is no filesystem or network sandbox. The POSIX code depends on the
current xlang3 shared-memory naming convention. Linux and Windows builds,
registration through the POSIX agent, real Edge tool calls and deployment
to the live server still need verification. The private callable worker
is distinct from the full agent-channel worker.

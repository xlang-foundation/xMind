# Windows service entry and portable recovery

The x64 Release development package used xMind `5ecb1032` with xlang3
`36c72701f4120bf03eea17391bac35b8eb9cc86e`. The executable SHA-256 was
`5f147c75841bc63fdfadae32f67259588741f25836d35b9535cf86c2bf821300`.
The xlang3 DLL SHA-256 was
`8674eb2db659e6e580a7a4e81a2276ce5ca0a9e30781ad33b7d726215231662d`.

## Native validation

* The SDK owner ACL, native host and capacity tests passed. The 29 module
  dependencies matched the original DLL's dependencies. The complete
  [paired performance comparison](https://github.com/CantorAI/xlang3/blob/36c72701f4120bf03eea17391bac35b8eb9cc86e/doc/performance/ipc-windows-owner-acl-20261231.json)
  passed 11 cases against preserved Release `9c55df94`. XLang3 ran the
  comparison with hidden child startup and the original benchmark root.
* CMake registered 196 tests. The no-Node run matched all 95 native
  commands and passed 95/95 in 155.04 seconds. The remaining 101 Node
  cases were excluded. The inventory of 7,695 inputs and native outputs
  matched before and after. The inventory SHA-256 was
  `b7fe1e7f743687b2bc174f5845792c48ab6276836aee7edd2d45df9478363bc2`.
* The Windows service policy test exercised matching and mismatched PIDs,
  absent IPC, pending, stopped and paused states, clean and abnormal
  exits and the bounded restart sequence. Direct invocation of the packaged
  `service` command outside SCM exited 2. The host stayed offline.

## Portable package

The release and private runtime each verified 1,730 files. One CLI created
workspace A with a custom data directory. A separate CLI created workspace B
without a directory argument. A second `serve` exited silently. The CLI
listed both workspaces and Edge displayed both together. There was one
private runtime and one owner on `lrpc:17642`.

After a controlled crash of the idle fixture, a new CLI restored the exact
workspace catalogue. The new owner had a different PID and generation,
reused the private runtime and browser port, and returned the original
workspace A metadata byte for byte. A no-argument launch exited silently.
Both fixture processes were retired by verified image, PID and creation time.
The original desktop installation remained running.

The executable contained all ten PNG frames from the blue panda ICO.
The Windows small-icon test checked partial alpha coverage in every corner
at 16, 20, 24 and 32 pixels. Windows Shell returned the new artwork at 32
and 64 pixels. Edge rendered it at 24 pixels in the shared workspace header.
The pre-existing desktop tray suppressed a duplicate, so this run did not
exercise a new notification area registration.

## Remaining acceptance

No Windows service was registered or reconfigured. Actual Session 0 startup,
cross-session access, restart throttling, intentional service shutdown,
boot recovery and live client reconnection still require an installed test.
The portable crash had no in-flight effects. It does not establish recovery
after a lost acknowledgement or completion of the parallel goal scenarios.

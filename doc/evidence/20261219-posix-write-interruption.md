# Stop and process loss during approved file writes

## Failure and change

The POSIX writer previously checked cancellation after publishing an
empty file and again between writing a shorter replacement and removing
the old suffix. Both points are too late to cancel without changing
the file. A deterministic test on this Mac first failed with “Check
the created file before retrying” (test810.log). After fixing creation,
the same test reached the shortening case and failed with “Edit may
have changed the file” (test811.log).

The writer now checks the stop token immediately before exclusive
creation, the first write or an empty replacement's truncate. Once
that file has changed, the writer finishes its approved content,
syncs it, verifies the readback and records the outcome. This is
limited to the single file already approved, up to 1 MiB. Path and
identity checks and the uncertain outcome for I/O errors remain in
place. Cancellation does not authorize another file.

## Fault boundaries

The test executable has a thread-local callback under the existing
fault-injection build flag. Production binaries have no such callback.
The native command contract covers these boundaries through the real
permission waiter, POSIX file writer and persistence service.

* Stop after approval but before opening a new file. Expect a failed
  operation with no file.
* Stop immediately after exclusive creation. Require the complete
  approved content and a successful operation record.
* Stop after writing a shorter replacement. Require exact content,
  no stale suffix and a successful operation record.
* Exit the writer process after pwrite and before truncate. The
  original bytes are `original\n` and the approved bytes are `new\n`.
  The test observes `new\ninal\n` before reopening SQLite. The run
  must fail, the operation must remain uncertain and recovery must
  leave the file untouched. Write a simulated user correction, reopen
  again and approve another attempt. The claim must raise
  WorkspaceEffectUncertain. The corrected file must survive intact.

A hard crash can still leave partial bytes. The restart check proves
that xMind refuses an unsafe replay. It does not prove rollback or
automatic reconciliation. These tests inject Stop at the writer.
They do not measure Edge click latency or guarantee an fsync deadline.

## Reproduction

Build xmind and xmind_posix_commands_contract using the isolated
Mac native build. Run the focused cases serially.

```sh
ctest --test-dir "$build" -V -R '^native_(posix_commands_contract|removal_crash_.*|edit_skip_replay|posix_.*owner_loss_contract)$'
```

For Linux, use [the journal and web setup](20261219-linux-mac-edge.md#reproduce)
with the same source files and pass `--contracts` to
`Tools/check-linux-web.zsh`. The runner now checks for both write
interruption messages in addition to the exit status.

## Results on December 19 Pacific

The Mac contract passed after both fixes (test812.log, 26.32 s).
After adding the second approval check, all nine focused tests passed
in 34.58 s (test814.log). The Mac xmind build SHA-256 was
`e5a882c99a5dacef4c4730567518499e7f9c8fb85b7407aed1157b60998929cb`.

On this Mac the Linux 6.12.115 ARM64 guest passed the initial seven
scenarios (edit813), then all nine with the approval check (edit815).
The final run used separate cold boots for commands, owner loss,
server owner loss, five removal crash cases and edit replay. The
verified edge-20261220T021450Z-46938.tests.cpio image was extended
with a newc overlay replacing /commands and /xmind. The Linux xmind
SHA-256 was `77811633500e8d0549ab3538fd4c4c2b1e009f7f3450a86e4ea0a4585e21e5cb`.
The source, executable, VM driver and archive hashes verified.
The guest receipts all showed status 0. No unpack error or kernel
panic appeared. Neither run restarted the user's Mac UI.

The other 51 Mac native tests passed in 72.54 s (test816.log).
The sorted list of passing test names from test814.log and test816.log
matched all 60 registered CTest names exactly. This validates the
isolated build with the two changed native sources. Unrelated local
worktree edits were excluded.

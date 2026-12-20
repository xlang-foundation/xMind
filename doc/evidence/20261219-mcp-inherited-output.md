# MCP stdio peer exit during discovery

A real Node peer negotiated MCP, received tools/list and exited with
code 23 while a helper inherited its socket. Before the change both
ARM64 clients waited for the four-second request deadline. See the local
Mac log mcp956before.test and guest-20261220T065406Z-8978.serial.

The POSIX transport checks the original process without reaping it on
a quiet poll and before writing. On exit, one nonblocking read checks
for bytes that arrived between the poll and process observation.
Buffered responses are still decoded. A helper retaining an idle channel
cannot keep the discovery pending. This checks process lifetime.
It cannot authenticate bytes written by helpers sharing the descriptor.

| Check | macOS ARM64 | Linux ARM64 VM |
| --- | --- | --- |
| Elapsed discovery with inherited output | 17 ms | 15 ms |
| Exit status retained and repeat discovery rejected | Passed | Passed |
| Write rejected after exit, final bytes read once, then EOF | Passed | Passed |
| Independent MCP dispatch suite | Passed | Passed |
| Edge session and workspace smoke test on Mac | Passed | Passed |

These are individual measurements. The regression requires discovery to
end in under two seconds with a transport error and rejects a timeout.
The helper has a six-second lifetime bound. The second case uses the
raw transport to wait for the exit, attempt a late write and drain the
last bytes. The dispatch suite separately covers cancellation, timeout,
malformed replies, approval changes and recovery. No live model or
production MCP configuration was needed.

## Reproduce

Use the existing Mac build with Node configured and the [Linux guest
prerequisites](20261219-linux-mac-streams.md). The --mcp flag additionally
requires the verified Node and glibc archives in Tools/linux-mcp-peer.zsh.

```zsh
set -e
cmake --build "$build" --target xmind_posix_mcp_contract xmind_posix_mcp_dispatch_contract xmind -j2
ctest --test-dir "$build" -R '^native_posix_mcp(_dispatch)?_contract$' -V
zsh Tools/check-linux-arm64.zsh "$d" "$zig" "$kernel" --mcp
```

For Linux dispatch use the mcp_dispatch scenario of the [journal guest
procedure](20261219-linux-mac-edge.md). This run appended the rebuilt
linux-mcp_dispatch as /mcp_dispatch to journal-20261220T051251Z-82022.cpio.
The peer matched the archived source. Both Linux guests exited with the
pass marker. Edge 159.0.4402.72 checked both rebuilt backends. The idle
Mac restart preserved the database table digests.

| Artifact | SHA-256 |
| --- | --- |
| guest-20261220T065524Z-9412.cpio | c86d6879e1a490bb2461a8a98dbaf59c55cb0422e1b67260e7cdd1c84604d2ec |
| mcpdispatch956.cpio | 31314155e1b762fb2699756788e3fa1b765522a31a5a488d7954e227483d0906 |
| Mac xmind | c609a9910c3086f104e0f79d89b71cfd9b1b9bc5e9b075d7bedeb8e5387cf415 |
| Linux xmind | f16b1212ef1a2f550dc665df6b54bd43b4e602cde34752d1f81ee8fc62011a74 |

## Lost acknowledgement after an approved write

The independent stdio peer now includes an inherited-write case. Denial
leaves the marker unchanged. Approval appends one record with the
dispatch request ID. The server exits with code 23 before replying
while a helper retains stdout for up to seven seconds.

Both ARM64 targets observed the uncertain operation before the three
second test limit. Closing and reopening the persistence owner preserved
the original failed run and the unconfirmed write. A new session with a
newly negotiated peer and another approval could not dispatch the write
again. The retry was cancelled. The marker still held one record and
the original outcome was unchanged. Reconciliation as an acknowledged
peer error was rejected because there was no reply.

The recovery harness separately starts a native HTTP owner on each
journal and checks all four cases through three clients.

| Client | Peer reported error | Disconnect | Write then exit | Retired process |
| --- | --- | --- | --- | --- |
| Direct CLI | Acknowledged once | Held | Held | Acknowledged once |
| Interactive chat | Acknowledged once | Held | Held | Acknowledged once |
| VS Code backend client | Acknowledged once | Held | Held | Acknowledged once |

Held means the original uncertain operation was unchanged with no
reconciliation event. All 12 result lines agreed between macOS and
Linux after line-ending normalization. The editor check uses the real
client module without launching a graphical editor. The marker is a
local test effect. These checks do not exercise live inference.

After the Mac build above run

```sh
node Native/tests/mcp_recovery_cli_contract.mjs "$build/Native" "$sdk"
```

For Linux regenerate the journal VM and init using the current checkout,
then run Tools/check-linux-web.zsh with --contracts. The new mcp_recovery
guest uses loopback, the local Node executable, xMind, its native dispatch
fixture and the editor client. The first guest lacked the extension
package manifest, so Node inherited the Vue root module type and failed
to import the CommonJS client. The image now includes that manifest.

The targeted run reused edge-20261220T021450Z-46938.cpio with updated
init, VM, runtime and peer. It ran the contract archive preparation and
the mcp_dispatch and mcp_recovery scenarios. Both guest exits were zero.
The remaining web scenarios were not repeated in this run. Compare
mcp959.test and mcprec961.mcp_recovery.serial. The SHA-256 of
mcprec961.tests.cpio was 47afe5e1a8d390f341503d13fabc9c381f6ffc2d0c51ff769d557ff3a9dbdd53.

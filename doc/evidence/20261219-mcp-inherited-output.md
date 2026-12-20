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

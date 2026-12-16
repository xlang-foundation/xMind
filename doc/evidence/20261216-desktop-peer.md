# Native desktop peer on Apple Silicon

On 2026-12-16 the Mac build produced [the experimental desktop peer](../desktop-mcp.md) with SHA-256 `3be99295a6da3f057a29fab35f7834f22c2c32a58f1e441d773e8d9e207f5746`. The existing xMind backend remained unchanged at `7f4cfa7a150bfc273c751763d26092dc47fc7e734de68777d3cd51d4ffc55232`.

## Reproduce

Use the configured Mac test build of the integrated workspace, with Node and the POSIX MCP transport present. Set B to the existing build directory. The independent native discovery check requires the `xmind_posix_mcp_contract` target from that transport. The local checkout included earlier unstaged transport and build changes. A clean release checkout is unverified.

```sh
cmake --build "$B" --target xmind_desktop_mcp xmind_desktop_control_contract xmind_posix_mcp_contract -j 2
ctest --test-dir "$B" -V -R '^native_(desktop_|posix_mcp_contract)'
```

- **Actual peer and native client.** The native client tried discovery, negotiated legacy MCP, checked the server identity and tool schema, and shut down cleanly. No document was selected. The sole tool advertised status and release.
- **Actual peer and independent stdio driver.** The macOS permission check returned false without prompting. A fresh empty file in the build directory was bound read-only. Inspection returned `accessibility_denied`. The fixture remained empty. Symlinks, hard links, traversal, duplicate JSON keys, pre-initialization calls and partial frames were rejected. The test removed only its own fixture and links.
- **Simulated controls.** A portable test double exercised revoked access, focus loss before and after dispatch, nonempty documents, invalid arguments, expired and superseded tickets, explicit release, interrupted dispatch, uncertain acknowledgement, failed readback and verified Unicode insertion. These checks do not exercise an actual editor.
- **Regression run.** Trials 1041 and 1044 caught compilation errors in the test comparison and SDK enum. Both were corrected. Trial 1046 passed the four focused tests. Trial 1047 passed 16 selected native tests in 42.75 seconds. The additional checks covered browser sessions, CLI, requested source, commands, edit replay, provider requests, streaming, history and the xlang repository. Native input inventories and the captured executable hashes matched before and after testing. Logs are in the existing .agentflow/macos-web-capability directory.

The product-level R10 scenario remains open. No OS access was requested or granted, no actual keystrokes were sent, and there was no live editor save or reopen. The Mac coding agent does not yet route desktop effects through its approval UI. No Windows or Linux desktop session was exercised.

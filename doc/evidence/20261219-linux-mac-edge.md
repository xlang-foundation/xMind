# xMind web smoke test on Linux ARM64 and macOS ARM64

On December 19, 2026 (Pacific), external headless Microsoft Edge
159.0.4402.72 on macOS 26.7.3 connected first to the existing Mac
server on port 56384 and then to Linux on port 56385. Playwright Core
1.66.0 launched a fresh browser profile for each check. Both passed.

- Edge observed HTTP 200 from the entry page, browser session, health,
  workspace catalogue, workspace and sessions endpoints. It checked
  the expected Vue workspace path, typed and read back an unsent draft,
  opened and closed workspace settings and switched to Activity and
  Metrics. No page exceptions or HTTP 5xx were observed.
- Both servers returned 404 for the optional graph catalogue. The HTTP
  server registers the route only with a graph executor. The browser
  handles this response as an empty catalogue. Graph execution is untested.
- The Mac suite passed 60/60 in 35.80 seconds. The native source and
  executable inventories matched before and after. The five Linux
  journal contracts passed again with the smaller interpreter frame.
- Linux ran the unified xmind serve entry point, embedded xlang3,
  FastAPI and native SQLite on kernel 6.12.115-0-virt aarch64. A second
  virtio console relayed streams to a fixed guest loopback port.
  The host browser connected through a short-lived loopback listener.
  No external guest network, host mounts, saved database or provider
  credentials were supplied. Only package.json from the Vue project
  was copied to the RAM workspace. The Mac used the actual project.

This checks browser connectivity and navigation. It provides no Linux
model, Send, coding, token accounting, graphical desktop, x86-64 or
release-package qualification. The driver is a test fixture. The
application still serves the UI itself.

## Problems encountered

The unoptimized cross-build crashed on nested imports. A diagnostic
stack trace and ARM64 disassembly showed the interpreter function
used over 7 MiB per call. A temporary larger stack exposed a missing
Linux sysconfig data file. The final build uses LLVM scalar replacement
and the ordinary stack limit, with no injected tracing library. The
guest manifest also needed xmind_web_routes.json. Early browser checks
tried two hidden legacy controls. The passing test clicks the visible
current-workspace button. The guest exiting successfully alone cannot
pass the runner. Failed console logs and intermediate digests remain
in the existing validation directory.

## Reproduce

Use the [journal prerequisites](20261219-linux-arm64-journal.md#reproduce)
and the same trusted output directory. Provide built browser assets
in ui, the Vue checkout in vue-benchmark, playwright-core, Microsoft
Edge, Homebrew LLVM 23.1.3 and Rust 1.99 with standard library sources.
The web build uses Cargo build-std for the locked Pydantic Rust bridge.
Set sdk to the bin directory of cantorai-macos-arm64-fixed-20261125.
The platform data archive comes from Debian's pool/main/p/python3.14/
libpython3.14-minimal_3.14.11-1_arm64.deb. The runner checks its digest
and extracts only the Linux platform constants for xlang3.

From xMind, use the source mirror for app and its build directory for
build. The run used .agentflow/macos-web-capability/.native-source-179
for Native plus the working tree browser transport and routes. It does
not qualify unrelated edits outside the tested mirror.

```zsh
set -eo pipefail
export XMIND_GUEST_LLVM=/opt/homebrew/opt/llvm/bin
export XMIND_GUEST_OBJECT_PREFIX=arm710
ctest --test-dir "$build" -j3 --output-on-failure
zsh Tools/check-linux-journal.zsh "$out" "$zig" "$image" "$xlang" "$app"
# Set base to the printed journal filename stem without its directory or .*
zsh Tools/check-linux-web.zsh "$out" "$base" "$image" "$sdk" "$xlang" "$deb"
tools="$PWD/Tools"
(cd "$out" && node "$tools/linux-web-edge.mjs" --mac "$out/vue-benchmark")
```

Local receipts are native758.log, journal-20261220T013421Z-37824,
dual1797730592.mac and .linux, and edge-20261220T013651Z-39471.
The last image passed a separate cold boot with the final assertions.

| Artifact | SHA-256 |
| --- | --- |
| Linux web image | `e0649562642b928c0782221ae69dafeba9b941e2d716073b17f50df0f6fee6ff` |
| Linux xmind | `1e2d7b99b5abc53b0601f448e834e92aa5fa2742cec464dc0fdae27476a76938` |
| Linux xlang3 runtime | `89e9e6b4c60ed2037526a9da253f3f9c97a268d9c18d1a96032f25bc27065b08` |
| Mac native inventory | `5fd6010b1ee87155478813dc05d04f12f63e8df670b5fe9e7b39182e72a92be7` |

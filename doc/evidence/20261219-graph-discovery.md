# Avoid unsupported graph catalogue requests at startup

The [previous Edge smoke check](20261219-provider-attempt-binding.md)
observed HTTP 404 for /v1/graphs. The native service registers that route
only when a graph executor is present. The health response now reports
graph_catalogue using the same condition. The shared client skips discovery
on explicit false. It still queries the catalogue on true or when an
older owner omits the field. Availability is refreshed on reconnect.

The client test for reconnecting across disabled, enabled and legacy
owners failed before this change. The Mac browser and editor suite now
passes 1,212 tests with no skips. Mac native CTest passed 60/60 in
41.50 seconds. The [Linux journal guest](20261219-failed-queue.md)
passed seven scenarios in journal-20261220T051251Z-82022. Both native
HTTP tests on these POSIX owners confirm the disabled flag and absent
route. A positive assertion was added to the graph service contract,
which was not part of these two native builds. Graph execution remains
unverified here.

## Edge

Run Tools/linux-web-edge.mjs on the Mac with --mac and the absolute
Vue benchmark path. Repeat with the diskless Linux guest VM, Image685
and the web archive. This trial extended edge-20261220T021450Z-46938.cpio
with linux-xmind as xmind, ui/client.js and ui/chat.js using newc.
In both cases headless Edge 159.0.4402.72 observed graph_catalogue false,
zero catalogue requests, session startup, workspace selection, composer,
Activity and Metrics. The Linux 6.12.115-0-virt aarch64 guest exited
successfully. External Edge on macOS 26.7.3 arm64 also reloaded the
saved Vue session and retained its one failed request and timings.
Database snapshots matched before and after the idle service restart.
This check did not submit another inference request.

| Artifact | SHA-256 |
| --- | --- |
| Mac xmind | fbaadf6b4971556bcc95cdc0b172a57f1d8c071890c22df5c5db75448b806540 |
| Linux xmind | 028eb5db51d13f400ae29de7df2fe4e8d677732286d0374c8edc05617e94c6b5 |
| ui914.cpio | 4b54b81f357a8971c07f55c190dff94bb32369779c5a01433ffb7cfdfaa8056b |
| ui/client.js | ff0127cfa93d71f982b0954d96a10e109d2bb7df36522097a21d16377aa0d00c |

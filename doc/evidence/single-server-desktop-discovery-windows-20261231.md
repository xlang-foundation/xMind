# Windows desktop discovery during service replacement

The tray companion previously retained a URL between polls. The Web UI
launcher and status command also read machine IPC directly, which could
lose the service identity check during restart. All three now check the
Windows service around discovery. Only an absent registration permits
portable discovery.

The companion sends a request from the notification thread to the
polling thread. An observation already underway when the user clicks
may update availability but cannot open the Web UI. The next observation
consumes the request once. Failure clears it before reconnecting.
The interactive server still uses the URL for its own running listener.

## Focused checks

The service contract supplied controlled service transitions around a
discovery exception. A stable running PID kept the error. Replacement and
a failed stop allowed the recovering observer to wait. An intentional
stop returned unavailable. The tray test logic placed a click inside an
observation of PID 712, generation 23 and port 4001. The next observation
used PID 713, generation 24 and port 4002. Only that second result
requested a browser launch. A mismatch, disconnect, zero generation,
stopping state or missing web port caused no launch. A later connection
did not replay the failed click.

The service, tray and native request session tests passed in 2.95 seconds.
The Windows tray test used the notification area and checked duplicate
suppression, Explorer recreation and cleanup. No browser was opened.

The separate startup race used four hidden native fixture processes in
two directories, real machine ownership and the xlang3 endpoint. One
owner won with PID 37896 and generation `1798785563269813500`. Three
observers attached. Desktop discovery agreed with direct IPC observation
while installed-only discovery found no service. Both reported no owner
after the fixture exited.

These tests did not install or start XMindServer, launch the application,
open a browser or perform a real service restart. The service transitions
above were simulated. Live service acceptance remains open.

## Release verification

Revision `23dea661` passed all 96 native Windows CTest cases in 161.84
seconds, run serially. The 101 registrations requiring Node were omitted
by request. The 7,735 input and binary paths and hashes matched across
validation. The inventory SHA-256 was
`779eea36a8dfc5d8b5004120d71f42b49f5cd5dc06b5f4eafd0c9739e2ac1867`.

The x64 Release executable SHA-256 was
`5c999b9722ef9c5069cf158556406fccbe1c6fa82de9deb7593aa231e6a6b89f`.
The package matched 1,730 manifest entries and ten embedded icon frames.
No xMind process, registered XMindServer service or listener on the prior
UI port was present after verification.

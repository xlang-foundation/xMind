# Windows workspace isolation during a switch

The embedded Web UI uses an HttpOnly cookie shared by browser tabs. Before
`418cfcfe`, Windows omitted the catalogue flag that tells the client to
identify the tab's workspace. The web adapter also rejected Windows
identities in that header. A request issued from an old tab after a
selection change could therefore reach the newly selected workspace.

The embedded Windows adapter now checks each workspace request against
the authenticated binding. The selection handler also verifies the target
workspace ID before revoking the previous browser session. The check is
independent of the number of workspaces at startup. The user may create
another workspace while a tab stays open.

## Tests

The Windows inbox contract used two real temporary folder identities,
two independent xlang3-backed SQLite stores and recording executors.
Both had session `same` and input `prompt`. With the first run in the
running state, the test changed the simulated cookie binding and checked
the native request guard for submission, file reads, cancellation, deletion
and an event stream. It also checked a missing header, two conflicting
headers, metadata bootstrap and a stale header during metadata lookup.

The second inbox independently rejected the first admission. It then
accepted its own input and completed while the first run remained active.
The first run finished afterward. Both stores retained one run and one
submission, with the expected workspace IDs and membership revisions 4
and 6. No model or tool effect was needed.

The [adapter test](../../views/browser/tests/workspace_scope.py) runs on
xlang3. It sends in-memory ASGI requests through the actual Web UI handler
with a recording native endpoint. Each of three routes receives a Windows
ID, a POSIX ID, duplicate identical headers, conflicting headers, a truncated
Windows ID and an empty header. Valid values must reach the recorder
unchanged. Invalid cases must return HTTP 400 without calling it.

These layers were tested separately. The checks do not launch Edge, start
the packaged server, exercise a second login or qualify POSIX deployment.

## Windows validation

The three focused tests passed in 13.54 s. The first full native pass
took 172.16 s. A separate build started near the end of that run. The
first package check also detected 388 extra bytecode files written by
the xlang3 test. After removing the generated caches, the previous 1,730
package entries matched exactly. Revision `c8d11150` disables cache writes
in the test. Both the source and staged adapters then passed all 18 cases
with `xlang3.exe -B`. The test verifies the loaded module's path.

The fresh serial Windows inventory passed 96/96 in 158.20 s. The 101
Node registrations were excluded by request. All 7,734 paths and hashes
matched pre- and post-test. The inventory SHA-256 was
`6056e880f16226ebdd40eede0c86163c4fe4092e31fbe6a5e978156ed21a6fe4`.
MSVC emitted C4819 and C4996 warnings. The x64 Release executable
SHA-256 was `e745cb5be9b625a9439eb5749ffe2ce9aa1cdb97d2379dbefb6a8730de89c094`.
All ten icon frames matched. After the adapter test, all 1,730 package
files still matched the manifest. The staged browser script and web module
also matched the source files directly. The desktop app stayed closed.

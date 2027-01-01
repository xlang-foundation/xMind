# Windows multi-workspace and storage checks

This checkpoint covers the x64 Release development package with the embedded
xlang3 runtime. The executable SHA-256 was
`adb54a7fa6a3cebcc09ce531c74fe1ab18290a021d028343058dc8565892f181`.
The 1,730 files listed by the development package manifest were checked.
The test used isolated data and project folders. The existing desktop server
and user history were left in place.

The final Windows x64 Release CTest run passed all 94 native cases in
153.90 seconds. The registered inventory had 195 entries. The other 101
require Node and were excluded under the user's no-Node instruction.
The 94 commands matched the registered native tests with a hidden process
launcher. The 7,685 validation input and binary entries matched before and
after the run. Browser verification used the Edge extension separately.

## Shared server

The first browser check showed that an open sidebar noticed a new CLI
session but missed a newly added workspace. After adding the catalogue
refresh, the same Edge tab showed both CLI workspaces without a manual
refresh. Selecting the second workspace opened its own session. A legacy
desktop tray owner was already present. The isolated server reported
`windows_tray=false`.

## Storage

The initial native rebuild failed on an MSVC JSON comparison. Explicit
string extraction corrected it. A focused persistence test exercised
abort and commit, a queued write during each, recovery of a synthetic
encrypted credential, and preservation of the previous database.
The first Settings render exposed a duplicate JavaScript declaration.
Moving storage setup into a separate function fixed it.

In Edge, Settings → Storage displayed the test folder. After Review move
and Move data, the path changed in place. The same process (19132),
generation (1798765966820219600), IPC endpoint (`lrpc:17642`) and browser
port (50594) remained live. Both workspaces retained their sessions.
One more CLI session was created in each workspace. Edge displayed all
four. A move inside a registered project was rejected without creating
the requested directory.

After that live test the isolated server was deliberately retired for a
separate recovery check. The CLI opened the second workspace first.
The new server (39772) recovered all four exact session IDs, including
both post-move writes. The original database file hashes remained unchanged.
The isolated test server was then retired.

The move covers workspace databases. The protected runtime, access records,
workspace index and storage location record stay in their original folder.
Existing project files stay at their registered paths. This run used two
open workspaces on one local volume. Other operating systems, cross-volume
changes, installed service recovery and a crash during publication remain
separate acceptance work.

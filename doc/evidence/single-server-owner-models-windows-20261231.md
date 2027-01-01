# Owner model defaults on Windows

## What changed

The managed server opens a separate xlang3-backed database under its
protected account root. Secondary workspaces receive the same backend
reference through the authenticated mount path. Model keys remain in
the encrypted credential store. The registry participates in the existing
storage move protocol and has no workspace locator.

Workspaces with a local registry or legacy provider setup keep it.
The model gateway and execution authority use the same credential source.
Tool permissions, sessions, MCP and folder membership use the workspace
store. Each runtime checks the registry revision before admitting work
and validates each saved route against its own trusted policy.

## Native checks

The provider test opened two runtimes before the first save. The other
runtime observed the new profile and rejected a stale save. Two identically
named sessions retained independent model and access choices. The test
checked that neither workspace stored a copy of the shared key.

A controlled executor held a run open while another workspace rotated
the model key. The first workspace rejected a stale submission. Its worker
resolved the original credential after rotation, then completed. The next
worker resolved the new credential. Both checked authority metadata.
Reopening the database preserved the new revision. A different owner
database was empty, a local override stayed private and changing the
trusted route destination caused rejection.

The Windows storage fixture first failed because its inherited temporary
directory permissions allowed another principal to write. The test now
creates a private directory with an explicit owner and system ACL.
Production permission checks stayed unchanged. Reopening the same owner
store from two primary folder paths retained the record. The workspace
catalogue stayed empty.

Five focused tests passed in 2.17 seconds. They covered workspace storage,
provider profiles, permission grants, authority and session goals.
These checks used synthetic credentials and an injected executor. No
live provider, separate Windows login, interactive UI or live data move
was exercised.

## Release verification

Revision `e49c1c28` passed all 96 native Windows CTest registrations
serially in 161.01 seconds. The 101 Node-dependent tests were excluded
by request. The same 7,734 paths and content hashes were present before
and after the run. The inventory SHA-256 was
`1e629989eee6a9e65959b4c72854c0d46f11c4c4c51a77c00af263a3fd06fdfb`.

The staged x64 Release executable SHA-256 was
`b41c7d0aac5af4afbf9f32bf6e8cdd807abd3fde34a0b1033ff80567d270eb12`.
The package matched all 1,730 manifest entries and ten embedded icon
frames, including 16, 20, 24 and 32 pixels. No xMind process, registered
XMindServer service or listener on the previous UI port was present.

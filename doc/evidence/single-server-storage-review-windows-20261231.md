# Windows storage review and recovery

## Missing data

Before the fix, xMind recorded the list of databases only during a move.
The first regression test closed the owner store, temporarily renamed its
database and attempted to reopen it. The native workspace test failed with
“Startup silently recreated missing owner data.” This used a temporary
owner root and never touched the user's data.

The server now records the identity of each store on binding. It checks
for missing or empty files and unavailable directories before opening a
known store. A new database created between moves joins the inventory.
Offline copies use the same trusted xlang3 imports as the local registry.
The server verifies the registry's root before starting a move.

## Preview and confirmation

Settings sends an empty confirmation for a preview. The native handler
authenticates the browser session and returns the names and primary
folders of affected workspaces, plus a separate shared-model indicator.
The server binds the confirmation to the protected owner and data folder
identities, source and destination paths, and sorted database inventory
with the displayed workspace labels. It recomputes this value before
creating the destination. A stale review returns HTTP 409. Authentication
and the owner's local access checks still apply on confirmation.

## Test coverage

The native fixture exercised the production Windows movement code with
temporary protected storage and a synthetic credential. It checked that
preview created no destination, a registry entry without data stayed
out of the list, and a live owner database moved successfully. A write
after the first move survived reopening. Temporarily taking the moved
directory away caused the next open to fail without recreating it.

The fixture added a database between moves. The old confirmation was
rejected, and the new review included the workspace name and root plus
the shared models. Removing the offline directory blocked the move before
destination creation. After restoration, a further write and second move
preserved both database records and the exact credential. Attempts to add
the current and previous data folders to a workspace failed.

Four focused CTest cases passed in 5.83 seconds. A separate xlang3 adapter
test covered 18 workspace header and seven storage request cases. It
checked exact preview and confirmation payloads and rejected old, missing,
malformed and extra fields before native dispatch. The browser controller
was also exercised in a JavaScript harness with simulated controls and
responses. The harness covered literal workspace labels, cancellation,
location changes, stale review errors, malformed responses, closing the
dialog during preview and successful confirmation.

This run did not open xMind or render a browser, move actual user data,
cross volumes, or interrupt a move during publication. The [prior live
storage exercise](single-server-storage-windows-20261231.md) predates
the confirmation protocol.

## Release verification

The Windows x64 Release build at `e7802a77` passed 96 of 96 native
CTest cases serially in 160.55 seconds. The other 101 registrations
require Node and were excluded by request. All 7,734 input and binary
paths and hashes matched before and after the run. The inventory SHA-256
was `a04f3a0a5e7c92a8cd0789067affe9456badb28e3630641f4d09ef60d157633d`.

The executable SHA-256 was
`c4adccebef326135a699e84acb4752c366d077e295bf4f4e7ec8cd32891115b2`.
The package matched all 1,730 manifest entries and ten icon frames.
The same 25 adapter cases passed with xlang3 against both the source and
the staged module. The adapter and package files stayed unchanged across
each check. No xMind process, registered XMindServer service or listener
on the previous UI port was active afterward.

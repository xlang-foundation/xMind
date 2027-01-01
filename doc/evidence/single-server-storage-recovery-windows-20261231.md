# Windows storage recovery during a move

## Reproduction

The original workspace test failed with “A crash left staged private
databases eligible for project access.” The original database was still
active. The problem was that the abandoned copy appeared in neither the
active location nor its recovery history. The workspace overlap check
would have allowed that directory.

The server now writes a protected destination record before copying any
data. It keeps interrupted destinations outside project access across
subsequent moves. The separate, atomically replaced location record
remains the sole authority for opening databases. If that decision is
missing after a move, startup reports an error instead of reopening an
older copy.

## Process checks

The Windows workspace contract exercised the production movement code
with a live owner model database and an offline workspace database. It
started two hidden copies of the contract executable. Each terminated
itself without orderly database shutdown. The parent waited for the
specific process handle and required its expected exit code.

1. A deny-delete reader held the old decision file open. The first
   child exited with code 71 after both copies existed and the new
   decision file had been flushed and closed, before replacement.
   Reopening selected the original databases. Both accepted a new write.
   Registering the staged directory as a workspace was rejected.
2. The second child moved the updated data to a different destination
   and exited with code 72 after publication, before acknowledging the
   operation to a caller. Reopening selected the new location. Temporarily
   removing the location record prevented startup. Restoring the same
   record recovered the latest write. Adding a subdirectory of the first
   abandoned copy to a workspace was still rejected.

The offline workspace's abandoned copy retained marker 1 and its original
retained marker 2. The published databases advanced through marker 4.
Those distinct values check that no post-restart write reached a stale copy.

## Cross-volume checks

The fixture verified distinct Windows volume identities and completed a
round trip from the temporary directory on C (NTFS) to a private test
directory under the build on D (ReFS) and back. On D it temporarily
renamed the selected directory while the stores were closed. Reopening
failed without recreating the directory. Restoring it preserved marker 5.
The second move carried marker 6 back to C and both stores accepted
marker 7. The previous destination and interrupted copy stayed excluded
from workspace access.

The four focused cases passed in 6.81 seconds. The workspace test log
confirmed both publication boundaries and the C to D round trip. These
checks simulated process loss with native test executables. They did
not launch the desktop application, modify user data, install a service,
disconnect a physical drive or simulate power loss.

## Release verification

Revision `4c7f33c2` passed all 96 native Windows CTest entries serially
in 161.02 seconds. The full log also recorded both process interruptions
and the C to D round trip. The 101 Node-dependent tests were excluded by
request. The paths and hashes of all 7,734 inputs and binaries matched
before and after validation. The inventory SHA-256 was
`015b38204515f1e2e864f61e507de25ae822bc306e86f674a78df2f5aae1ff05`.

The staged x64 Release executable SHA-256 was
`fe5f04cc8b4e418bcb4fb6c0846053b8b446e1760ee51dbda7e0b203241b4742`.
All 1,730 manifest entries and ten icon frames matched. No xMind process,
registered XMindServer service or listener on the previous UI port was
present afterward.

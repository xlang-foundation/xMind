# Windows workspace IPC acceptance

Tested the local x64 Release development package. The xMind executable
SHA-256 was `a7a1e3d4e8274b79ccf5987c8c87e46dca403ee6394623269d09b3c6e1b3d9c0`.
The manifest verification covered 1,730 files. The original desktop
installation, settings and sessions were left running separately.

* A packaged CLI initialized a workspace with a private custom data root.
  Later clients omitted the data root and used server discovery. Looking up
  a missing workspace and specifying a conflicting root returned an error
  without creating directories. A duplicate folder attachment was rejected
  without advancing the membership revision.
* The original CLI failed to resolve an attached folder. After the fix,
  the current directory resolved to the exact same revision 2 as the primary
  folder. Attaching that directory to a second workspace caused implicit
  selection to require an explicit primary folder.
* Edge showed both workspaces and both folders in each. Changing the first
  workspace name in Edge updated CLI list and info without changing revision
  2. The list was byte-identical after an isolated server restart.
* Two concurrent cold workspace launches reported the same process (39196)
  and only one reported starting it. Two simultaneous additional serve
  commands exited 0 silently and the server generation stayed unchanged.
  The isolated test server was retired after identity verification.
* IPC tests checked service version, typed results, unauthorized access
  and stale bindings. The first ambiguity test modified membership before
  an existing archive assertion. It was moved after that assertion and
  reused the existing shared folder. Both focused tests passed, then the
  final 94 native tests passed in 152.80 seconds with unchanged input and
  binary hashes. The remaining 101 registered tests require Node and were
  excluded under the user's instruction.

These results cover one Windows owner. Separate OS accounts, service
installation, Linux and macOS are outside this check.

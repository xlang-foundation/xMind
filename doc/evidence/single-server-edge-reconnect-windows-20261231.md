# Two Edge tabs and a stopped-owner upgrade on Windows

This exercise used the x64 Release package, a private portable test store
and two temporary tabs in the same Edge profile. The original desktop
workspace and existing browser tabs stayed separate. No Windows service,
model provider or external website was involved.

## Reproduction

The primary workspace was WorkspaceB. A managed CLI client registered a
third workspace, ScopeC, with a graph containing two file reads and a
dependent human input. It created a control session in WorkspaceA and
a review session in ScopeC. Both reads completed. Graph `scope94` paused
at the human step. A separate read attempted the wrong CLI command,
`graph-run` with only the root ID, and exited with an argument error.
`graph-children` and the session goal showed the actual state.

At `9397284e` both tabs showed the same list of three workspaces.
The first displayed the paused review. Selecting WorkspaceA in the
second tab interrupted the first tab's observation. The first tab
correctly rejected a test answer and told the user to select the
workspace again. Clicking ScopeC did not reconnect. The sidebar had
only refreshed its local list and the controller ignored equal IDs.

In the second tab, Settings → Storage showed the isolated data folder.
Review move listed the destination, all three workspace names and
primary folders, and shared models and encrypted provider keys. Cancel
restored the editable form. The proposed directory did not exist afterward.

## Recovery and verification

Revision `91d224ea` checks the authenticated catalogue on an explicit
click of the current workspace. It ignores stale responses and leaves
a matching connection in place. During the package upgrade, WorkspaceB
started but a CLI read for WorkspaceA failed with “Workspace needs a
compatible runtime before it can join the machine server”. The secondary
workspace still referenced the previous generation of the same owner.

Revision `ea16cdd8` verifies that previous binding, the replacement owner
and both runtime manifests before mounting an eligible stopped secondary.
The native client returned the original goal records for both sessions
byte for byte. ScopeC still had the one paused graph, with its completed
reads. No replacement graph was submitted.

1. Open two tabs on the same server, show ScopeC in both and open Activity.
2. Switch the second tab to WorkspaceA. Submit a distinct test answer from
   the stale ScopeC review. Verify the workspace warning and paused task.
3. Click the already highlighted ScopeC name in the first tab. The paused
   review returned without a manual refresh. The stale answer was absent.
4. Enter another answer and click ScopeC again while the binding matches.
   Verify the draft is still present. Submit the new answer explicitly.
5. Edge showed all three nodes completed and the goal awaiting review.
   The CLI returned one attempt, the correct decision and no stale answer.
   WorkspaceA still had an empty history and its initial goal record.

Both temporary tabs closed. Each portable test owner was stopped after
checking its image, process ID, birth and tray record. The final status
check returned offline. No tray icon or service registration remained.
The test used a waiting human step, not an executing system command or
a second Windows login. The step supplied data and granted no privileges.

The test input and package inventories matched before and after each
phase. SHA-256 digests in chronological order were

* `ca5c65c87e20e18b1396a17efd523f4eabe029da9c0129cf4ce05f64dab16b4e`
* `36ff66f47f5395b6a22858d3efa0970d4ec58a9c7b29f76d1857db6c3a6359aa`
* `d5d7c042bbd178096c1eb4ae6fdbec9b6244595c7047c241221b746a2a31f754`

## Final Release checks

All 96 native Windows CTest cases passed serially in 162.00 seconds.
All 7,738 input and binary paths and hashes matched, inventory SHA-256
`f31e771b1a24e7c6507a5b80197e936d8f848e654cc9075206ec9001ff99007d`.
The 101 Node-dependent tests remained excluded by request. MSVC emitted
the existing C4819 code-page warning. The packaged xlang3 helper passed
18 workspace and 7 storage adapter cases. Both web scripts matched the
source and the runtime loaded by the test server. The complete manifest
matched 1,730 entries and the CMake SDK comparison matched 31 files.
Release xmind.exe SHA-256 was
`fd4a96961b1ecd043e3e45ad707ab143903e9f18f9b8306cdd37cd7078f2cd61`.
The retained isolated fixture includes the upgrade generations. No
cleanup of the previously policy-blocked directory was attempted.

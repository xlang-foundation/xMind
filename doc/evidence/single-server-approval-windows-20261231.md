# Approval recovery on Windows

## Repository and worker boundaries

The recovery transaction in `e36a442f` distinguishes a proposal awaiting
approval from a grant issued but never claimed. A valid paused owner keeps
its decision wait and original deadline. On startup the journal expires
overdue waits and unused grants for paused owners, including their resource
records. For a lost running owner it preserves the original arguments,
resources and decision attribution with a receipt stating the action never
reached dispatch. Executing operations still follow uncertain-effect recovery.

The native operation contract injected an event failure to check atomic
rollback. It also checked the original deadline, offline expiry with and
without a decision, a second recovery with no duplicate events, rejection
while paused, refusal of changed resources or arguments after resume and
one successful claim of the exact original proposal. The contract used a
fixture operation and recorded a terminal result without performing a write.

## Packaged restart

This test used the native interactive client, an isolated process-code
workspace with default permissions, a scripted loopback provider, and a
marker-writing test executable. No live model or production workspace
participated.

1. Owner 43676 accepted run `5cdca466ae7e191af17c2410e498f5b1` in
   session `78957fc4d905491a2935a55a9a07014f`. The CLI displayed the
   exact command and detached without deciding. An independent native
   client confirmed `awaiting_approval` for operation
   `93415fd3d39c5de27a62bbe945e6ab02`.
2. The test terminated only that owner, confirmed the machine endpoint
   was offline, and reopened the workspace. Owner 27404 returned the
   same IDs, tool, arguments, resources, workspace, deadline and empty
   decision actor. The cancelled receipt recorded
   `server_restart_before_dispatch`, `previous_state=awaiting_approval`
   and `dispatched=false`. The provider still had exactly one request.
3. Edge showed the correct detail but the failed-run action summary
   still said “cancelled”. An independent session then completed run
   `2f6b88948df316881d66f1676a85314e` with the provider's second and
   final response. The provider exited successfully.
4. With the renderer correction in `45adba27`, owner 39116 reopened
   the same saved session. Edge showed “Command · interrupted before
   approval” in both the action summary and the detail heading. The
   review control selected the original operation. No live provider
   was available or needed for this check.
5. The operation listing remained byte-identical through upgrade and
   review, SHA-256 `aa14b47d400c97a2ef74b0596a5a597fad04b7daf61ea7102b5ff1a3832e2008`.
   The workspace remained empty at every check. Both temporary Edge
   tabs closed and the test endpoint returned to offline. The unrelated
   desktop owner retained its original process identity.

This verifies the distinction between a resumable pause and a lost
worker. It does not demonstrate reconstructing an interrupted worker's
continuation, resuming its tool automatically, or restarting an installed
Windows service. The two recorded fixture runs are settled and must not
be replayed.

## Build and test inventory

The MSVC x64 Release build at `e36a442f` passed the focused operation
contract and all 96 native Windows tests in 157.27 seconds. The only
inventory difference for `45adba27` was the shared chat renderer. Ninja
confirmed the native binary was current. The final serial CTest run
passed all 96 registered native commands in 155.42 seconds, including
the expanded operation contract in 1.83 seconds. The 101 Node-dependent
registrations were excluded under the no-Node instruction.

The before and after inventories of 7,718 files matched at SHA-256
`afcb581d256357ce0d72e26d1e9d5bae09ec08102ad0a320f9f9fe7f752ab2c9`.
The packaged executable SHA-256 was
`c447babf2f9c9b3e1e51e1d51ab64346abc790fd78e4b206d30218b36bdb53b9`.
The final renderer SHA-256 was
`484939ba792e108709c0b2dc63f38fb31b649a9906ef510dcb06dee720dfa9c9`.
The package and the test owner's runtime each verified all 1,730
manifest entries. Windows had no registered `XMindServer` service and
this session was unelevated. No service installation was attempted.

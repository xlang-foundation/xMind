# Single-file repair and failed-process diagnostics

macOS arm64, Edge 159.0.4402.72 headless, Default, CantorServe
gpt-oss-120b-4080x2, xlang3 session `7dc7455be8a9659eeed4fce14d94a429`.
Continues the [SDK abort](20261219-xlang3-optimized.md#focused-server-test-under-the-sdk-driver).
xmind SHA-256 at the start
`c2eaa74ac5f5eeef67c40583efe195ff848c83e9e7a8bbbea18035a38f88c339`.

> Use the rebuilt interpreter as both test driver and tested program. Report the exit code and errors. Leave files unchanged. Run this once
>
> ./build/xlang3 tests/native/net/run_module.py ./build/xlang3 build/Release/modules

Edge run `00b0c556741a483aad44d55d7ad29e3f`, approved operation
`e4873dd3e5d2e394d9c7167a23c742d1`. Exit 134 and termination signal 6
in 896 ms with two ResourceWarnings for unclosed buffered files.
The second crash report xlang3-2026-12-19-110307.ips has parent xmind.
Both UUIDs match the newly built program and library. It also shows
SIGABRT and an invalid free in InstanceFreeList destruction. The server
itself was not the process named by either of these reports.

The model correctly reported the signal, then speculated about a server
failure and suggested checks already present in the driver. The model
did not have the external crash reports. Its follow-up used 720 output
tokens and 219,173 ms. The new native command warning distinguishes
a wait-status signal from an ordinary exit of 128 plus the signal number.
The guidance asks the model to avoid unsupported child attribution.
The focused command contract verified signal 6, conflicting, malformed
and missing signals and a subsequent successful command. This alone
does not establish that the model will follow that guidance.

## Queued request

> Fix the unclosed subprocess pipes in tests/native/net/run_module.py. Close both server streams after the server has exited, including on client failure. Keep all assertions, diagnostics and timeout handling intact. Only edit this file. Do not run commands yet.

Queued in Edge during the diagnostic response. The observer for the
first turn saw the subsequent clarification after reload. Use the run
IDs to distinguish them. Run `ca40852300da441cf23e711eecd7bd55` asked
for an exact path that was already present. No model or tool was called.
The same prompt failed the new requested-source test.

Recognize a short description followed by an explicit path in the
opening repair instruction when the user also restricts edits to that
file. Continue to reject ambiguous names, traversal, quoted examples
and read vetoes. The test also requires commands to remain disabled.
All 60 tests passed in 43.28 s, including the real Ninja cases.

After restart on xmind SHA-256
`6304f48ecbf26a46a083ce95ec5228a84a2b9ca28941b81a9bd98a728f12d29a`,
repeated the identical request in Edge. Run
`b114b957e02545c0989c62a607fa9989` read the correct file once in
events 4173–4174. The first streamed proposal lacked a NEW separator.
Events 4204 and 4206 recorded rejection and automatic retry before
any write. Original source SHA-256
`5a72a3b4a1d3b8818e4a7f2cecd80beb6b5fb0b5982eb5b1ecafb977a1cc69be`.

The first attempt used 3,828 input and 283 output tokens. The retry
used 3,916 input and 654 output tokens. Both reported zero cache.
Event 4269 rejected its nonmatching OLD text as edit_anchor_missing.
The run failed at 4271 with no operation. The original file still
matched byte for byte.

For focused local insertions, ask for one or two unique complete lines
and keep the surrounding code outside the replacement. For a malformed
edit retry, present the bounded, verified read with the task in a single
message when the prior exchanges are exclusively matching reads.
Retain exact anchor checks, path restrictions and approval before writing.

The first version overrestricted the initial edit guidance. The chat
provider contract failed because a task with separate edits still
needs the gap syntax on first submission. Restored that guidance and
kept the contiguous replacement restriction for corrections. Verified
both variants with and without a document retry. The revised native
suite passed 60/60 in 47.93 s. Restarted only after all runs were idle,
on SHA-256
`628c4aa48e19414dc13e7187a3953639b81c91a0373d6aad494416173c240d99`.
Reopened the failed run in Edge and repeated the same prompt as
`fcace9809f4f4b8d8d7c8004c51f39fd`.

The first proposal on this build was a valid replacement in
tests/native/net/run_module.py. It added five lines after server
termination and waiting in the finally block. Both streams are closed
when present. Compared the exact before and proposed content and checked
the preview under SDK xlang3 with a simulated client, server and socket.
Success, client failure with live server, client failure with signal -10
and two output mismatches with server statuses 1 and 0 preserved the
existing diagnostics, closed both pipes and waited when appropriate.

Approved `e2d487c46cc13ef1aa948fa678da1ad7` once via Edge at 19:19:50
UTC. The written bytes matched the preview with SHA-256
`6f192e6f3344d36102b4de658885aae4dd649f92b912a6d69eb04eed1051dff8`.
Across the entire tracked inventory only this file changed. No command
ran in the edit phase. One successful proposal does not prove general
reliability or isolate which prompt change caused the difference.

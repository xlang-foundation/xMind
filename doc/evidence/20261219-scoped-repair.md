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

## Retest through the Edge queue

> Now run only xlang3_cli_net_module_server_client once with CTest in build and show failure output. Report the result and exit code briefly. No edits or retries.

Queued during the edit. Run `adc6398dff503605412b85b2e5c9c089`
executed approved operation `9dc2a0fa0a18e94cfe785c945d29d612` once.
CTest exited 0 in 1,078 ms. Test 53 passed in 0.78 seconds. The
tracked file hashes matched the post-edit inventory, port 18173 had
no listener and no new xlang3 crash report appeared. The log SHA-256
was `82d301db36a32615c6d0422bfa4ae154e85f5bbf39ca2c8e79f8fd49ddbe35a4`.
The checker from the [build receipt](20261219-xlang3-optimized.md)
passed with range `53,53`. This assisted run establishes one successful
retest with the SDK driver. It cannot establish the cause of the abort.

The observer expected exactly 44 runs until it saw completion. It
exited with an assertion when the queued follow-up became run 45.
Journal event 4476 records the correct one-test verdict and exit 0.
The first run was completed and the follow-up had a distinct ID.

## Complete Release suite

> Run the entire CTest suite once with ctest --test-dir build --output-on-failure. Report totals, exact failed test names and exit code. No retries or edits.

Run `44fe8a6296942a2ffbebba6a13be0d5d`, Edge approval
`5408f60864154fad07f1216aa6e6c67d`. Command completed in 20,230 ms
with exit 8. The operation succeeded in launching and collecting the
command. The suite failed. The checker without a selection verified all
62 names, commands and verdicts, returning 1 with 50 passed and 12 failed.
Case 53 passed again. Tracked hashes stayed unchanged. Log SHA-256
`ba150196fe52a8c1aa8e2d3f3426c26dd6f0b220d1d1d004cb83b25e5e0b4074`.

- `xlang3_static_runtime_shutdown`
- `xlang3_interpreter_tests`
- `xlang3_pydantic_core_schema_gather`
- `xlang3_curmodule_probe_import`
- `xlang3_cli_ssl_module`
- `xlang3_cli_hashlib_module`
- `xlang3_cli_argon2_module`
- `xlang3_cli_real_native_imports`
- `xlang3_xlang1_compat_import`
- `xlang3_cli_fixtures`
- `xlang3_ipc_lrpc_server_exit`
- `xlang3_ipc_lrpc_backpressure_server_exit`

The final reply matched exit 8, totals and all twelve names. The
initial usage audit incorrectly required a call for local clarification
turn 23 and missed first-token times on turn 24. For those two rejected
attempts the next journal event held the matching rejected attempt ID
and timing (77,392 and 78,706 ms). The updated checker validates those
records and the exact local event sequence.

After reload, `Tools/check-edge-usage.mjs` matched all 27 expanded
turns and 46 requests in session `7dc7455be8a9659eeed4fce14d94a429`.
Four retries, four failed turns, three cancelled. Model time 3,835,653 ms,
wall time 5,364,311 ms. Reported lower bounds were 165,453 input, 6,437
output, 171,890 total and zero cached. Missing usage prevents a claim
that every request had zero cache hits.

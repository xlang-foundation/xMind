# Effective model limits in Edge and CLI

Mac ARM64 integrated build based on 66f4902e with existing working tree changes, executable SHA-256 `83dca48f32015bdb3a892f8aa67a89f12db4c80ee57d38eae6e0f2846ae3a248`. Trial 373 passed four native contracts but the new CLI diagnostic let a synthetic 64-character token pass as an attempt ID. Trial 374 requires the POSIX 32-character lowercase hex form. The requested-source, POSIX commands, chat provider, repository and Node application CLI contracts with Ajv passed. Trial 375 passed 749 tests in the [nine UI suites](20261215-parent-stream-recovery.md).

## Original policy

Use Edge, Default access and CantorServe gpt-oss-120b-4080x2 in vue-benchmark session `3d0573ef8d9175829290c10f45999d73`. Submit once and expand the request totals while it is running.

> Run make -f intervals.mk check once. Report just the test count and exit status from this run. Do not edit source files.

Run `b74d74a4710b44d88fb939bab3496a2c` failed before any tool or approval. Both attempts had a 300,000 ms call limit, 60,000 ms idle limit and shared 600,000 ms run budget.

| Sequence | Attempt | Remaining ms | Outcome |
| --- | --- | ---: | --- |
| 41680 | 315756c82ae532c08e53eaa1ee819870 | 599,988 | Empty stream, 4,455 input, 43 output, zero cached |
| 41689 | 452b9ff79024cc1dc0f8147230e18792 | 527,754 | JSON retry, idle timeout waiting for headers after 60,104 ms |

Edge displayed both sets of limits and the failed phase. The initial CLI success assertion failed as expected. Reviewing with watch --jsonl --diagnostics returned exit 1 at 41691, both matching attempt IDs and no tool or operation. Resume after 41680 returned only the second limits record and subsequent events in order. Default projection showed progress at both sequences. Resume at 41691 produced no rows. No command ran. This is failure evidence, not a successful benchmark.

## Revised JSON idle policy

Trial 378 uses the integrated Mac build based on ec848af2, SHA-256 `a77e9d1c5618312feab14f0912bac0cf74a0c4f6abcbe7ecc65187eb8c889bd3`. A non-streaming document can stay silent for the entire generation. For this fallback alone the POSIX direct agent now allows 180 seconds of idle time with the default profile, capped at the effective call deadline. Ordinary streams retain the 60-second setting. Call and run ceilings remain 300 and 600 seconds. The retry count is unchanged.

The [controlled peer](../../Native/tests/chat_provider_peer.mjs) first sends a successful empty stream, then withholds JSON headers for 650 ms. The test uses a 300 ms initial idle setting with a 2,500 ms remaining call. The new policy accepted exactly one complete validated read proposal and retained both usage receipts. Independent stalled-header and stalled-body tests still timed out without completing an action. The POSIX command contract checked the real durations, including 855 ms left. All four CTest cases and the application CLI suite passed.

For the live check, send the exact same request in the same Edge session after deployment. Keep the failed run visible and observe the new run via the application CLI. Confirm the workspace, executable and arguments before permitting a command. The expected test count is six fixed cases plus 1,000 seeded cases.

Run `f5294f0f027f47dd8cfdf256818c6bc8` received an empty stream and retried once. The CLI and Edge agreed on idle limits of 60,000 then 180,000 ms. The second request had 528,117 ms remaining in the run and returned HTTP 200 after about 72 seconds. Both replies were empty despite reporting 4,510 input and 43 output tokens each. The terminal event at 41726 reported provider_incomplete_action, so the success check failed. No tool was invoked. This verifies the longer wait on the live service but leaves the command request unresolved.

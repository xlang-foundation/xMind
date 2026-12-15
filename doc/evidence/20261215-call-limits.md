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

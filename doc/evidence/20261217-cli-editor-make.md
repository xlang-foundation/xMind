# CLI, VS Code and Edge handoff on macOS, 2026-12-17

Used the existing vue-benchmark workspace, Default permissions and CantorServe gpt-oss-120b-4080x2. VS Code ARM64 1.151.0 ran the installed external 0.1.120 extension in the benchmark profile. The interactive test driver exited 1 when the editor was quit manually. The observations below come from the actual sidebar, Edge and journal. This was not an automated editor suite pass.

## Reproduction

Use the [interval benchmark](20261217-interval-recovery.md) with intervals.mk SHA-256 `1bbe809df600e5c33d1fbd1146da90a55fd9a1b9bd7650b21165bba185405a99` alongside the unrelated default Makefile. Start with Tools/application-client-v1.mjs followTurn, diagnostics and tool receipts enabled. Select the resulting session in Edge and the installed sidebar.

1. CLI — “Read intervals.mk. Which target runs the checks and what exact make command would run it? Give one short answer. No edits or commands.” On the original runtime the model answered `make check`. The dry run failed with no rule for check.
2. Sidebar — “Run make -f intervals.mk check once. The default Makefile is for a different program. Report the number of interval checks and exit code. Do not edit the sources.” Empty stream followed by empty JSON reply. Both clients showed failure. Zero tools started.
3. Sidebar — “Run make -f intervals.mk check”. The empty stream recovered on retry. Both clients showed operation `a0bcf07227968283e34d75c8db2ce3b2`. Reviewed the recipe and approved once in Edge. One execution, exit 0, 1006 checks passed. The sidebar reported the correct result. Independently ran intervals_test and Tools/check-interval-input.mjs against intervals_demo with the digest from the benchmark. All 1006 checks and 10 valid and 18 invalid inputs passed.

Session `b1db4191f95b255817a388a0b5d341b3` on runtime SHA-256 `216c2dc8a3d043a36e7f85aa31b64edbd4ade77d873c64a07fa99a35fcc373d8`. Both clients showed 9978 total tokens. Tools/check-session-usage.mjs verified all six request totals and dispatch limits. Edge showed 210.5 seconds of model time and 315.4 seconds of turn time including approvals.

| Run prefix | Requests | Input | Output | Cached | Result |
|---|---:|---:|---:|---:|---|
| app_23c0b8af | 1 | 1409 | 86 | 0 | Incorrect command |
| fffaf14a | 2 | 3486 | 129 | 0 | Failed |
| a1ff67ba | 3 | 4735 | 133 | 0 | Passed |

## Same question after the change

The read-only answer prompt now includes the explicit Make prefix for a named simple .mk path backed by the matching file receipt. No execution privileges changed. The requested source, POSIX commands and chat provider native contracts passed in 13.54 seconds. The Mac runtime SHA-256 is `e6bf9ec06227f23fc5a446c21684f7554ee20479923a81e6c3fc95ff73a1a4b8`. The restart comparison found zero missing or changed prior rows across runs, operations, events and session_inbox.

Repeated step 1 only in fresh session `00dd677ebab9166b43891b5a47342eb1`, run `app_b70cda2de3930cd2ce25ab72d93bfcffc4c5f6af4fec4018b962e8f740aeee55`, events 99370–99409. Edge showed `make -f intervals.mk check` in 32 seconds with 1451 input, 52 output and 0 cached. CLI exited 0. Confirmed with `make -n -f intervals.mk check`. No command operation during this inspection. The managed cinema page rendered 1593 entries after restart.

One successful replay leaves intermittent empty replies, broader editor parity and Linux and Windows qualification open.

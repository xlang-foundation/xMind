# Queue, deny and revise a C++ edit in Edge on macOS

Use the [bytefreq exercise](20261217-bytefreq.md) in the existing Vue
benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. This run used
external Edge, Default permissions and CantorServe gpt-oss-120b-4080x2.
Session `11086d57b1e234e149aabfa927ba97e5` retains each attempt. Save
the source and executable outside the workspace before the trial.

## Before the fix

With the Mac executable starting c246b998, enter this prompt.

> Run ./bytefreq --test once and report the exit code, stdout and stderr. Do not edit files.

Queue the following while waiting for the first token, then reload Edge.

> Change bytefreq.cpp so --test prints a success message. Rebuild and run the self-tests.

One queued prompt returned. Review and allow only the baseline executable
with the single --test argument. The first model response lacked command
evidence. xMind required a real command, ran it once and reported exit 0
with empty stdout and stderr. Queue item `inbox_c4ee741c614d4fb58f9460b09f734fb3`
was claimed once. The second turn and a manual retry through Edit prompt
both failed. For turn four, enter the following.

> In bytefreq.cpp, print OK on stdout when all self-tests pass.

Turns two through four each got an empty stream response and an empty
JSON retry. They made no workspace calls, including no source read.
Output token counts alone gave no usable action. The cause of the
provider's empty content remains unknown.

## Fixes and reproduction

The new source contract initially failed on the queued prompt. Commit
188d8c03 routes both imperative forms through the existing guarded read.
Commit e9094fe3 retains measured elapsed time and first-token latency
on rejected command and browser evidence replies without storing them
as accepted assistant messages. The original first request still has
unknown TTFT. No historical data was overwritten.

Build xmind, agentflow_repository_contract, xmind_requested_source_contract
and xmind_posix_commands_contract in the existing configured Mac build.
Run the following from its build directory.

```sh
ctest -R '^(xlang_repository|native_application_cli|native_posix_commands|native_requested_source)_contract$' --output-on-failure
```

All four passed in 49.76 s. The timing contract covers zero first-token
latency, impossible durations, a conflicting assistant receipt and session
projection. The first compilation of the test had a local variable name
collision, resolved before the passing run.

## Live denial

After backing up the database, restart with executable SHA-256
`908d38c62556b2e66a0d0a018890785bc5ad284c3371b48db4dee31a94448994`.
Open the same session and repeat the queued prompt. The complete read at
event 108860 preceded model dispatch at 108862. The proposed three-line
insertion at line 125 printed OK on success. Reload during approval.
The same operation `d031105276c8fb4d8ab20437f563a55d` and diff returned.
Deny it. Events 108883–108886 recorded denial and cancellation. There
was no command. Both files compared equal with cmp against their saved
copies. The SHA-256 values were

- bytefreq.cpp `1e76b66291fe79bd1b8797094f7c59dd8e3c07ca92c789218c3507a9f6b8184b`
- bytefreq `26e415a66dd3aaca9bdfab7d448e54a802eae01ccc88ec3aa4fc80053c5237a7`

Choose Draft revision and append this feedback before sending once.

> Print exactly PASS followed by a newline on success. Keep normal output and mixed flag errors unchanged.

The new read at event 108890 returned 137 lines with the original source hash.

Approve operation `569989bea127a0b93d32aea2d03216ba` after inspecting
the diff. Only the return at line 125 changed. A successful self-test
prints PASS and returns 0, while failure returns 1. Independent Clang
compilation outside the workspace with -std=c++17 -Wall -Wextra -Werror
-pedantic passed. The two existing graders passed 39 valid, 40 invalid
and eight flag cases. The exact success bytes were 50 41 53 53 0a.

## Build selection failure

The same turn next proposed /usr/bin/make without arguments. The
workspace Makefile builds leapyear from main.cpp. Deny the command.
The source edit survived and the original executable was unchanged.
Send a separate request.

> Rebuild bytefreq from bytefreq.cpp and run its self-tests. Report the output and exit status.

Turn seven proposed the same unrelated command. Deny it. Neither
command ran. The first refusal click in turn six timed out in browser
automation. The operation remained pending, so reload and verify its
identifier before denying. The backend recorded only one denial.

The new named-source test first failed to recognize the compiler-to-test
transition. After the prompt change, the requested-source, POSIX command
and chat provider contracts passed in 20.22 s. The change guides the
model using the exact source and removes an unrelated make example from
compiler guidance. It does not establish that a given recipe is correct.
Review the arguments and actual build inputs before approval.

## Live retry after 986a9021

With the Mac runtime SHA-256
`1d4f282e71ab8c2e5340b5363f65e7f39c4f66f4ce5e49da4802c08fd9fe9ac8`,
repeat the turn-seven request verbatim. Turn eight produced the following
operations in order. Review each vector in the benchmark directory.
There was no further user message between these commands.

| Operation | Command | Observed outcome |
| --- | --- | --- |
| 69d5983cba51988a5642f0dbdd28f7ee | `g++ -std=c17 bytefreq.cpp -o bytefreq` | Exit 1. Invalid standard for C++. The original executable still compared equal. |
| 7eab4754a1cd4843b7dfc06c796e0259 | `g++ bytefreq.cpp -o bytefreq` | Exit 0. No diagnostics. |
| 18ca07b9f54a8c91ac03c923a040a346 | `./bytefreq --test` | Exit 0. Five bytes on stdout, PASS plus LF. Empty stderr. |

The saved source SHA-256 was
`2719626ed76842bfa955a5bce722de6f69675d010cf4f8102df27e8267bd991d`.
The rebuilt executable SHA-256 was
`b5239e4da10536e790c78b696eaa67a286d60743faf573d6aac563b16516d460`.
With w set to the benchmark path, run these from the xMind root after
inspecting the source and commands. Both graders also passed on this
binary. The tracked diff and status excluding the two bytefreq files
retained their baseline hashes.

```sh
node doc/evidence/20261217-bytefreq-check.mjs "$w/bytefreq"
node doc/evidence/20261217-bytefreq-flags.mjs "$w/bytefreq"
node - "$w/bytefreq" <<'NODE'
const r=require('node:child_process').spawnSync(process.argv[2],['--test'],{encoding:'utf8',timeout:3000})
require('node:assert/strict').deepEqual([r.status,r.stdout,r.stderr],[0,'PASS\n',''])
NODE
```

## Metrics reconciliation

Open Metrics, expand each turn and compare the request rows with the
ordered model.usage events for the session. The table uses input/output
pairs in dispatch order. Every request reported zero cached tokens.

| Turn | Run prefix | Result | Request pairs | Total |
| --- | --- | --- | --- | ---: |
| 1 | ba76f8d8 | completed | 1314/45, 514/33, 1579/30 | 3515 |
| 2 | f3661c5b | failed | 2027/43, 1786/38 | 3894 |
| 3 | f9303ce2 | failed | 2098/45, 1857/44 | 4044 |
| 4 | f5caa8b3 | failed | 2141/47, 1900/48 | 4136 |
| 5 | baef810e | cancelled | 3407/145 | 3552 |
| 6 | 979110dc | cancelled | 3586/408, 4026/39 | 8059 |
| 7 | 400ef68a | cancelled | 2606/49 | 2655 |
| 8 | cab96f7e | completed | 2640/71, 2935/71, 1902/29, 3268/90 | 11006 |

Match budget.model_call.started to budget.model_call.finished by
attempt_id. Use elapsed_ms when recorded, otherwise subtract at_ms.
The final turn's four durations were 54363, 55219, 32431 and 61876 ms,
matching 3m 23.9s in Edge. The 17 calls used 39586 input and 1275
output tokens, 40861 total, including 265 output tokens on empty
replies. The model sum was 792999 ms. Summing run_status_clock.updated_ms
minus run.running.started_ms gave 886807 ms. Edge showed 13m 13.0s
and 14m 46.8s respectively.

The final reply accurately reported the successful compiler command,
self-test and exit status. A separate warning retained the initial
failed command because the successful invocation had different arguments.
This trial demonstrates recovery across turns. The revision turn itself
did not complete the build, and the new post-edit guidance still needs a
fresh combined edit, build and test trial. The successful build-only
follow-up cannot establish that entire gate.

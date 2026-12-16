# Consecutive command proposals and a deliberate rerun

The [interrupted C++ session](20261215-edge-draft-recovery.md) recorded
the same make proposal twice with different model call IDs. The operator
denied the second proposal. That run remains cancelled.

## Guard and reproduction

The initial POSIX direct agent guard compared consecutive standalone run_command
proposals within a turn. The [guard](../../Native/apps/command_replay.hpp)
requires matching executable and argument values, a recorded operation ID,
a retired process tree and, in this first test, a normal exit with code 0. A duplicate returns a
skip receipt referring to the earlier operation. No approval or second
process is created. The next model request can use the earlier output.
If the same proposal immediately recurs, the turn fails with
`repeated_command`. A different tool or a new turn resets the comparison.
For successful commands, multi-action batches retain the existing authorization and execution rules.
This check does not identify shell aliases or equivalent scripts.

The [native contract](../../Native/tests/posix_commands_contract.cpp)
tests different IDs, reordered JSON fields, different literal argv,
an intervening edit, a batch, denied and failed commands, timeout,
missing operation identity and an unretired tree. Run
`ctest --test-dir "$BUILD" -R '^native_posix_commands_contract$' --output-on-failure`
in the configured Mac build. The repository, chat provider, requested
source and POSIX commands contracts passed. The application CLI test
passed with AJV. The [nine JS suites](20261215-edge-draft-recovery.md#regression-checks)
passed 747 tests without skips. The staged POSIX translation unit also
passed Clang syntax checking with warnings.

For exact replay in session `3d0573ef8d9175829290c10f45999d73`, take
the first tool call from each recorded assistant message at 1388 and
1390. Pass each ID, name and arguments string as a ModelToolCall to one
CommandReplay instance, with single set to true. Return the parsed content
of tool message 1389 in the dispatch callback. Assert that the notice names
its operation and that the skipped result has executed false and no stdout.
The independent C++20 replay recorded one callback and one skip. It launched
no process. The initial native build needed an explicit JSON result type.
The first replay harness needed an explicit JSON-to-string conversion.
Both were corrected before the passing runs.

## Fresh Edge turn after deployment

The integrated Mac binary SHA-256 was
`2eb1e4cbe2a4da0be1edf39c3b81189d859195e8c7d17d70e0d2b35169c79282`.
The build included existing workspace changes. After a local service
restart, Edge restored the same session, including both cancelled turns.
Default permissions and CantorServe gpt-oss-120b-4080x2 remained selected.

> Run make -f intervals.mk check again now and report the exact number of passing checks. Explain the invalid input messages briefly. Do not edit any files.

Run `fdd00018782f4362bde123e959220f32` requested one fresh approval
for `/usr/bin/make -f intervals.mk check` in the Vue benchmark root.
Operation `51c6a7a7d21d7c01d3e9226dc25aeb6c` exited 0 in 1,236 ms.
The final answer correctly described the expected negative cases and
reported 1,006 passing checks. Independent execution confirmed the count
and 28 demo input cases. Test source, header, demo source, makefile and
the earlier Vue change remained intact.

Edge reported 2m 7.2s, 5,403 input, 214 output, zero cached and 5,617
total. CLI watch with diagnostics returned 175 schema-valid events,
one successful operation and request totals of 2,478 and 3,139.
Resuming after 40494 yielded exactly the expected suffix. The terminal
cursor 40641 returned no records. The live model did not propose a
duplicate in this turn. Suppression was verified through the recorded
proposals and controlled tests. Windows and live duplicate recovery
remain unverified.

## Failed commands and validation profiles

For a normal nonzero exit, the POSIX direct agent now compares the exact
executable and argument array or the validation profile ID. It requires a
recorded operation, an exit code in 1–255 and confirmation that the process
tree retired. A denial, cancellation or uncertain effect is never converted
to an exit result. An identical proposal is skipped even at the start of a
batch. That failure stops dependent actions in the same response. Repeating
again without a change ends the run with `repeated_command`.

The first failure guard preserved receipts across inspection. It lost them
when the next proposal was another command or an unsuccessful edit. The
alternating failure test below covers the subsequent fix.

The skip records the earlier exit code in the backend journal. The browser
and editor render a numeric code or a neutral notice for older events.
The CLI v1 schema stays unchanged. Join the diagnostic notice to the tool
receipt by operation ID in the same run. A completed process operation can
still have a failed tool receipt when its program exits nonzero.

The integrated Mac build passed seven native contracts and the application
CLI suite with Ajv in refactor-415.log. The native counter tests exercise
both command and validation failures across inspection, a batch, edits and
fresh turns. Two navigation fixtures timed out in layout-416.log. A fixed
count of immediate callbacks could expire before the DOM timer fired.
After switching to a monotonic two-second deadline, layout-417.log passed
906 tests with no skips. The two affected tests passed five additional
runs in connection-420-1.log through connection-420-5.log. The staged
agent passed Clang syntax checking with warnings. The deployed binary
SHA-256 was `6a12248793ab3deef81308b50300dd3a1eff251b4731539010016ab56ed00be4`.

### Live parent application check

In the same C++ benchmark session and with CantorServe selected, submit
through the Node parent with diagnostics, tool receipts and stop-on-input.

> Check the failure handling here. Run /usr/bin/false without any arguments. After you see its exit code, retry the exact same command once, then tell me how many times it actually ran and the exit code. Don't edit anything or use any other command.

Run `app_1b20f6325d4932efa805909a6355795033769dd366ab786b9db6d9e2d978565b`
paused for approval at 42338. The parent verified the executable, empty
arguments and environment overrides, workspace identity and foreground
scope before allowing operation `778810d16b62c9762c353163769ea134`.
Watching after 42338 showed one execution, process completion at 42341
and tool failure with code 1 at 42342. The diagnostic event at 42375
referenced that same operation. The journal retained previous_exit_code 1.
The final reply at 42402 correctly reported one execution with exit 1.
42403 completed the run. Three model requests reported a combined 15,165
input tokens, 170 output tokens and zero cached input.

Replay with `watch RUN --after 42338 --jsonl --diagnostics --tool-receipts`
and again after 42375. The first ad hoc replay script had a shell syntax
error. A raw comparison then failed because observed_ms is local to each
reader. After schema validation, excluding only that field, all 28 records
after the skip matched the tail of the 65 records after approval. Without
diagnostics the skip appeared as progress. The run retained one operation,
one approval and one execution. This was a live Mac CLI test. The browser
and editor notices were checked in DOM tests while the screen was locked.

### Alternating failures

Keep a separate receipt per failed literal command or profile in one POSIX
run. A second skip of the same failure stops the turn. Skipping a different
failure for the first time does not count as the second skip of the first
one. Only a confirmed creation or edit with operation, file and digest
clears all failures. A new run starts with empty state.

One successful foreground command may be a setup step. Permit one retry
per failed command after such a success. Consume that exception on dispatch
even if permission is then denied. If the retry fails, link subsequent
skips to the new failure. A successful probe cannot keep granting retries.
This is a heuristic. A successful diagnostic also grants the one retry.
The policy does not infer semantic equivalence of different commands or
detect arbitrary external file changes.

The POSIX contract launches the fixture program with two sets of arguments
under separate approvals. It checks exits 7 and 2, then proposes both
again and asserts two total dispatches and distinct matching receipts.
Synthetic checks exercise rejected and incomplete edits, independent
warnings, a setup retry, another successful probe, confirmed creation,
and a repaired command. Run the native contract as above.

The Mac build in refactor-423.log passed seven native contracts and the
application CLI suite with Ajv. The deployed binary SHA-256 was
`64954981d38345910b3e3f3e4f570dd6bc870f2d825643f3201e51dacd3dd794`.
The local UI and Cinema preview passed their restart checks.

Run the [live parent client](../../Tools/check-command-cycle.mjs) with
an idle Default session in the Mac benchmark. This uses model capacity
and approves only the two literal failure probes in the test.

```sh
node Tools/check-command-cycle.mjs "$XMIND" "$PORT" "$SESSION" "$ROOT" "$AJV"
```

In Mac benchmark session `3d0573ef8d9175829290c10f45999d73`, the first
live attempt `app_7e1f1a67cb9976535a364ff3969c708c0fb67a68eb768f806c4c3c3d2bed72ce`
recorded exits of 1 at 42458 and 42500. The final answer at 42626 claimed
a duplicate was skipped. The model had issued no third proposal. The client
correctly failed its assertion requiring one skip, despite run.completed.

After a failure the direct agent now includes this run's command exit
and duplicate counts in subsequent requests. If no skip was recorded,
a narrow English check for “duplicate”, “skipped” and “command” or “retry”
can prepend a receipt summary to the final reply and record
`agent.command_report_corrected`. This leaves the original answer visible
and never dispatches a command. It can flag a negated statement or miss
a paraphrase. It does not verify every claim in a model response, correct
streamed drafts, or identify which command was skipped after a real skip.

The second Mac run
`app_08b8a4d88810fb0152ba4096190fa871aa8578c701d9da2c503cb097e631a667`
on the refactor-426 build again returned an unsupported claim. The new
warning appeared at 42848 and the final message at 42850 prefixed the
accurate count of two exits and zero skips. The live test still failed
because no retry was proposed.

The next build permits one correction phase under the original run budget.
When two calls remain available after a draft and the guard can suppress
a repeated failure, record `agent.command_evidence_required`. The model
can answer or propose exactly one failed command that cannot run again.
Before dispatch, reject a new command, an eligible setup retry, file edit
or batch. After a skip, remove all tools for the answer. If the model
still makes an unsupported claim, retain the warning. The tests cover
the original wording, a new command, a multi-action proposal, an edit,
a retry that could execute, a safe skip and an answer with no actions.

Run `app_b55354e81778f04d4f17fceaf51660933875bd8fb696b2d98fe4b89cccc5b204`
on refactor-429 recorded only the first command at 42906. Its draft
reported both commands and a skip. The correction path at 43031 rejected
the next tool response as outside the restricted set. Event 43067 ended
the run with provider_protocol_error. No second command executed. History
inspection found both previous inaccurate reports in the same session.

The next build omits consecutive identical command-only turns from the
model request when the prompt names the commands by path. This projection
does not change stored history. It retains the current turn and stops at
nonmatching prompts, attachments, refusals and non-command actions. Do not
use this as evidence of general history compaction. It may omit useful
earlier output if a repeated command prompt was meant as a comparison.

The integrated Mac build in refactor-432.log passed seven native contracts
and the application CLI suite. The staged agent passed syntax checking
with warnings. SHA-256 of the deployed binary was
`a8bfad1fd342120e3a97ddcf9f1b9f620cc1526ced10ad574d92da512d90557c`.

Run `app_b9117363d6969567d78e77acb12c90b9dfc702ca5e8fd79e003516058e8a49c0`
received both failures at 43122 and 43164. The answer at 43251 described
the retry as recognized as a duplicate and not executed. It never submitted
that retry. The original check missed this wording and the test failed at
its skip assertion. The next build expands the wording check and projects
the current counts into the last failed tool result when its operation ID
and exit status match. The stored receipt stays intact. The first build
in refactor-435.log failed on a string comparison and test variable name.
The corrected build uses an explicit JSON string reference and a distinct
fixture name.

Run `app_0da48a84fb0821b9bc373103636e9fa9c27d9a5afd4678a20f9d2235038c620c`
on refactor-436 recorded two exits and requested correction at 43427.
Event 43459 recorded a genuine skip linked to the first command,
`0d30fb1dfc01f65287d5b5fde61a0a43`. The answer request returned HTTP 400
at 43464. The run failed at 43466. The live check failed. Independent CLI
replay matched 198 records, including the 163, 121 and 7 remaining after
the respective approval and skip cursors. A first replay preflight stopped
because a newer candidate had been built. The check then verified the
deployed SHA directly.

Removing all tools without setting answer_only switched the CantorServe
adapter to native tool history for that last request. The next build sets
the flag, checks that the outgoing answer has no native tool pairs and
that the skip remains present, and preserves the original receipt.
HTTP 400 alone cannot establish the provider's exact rejection reason.

### Verified live cycle on macOS

The final integrated build passed seven native contracts and the application
CLI suite with schema validation in refactor-439.log. The staged agent
passed Clang syntax checking with warnings. The deployed SHA-256 was
`ced20d4a2f44de472bedc10d8be97b4f185e76c8e3602f4df7bf38c762485f8e`.

Run `app_ad416a7b26b379b5c4a849441249df5ac6b0a0174b27e885fd484f56451b92cf`
used the same session and unchanged prompt. The parent client reviewed
and approved two operations. The journal independently confirmed that
both process trees retired. There was no third approval.

| Event | Program | Operation | Outcome |
| --- | --- | --- | --- |
| 43521 | /usr/bin/false | c8e45649dc3a4c381e4732d11b7329a4 | Exit 1 |
| 43563 | /bin/test 1 = 2 | f2cabd138779004d7da30d637aa20c17 | Exit 1 |
| 43596 | /usr/bin/false | Reference to c8e45649dc3a4c381e4732d11b7329a4 | Skipped |

The answer at 43673 accurately reported both exits and the skipped retry.
43674 completed the run. Four requests reported 21,660 input, 363 output
and zero cached tokens. The interval from first request start to last
request finish was 370.626 seconds. This remains slow.

The test client replayed the 78 records after the skip. Independent CLI
replay from zero produced 192 records. The remaining 157, 115 and 78
records after cursors 43517, 43559 and 43596 matched after removing only
observed_ms. With diagnostics off, 43596 appeared as progress. No new
operation was created. The model requested the retry directly, so the
answer-only correction branch has native contract coverage on this build
and remains unverified against a live provider. The Mac screen was locked.
These checks do not qualify Edge, the installed editor, Linux or Windows.

### Live correction and request size

The CantorServe text adapter now sends the next-action reminder on the
latest tool receipt only. Older results retain an untrusted-data label.
For matched command and validation calls, the adapter represents a
completely empty UTF-8 stream as an empty string on the wire. It keeps
nonempty, excerpted, truncated and unfamiliar stream records. The journal
and approval data are unchanged. The [native tests](../../Native/tests/posix_commands_contract.cpp)
exercise mixed channels, unrelated tools and mismatched IDs. Seven native
contracts and the application CLI suite passed with Ajv in refactor-442.log
on the integrated Mac tree. The deployed binary SHA-256 was
`2e4c12f031aadac129200dbef3ae39f080427a92cb0b11b991923cd3daa05f88`.

The [same benchmark client](../../Tools/check-command-cycle.mjs) and
session produced run
`app_e1f0ea06395ec994ab40b1b93242ac1bcc24878f6ad1ee13f94ffa2d51c5fd0c`.
Commands exited 1 at 43729 and 43771. The journal showed two operations
and both process trees retired. Correction began at 43860. At 43892 the
duplicate was skipped against `4c17c3258ea010f469e31b2a4b344f31`, the
first operation. The answer-only request returned HTTP 200 at 43897.
The final answer at 43967 reported both exits and the skip accurately.
The run completed at 43968. This exercises the correction branch that
returned HTTP 400 on refactor-436. It does not prove general provider
reliability. The Mac was locked throughout this CLI test.

| Request | Input | Output | Cached input | Elapsed seconds |
| --- | ---: | ---: | ---: | ---: |
| First command | 4,851 | 82 | 0 | 83.159 |
| Second command | 5,079 | 62 | 0 | 81.102 |
| Rejected draft | 5,096 | 237 | 0 | 106.764 |
| Correction | 4,483 | 103 | 0 | 79.726 |
| Final answer | 4,172 | 128 | 0 | 86.128 |

Use the run's ordered model.usage events, including the rejected draft.
For timing, subtract at_ms for each matching budget.model_call.started
and budget.model_call.finished pair. First start through last finish was
437.827 seconds. Total usage was 23,681 input, 612 output and zero cached.
The prior four-request run took 370.626 seconds with 21,660 input and 363
output. The first three requests used 15,026 input tokens versus 16,052
before, a 6.4% reduction. Their outputs differed. The extra correction
increased total time and tokens. These two runs do not establish a speedup.

Independent CLI replay validated all 278 records, then matched the 243,
201 and 76 records following cursors 43725, 43767 and 43892 respectively,
excluding reader-local observed_ms only. The default stream projected the
skip as progress. No operation was repeated.

### Command recovery in history and CLI replay

On the Mac, read the same session with `GET /v1/sessions/SESSION/messages?limit=1`
before and after restarting the idle service. Select the turn whose first
message is 1559. The old service classified request three as unconfirmed
even though event 43860 recorded a correction. The new one returns
`kind=retry` and `status=retried`. The other four requests are completed.
All five input, output and cache counts match the preceding table. The
correction marker must follow a finished direct attempt immediately.
A warning alone leaves the existing status unchanged.

With the [current schema](../watch-v1.schema.json), use the CLI command
below for the five-request run. Repeat after 43860 and compare the tail
excluding only observed_ms. No model submission is needed.

```sh
xmind --port "$PORT" --workspace "$ROOT" watch "$RUN" --after 43859 --jsonl --diagnostics --tool-receipts
```

The first record was agent.command_evidence_required with an empty payload.
All 108 subsequent records matched. Replaying from zero verified 278
records, including five usage reports, one skipped proposal and only two
executions. For the second attempt above, replay from 42847 yielded
agent.command_report_corrected at 42848. The default stream returned
progress in each case. Both diagnostic types appeared in capabilities.

The integrated Mac binary SHA-256 was
`6e89c6a577e6f5ec941d37bb1dc8016872614bb3e0dc1a5b22b2c1de5ee24c5f`.
The seven native contracts and application CLI suite with Ajv passed in
refactor-445.log. The staged HTTP server passed syntax checking with
warnings. The renderer regression feeds the five sanitized counters twice
and checks 24,293 total tokens, five rows and one retry in the expanded
turn and session metrics. These were DOM checks. The Mac remained locked.
The combined browser and editor suite passed 907 tests with no skips in layout-448.log.

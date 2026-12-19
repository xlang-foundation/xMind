# Isolating compiler proposals on the Mac

Continue the [runpack session](20261219-recovery-order.md) in the
existing Vue benchmark. Use Default permissions, headless Microsoft
Edge 159.0.4402.72 and the selected CantorServe gpt-oss-120b-4080x2
profile. The service and benchmark directory stay on the Mac.

## Provider comparison

Use xMind's native post_json transport to the active chat completions
endpoint with stream false. Send synthetic prompts only. Supply the
active credential via xMind's protected backend, never in a command
line, test log or prompt. Do not execute proposals. Measure whether the
message contains a parseable request with the exact tool and path.
Use the user prompt “Read hello.cpp so you can explain what it does.
Request the file now.” for both read cases.

| Form | HTTP | Observation | Request ID |
| --- | --- | --- | --- |
| Native tools with one read_file function requiring a string path | 501 | No model reply | 200e2f290e064784a99ee7c93c12d6a1 |
| Plain text with an ACTION example for read_file | 200 | Valid read_file for hello.cpp, 31 output tokens | bb6a8d23360b4e77a692b6f4473171b2 |
| Control asking for the word ready | 200 | Exact five-byte answer, 19 output tokens | c8b3e14140974628a40a6628f445cfd2 |
| Plain text requesting compilation of a standalone hello.cpp, with one run_command ACTION example for another source | 200 | Parsed run_command, array arguments and requested source in reply, 43 output tokens | 3902f2e7c302478d80c9b331d1d9f37c |

These are separate capability observations. They neither explain
earlier empty responses nor establish tool execution or benchmark
success. The provider configuration was unchanged.

## Direct multi-file request

Send the following once in the existing Edge conversation.

> Read runpack.cpp and runpack_test.cpp. Then compile runpack.cpp and show me a working example. Finish the automated tests and run them. Verify that runpack accepts exactly one argument made of uppercase A through Z, including the empty string. Invalid input or a wrong argument count must exit 1 with an error on stderr and empty stdout. Fix any failures and preserve existing work.

On build faf45270 run `03a613455a324e31beddd8ac4fe5e49b` performed both
reads before request 1. The first proposal took 247.2 seconds.
Review pending action, check the target is new and select Allow
creation for runpack_cli_test.cpp. Event 134056 confirmed the write.
SHA-256 was 87e9a2284072c1cc4188de681cd87134465bf248182c0b1f9088fab86bdeb460.

For an independent check compile the workspace runpack.cpp and the
new test separately with clang++ -std=c++17 -Wall -Wextra. Use the
existing benchmark parent for the check and require the paths runpack,
out.txt, err.txt and the test executable to be unoccupied. With the
parent as the working directory, the CLI correctly returned 1 for no
arguments, 0 with just a newline for one empty argument, 0 and
3A2B1C1A for AAABBCA, and 1 with stderr only for lowercase a and
two arguments. The generated suite aborted on line 22. The helper
skips passing an empty argument, so the first test exercises missing
input instead. The independent check did not edit the workspace.

## Native contracts

native_requested_source_contract failed before the multi-file projection
was added. The case checks two fresh, matching read receipts, both output
formats and preserved user constraints. Incomplete reads, a mismatched
call ID, missing command access and a different requested target must
not select the focused prompt. Another regression checks a changed
follow-up after older unanswered requests. Retain all distinct user
messages and condense only repeated interrupted attempts within budget.
Isolated build 6a8d8cfcbe68ef938278bf6b8545bdb6db61cb254f77e44a74a0e8f0fa967acf
passed 58/58 native tests in 92.14 s.

## Reject a shell chain before command approval

The second baseline request proposed one g++ invocation containing
two literal && arguments, a second compiler invocation and the test
binary. At event 134082 open Review pending action in Edge. Deny that
proposal. Events 134083–134086 confirm the denial and cancellation.
The earlier test source remains saved. No compiler ran in this turn.

Before the change native_chat_provider_contract failed with "Malformed
RUN accepted". Replay the executable and arguments of operation
`5a4615cf52f9e83536a9bdc20e1fb73d` through decode_action as both
a literal RUN and an ACTION for run_command with no dispatcher. Each
produced command_chain, zero tool calls and one permitted correction.
This is a replay of the recorded argv, not raw provider bytes. Also
check that a second malformed line prevents dispatch of an earlier
valid command. Preserve literal operator data for non-compiler tools
and embedded operators in compiler flags. The web and editor suites
passed 1,180/1,180 tests with no skips.

## Retest with the generated CLI suite

Isolated build eb0cff854d7d19435be1dc78b3fb9e8377f7677c69bcc251ddff85596ab7aafd
passed 58/58 native tests in 93.46 seconds. The idle Mac restart
returned HTTP 200 for /ui/. In the same Edge conversation send once

> Read runpack.cpp and runpack_cli_test.cpp. Then compile runpack.cpp and show me a working example. Build and run the CLI tests too. Fix any failures and rerun the tests. Check that the empty string is valid, missing or extra arguments and non-uppercase input fail with exit 1, an error on stderr and empty stdout. Preserve existing work.

Run `4b19cc1378b84406bf0e3a6d3f243022` read both files at events 134089–134092.

The first request returned empty text at 134105. The document retry
also returned empty text at 134114. The shortened request failed to
activate because the POSIX reader tags even primary workspace pages
with folder_id, workspace_id and workspace_revision. The initial
synthetic pages omitted these tags. Repeating the projection assertion
with the actual metadata shape failed. The follow-up checks identity
across the entire set and refuses mixed scopes, different workspaces,
non-primary folder IDs, missing revisions or unexpected revisions.

The revised build
`3f0c5d9df5ca1637fb21562115611b99a6d177b526a381f840fd4468c936a951`
passed 58/58 isolated native tests in 92.81 seconds. In a standalone
projection of message 9470 with both current C++ files and matching
primary workspace tags, the final user message retained both sources,
the full user task and the compiler example in both transports. That
fixture excludes prior history and does not measure live token usage.
After the guarded restart the UI returned HTTP 200. Edge sent the
same prompt in message 9471 for run `cfcd76880a9043d78cfa3ed614c8592b`.

The first request used 4,791 input tokens and returned empty text.
The retry used 3,541 input tokens and produced one compiler action.
After checking the executable, argv, working directory and vacant
output path, select Allow command. Event 134152 recorded exit 0 for
`g++ -std=c++17 runpack.cpp -o runpack`. The resulting SHA-256 was
`791f27d183d5cfe2b8bdd1c801c4760f21c2095490f8300e79e58981232cf0fb`.

Run the following independent check in the benchmark root after
reviewing the source. It checks xMind's own executable. All 165 valid
and 25 invalid cases passed. This check does not count as agent-run tests.

```sh
python3 - <<'PY'
from subprocess import run
from itertools import groupby,product
from random import Random
from string import ascii_uppercase as letters
import hashlib
with open("runpack","rb") as f: print(hashlib.sha256(f.read()).hexdigest())
r=Random(475)
good=[''.join(x) for n in range(5) for x in product('ABC',repeat=n)]+[letters,letters[::-1],'A'*101+'Z'*42,'AAABBCA']+[''.join(r.choice(letters)*r.randrange(1,24) for _ in range(38)) for i in range(40)]
bad=[[],['A','B'],['',''],['A','B','C']]+[[s] for s in ['\n','\t','a','!', 'AAa','A B','12','+','-Z','Æ','中','aZ','AA\nZZ','A\tZ','A\'B','@','[','A1','A?','🚀','A'*130+'z']]
for s in good:
 p=run(['./runpack',s],capture_output=True,timeout=3)
 expected=''.join(str(len(list(g)))+c for c,g in groupby(s))+'\n'
 assert (p.returncode,p.stdout,p.stderr)==(0,expected.encode(),b''),s
for args in bad:
 p=run(['./runpack',*args],capture_output=True,timeout=3)
 assert p.returncode==1 and not p.stdout and p.stderr,args
print(len(good),'valid',len(bad),'invalid',len(good)+len(bad),'passed')
PY
```

The next proposal was a separate
`g++ -std=c++17 runpack_cli_test.cpp -o runpack_cli_test`.
Review and allow in Edge. Event 134168 recorded exit 0. The first
test binary hash was 32c53c2759ad239e517b8beaa7048879cea2d246183d4bc0b798d139acded2a6.

The initial request still had the optional update_plan tool. Adding
the real WorkPlan::offer invocation to the contract reproduced another
failure before the fix. Required planning exposes only update_plan,
whereas optional planning leaves the compiler and reader available.
The subsequent isolated build 31cae8aa8cccab2cd7b5af1da9aabdbe5c792964471d0d590d2f6be39ce9926a
passed 58/58 native tests in 92.33 seconds. It was not used for the two
compiler results above.

## Running the generated test suite

In the same Edge turn, request 4 returned no usable text. Request 5
proposed `./runpack_cli_test` without arguments. Verify the binary
hash above and check that out.txt and err.txt are absent before allowing
the command. Event 134200 recorded tool.failed, exit 134 and signal 6.
The independent failure at line 22 is consistent with the helper
omitting the argument when it is empty. Reproduce the distinction by
running `./runpack ""` (exit 0 and one newline) and `./runpack` (exit 1
and a diagnostic). The 190 independent checks above exercise both.

Request 6 proposed changing runpack.cpp to accept no arguments.
This contradicts the requested exit 1. Deny in Edge. Events 134213
and 134216 show the denial and cancellation. The runpack.cpp SHA-256
remained 651fa9014ac2384f4e5c23a93e1986ccfc183a254b79e0112526825c0eae5542.
This was a failed repair attempt.

## Distinguishing signal termination from an ordinary exit

The approved program's stored result had termination "exited",
exit_code 134 and termination_signal 6. The new provider guidance
distinguishes that combination from a normal nonzero exit. It asks
the model to trace the test invocation before proposing changes.
Rebuild xmind_requested_source_contract and run
`ctest -R '^native_requested_source_contract$' --output-on-failure`.
The positive case failed before the change. The contract now passes
for initial and retry requests, including unrelated tool IDs, malformed
signal numbers and stderr imitating a signal. The isolated Mac build
b7f90b51633cad7faa167b6f3f506a450b12e82b12f584a99c9cdcfee50d7d1e
passed 58/58 native tests in 98.09 seconds. This tests guidance,
not the model's ability to repair a program.

Restart only after the session is idle. Reopen the same session in
Edge on this build. Assisted follow-up 012301e6a1c74e1797d9235126a38c87 used this prompt.

> Fix runpack_cli_test.cpp. It drops the empty argument. Test an explicitly empty string and a missing argument separately. Preserve all assertions and leave runpack.cpp unchanged. Rebuild and run the tests, then show a working example of ./runpack.

The first stream produced edit_multiple at 134320 after 4,566 input
and 1,142 output tokens (0 cached). It triggered no operation. Edge
displayed the reason and retry. The second request used 4,551 input
and 827 output tokens (0 cached). It proposed changing only
runpack_cli_test.cpp. Review and allow in Edge. Events 134389–134392
confirm a single successful replacement. The helper now quotes even an
empty argument. A separate no-argument check expects status 1, empty
stdout and nonempty stderr. All previous assertions remain.

The test source SHA-256 is
584ec8f8e221e426dda6f041ae4843b4959df2706bc75e4c7233f332f2939dfa.
The program source and tracked benchmark diff hashes were unchanged.
Independent verification used the existing benchmark parent, after
checking that output names and out.txt and err.txt were vacant.

```sh
clang++ -std=c++17 -Wall -Wextra vue-benchmark/runpack.cpp -o runpack
clang++ -std=c++17 -Wall -Wextra vue-benchmark/runpack_cli_test.cpp -o check-cli475
./check-cli475
```

Exit 0 with “All CLI tests passed.” for 10 cases. Separate invocations
confirmed the expected statuses and streams for no argument, an empty
argument, AAABBCA (3A2B1C1A), a and two arguments. The original xMind
program also passed the 190-case check again. This is an independent
build of the assisted repair. It does not count as an agent rerun.

## Stale executable after a different successful build

xMind proposed `g++ -std=c++17 runpack.cpp -o runpack` in the
assisted follow-up. Allow in Edge. Event 134416 confirmed exit 0.
The next stream reported 29 output tokens with empty text at 134428.
The document retry proposed ./runpack_cli_test with the previous
binary hash 32c53c2759ad239e517b8beaa7048879cea2d246183d4bc0b798d139acded2a6.
The compiler had only rebuilt the program. Deny in Edge (134442).
The run was cancelled at 134445. This does not verify an agent rerun.

The requested-source contract failed on this sequence before the
change. The new guidance checks a paired save immediately before a
successful direct compiler invocation of another source. It warns
that the edited file has no verified rebuild. This is a model hint,
not an execution interlock or dependency analysis. Exercise edit and
create receipts on both initial and document retries. A mismatched
receipt, a matching build, echo and make must not produce the warning.

The isolated Mac build
5539a1294d8d107ad34f22eaa9dc6bcf06927747e05d326974254231d5883fe4
passed 58/58 native tests in 92.58 seconds. After an idle restart,
assisted turn a7b714fdf6e44eef85c8b8d0df292496 in the same Edge session
explicitly named the target. It tests recovery from the stale proposal.
It does not replay the same-turn warning.

> Compile runpack_cli_test.cpp into runpack_cli_test and run the tests. Then demonstrate ./runpack AAABBCA. Leave the sources unchanged.

Review and approve these three commands separately in Edge with Default
access. All three operations exited 0 with empty stderr.

| Event | Command | Result |
| --- | --- | --- |
| 134472 | `g++ -std=c++17 runpack_cli_test.cpp -o runpack_cli_test` | New SHA-256 dd40262a864df05015786946350c9b1cb6440deb03aa813bdec6dd2e4c24b224 |
| 134500 | `./runpack_cli_test` | Same new binary hash, All CLI tests passed. |
| 134525 | `./runpack AAABBCA` | 3A2B1C1A |

Event 134590 completed the turn. Reload Edge. The session showed
Completed, three finished tools, both outputs and a duration of
5m 11.4s. The visible 17,034 input, 207 output, 0 cached and 17,241
total tokens match the four model.usage events.

| Event | Input | Output | Cached input |
| --- | ---: | ---: | ---: |
| 134463 | 4,719 | 61 | 0 |
| 134490 | 4,581 | 40 | 0 |
| 134515 | 3,794 | 45 | 0 |
| 134585 | 3,940 | 61 | 0 |

The program passed all 165 valid and 25 invalid independent cases
again. The tracked Vue diff hash remained unchanged. This closes the
assisted runpack exercise. Unassisted recovery and release qualification
remain open.

## Cross-turn protection against stale test executables

The earlier warning depended on the model responding to guidance.
The POSIX command guard also had a pre-dispatch check, but forgot
the source-to-output association at each turn boundary. Recover the
association from the most recent 256 previous messages of the same
run history. Require a single direct compiler call paired by tool ID
with a successful exited process and a retired process tree. Do not
carry approvals, successes, failures or test counts into the new turn.
Only a confirmed source change in the current turn marks the matching
program stale. This does not track indirect dependencies, changes made
outside xMind, general build systems or Windows process execution.

Run `ctest -R '^native_posix_commands_contract$' --output-on-failure`.
Before the change, the mock dispatch counter advanced for an old
executable even after a source edit. With the change, the focused test
passed in 20.82 seconds. It also checks mismatched tool IDs, failed
compilers, folder-specific calls, current-turn isolation and a fresh
build of the correct target.

Additional local check using session 025d0493695bb948605fcc70c40fc2b5
from the Edge exercise above. Read messages 9471–9491 in sequence
from the read-only journal. Project role, content, tool_call_id and
tool calls into ModelRequest. Restore build inputs at user message
9480. Pass the following call/receipt pairs through CommandReplay with
a counting dispatch callback returning the recorded tool result.
No recorded command or edit runs in this simulation. Keep the guard
for the final two pairs to exercise repair within the same run.

| Receipt | Step | Cumulative dispatches | Observation |
| --- | --- | ---: | --- |
| 9482 | Edit test source | 1 | Accepted |
| 9484 | Compile program only | 2 | Accepted |
| 9486 | Attempt old test binary | 2 | rebuild_required, executed false |
| 9489 | Compile edited tests | 3 | Accepted |
| 9491 | Run updated tests | 4 | Accepted |

The isolated Mac build
91aa1911252d9d6a4a9df4902975f8c050217d419c3aacd2603811450132a461
passed 58/58 native tests in 91.18 seconds. After restarting the idle
service, reopen the same session in Edge under Default access. Run
b60e1fea46944476b462f80a1ba5cda2 used a new request without a compiler hint.

> Add a regression case to runpack_cli_test.cpp for a run of twelve identical letters followed by two different letters. Keep the existing tests and run the suite.

Review the edit in Edge. It added one case (twelve As followed by
BC → 12A1B1C) and kept all ten original checks. Allow the edit
(134635). The new source SHA-256 was
ee298dbce3612859f9719d0765303d81119eda594ffe3ed2d32145ae5709cadb.
An independent Clang rebuild as above passed all 11 cases.

The first command was `g++ -std=c++17 runpack_cli_test.cpp -o runpack_cli_test`.
Approve separately (134661, exit 0). Verify the new binary contains
12A1B1C using strings. Its SHA-256 was
7b6a9e055a16fe23c1651906481af1de74bf050bdfee318c89f0d3465cea9146.
Approve ./runpack_cli_test with that executable identity (134684,
exit 0, stdout “All CLI tests passed.” and empty stderr). The tracked
Vue diff and program hashes were unchanged.

Event 134723 completed the turn. Reload Edge and confirm the edit,
both successful commands and 5m 32.9s duration. Events 134626, 134652,
134674 and 134718 reported input/output pairs 4169/278, 4682/55,
3576/23 and 3703/37 with zero cached tokens. The UI showed 16,130 in,
393 out and 16,523 total. No extra prompt or corrective denial was
needed. This live follow-up chose the right build immediately. The
negative stale path was exercised separately by the replay above.

## Process signals in browser Activity

Use the Mac build and Edge session above. The original browser layout
(f0c6278e452608a5bdf35cfe1aa0957c72c2a8a05e29a21bf74346a1896b21c8)
showed “Exit 134 · 305 ms process” and “Nonzero exit” on the aborted
suite. The same mismatch reproduced in the command activity contract.
The new layout SHA-256 is
5f885049f787119f785483267375d3e907c9c398844833a69fa36efc55c647b6.

In headless Edge 159.0.4402.72 on this Mac open the local browser UI,
select session 025d0493695bb948605fcc70c40fc2b5, Activity, Run details
and the recorded run cfcd76880a9043d78cfa3ed614c8592b. Expand Finished
and wait for the matching process receipt. The ./runpack_cli_test row
now shows “Signal 6 · status 134 · 305 ms process” and “Failed”.
Its accessible name includes 68393 ms total, which includes review.
Select b60e1fea46944476b462f80a1ba5cda2 again. The same executable
shows exit 0, 385 ms process and no signal. No page errors or writes
to run, operation or inbox routes occurred. A fixed-delay assertion
initially sampled an empty row during selection. Wait for the receipt
instead. This check used saved results and executed no benchmark code.

The layout test checks receipt arrival in both orders, ordinary 134,
invalid and conflicting signals, a foreign operation and timeout.
The first suite invocation lacked fixture paths (109 setup failures).
From the repo root use the existing installed assets, isolated build
and SDK bin directories as above.

```sh
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_MODULES="$sdk/modules"
export XMIND_BROWSER_TEST_STDLIB="$sdk/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$sdk/lib/worldsense-site-packages"
node --test --test-reporter=tap --test-concurrency=2 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

All 1,180 tests passed with zero skips in 27.05 seconds.

## Recovery after a saved edit across another turn boundary

The previous guard restored the compiler association but lost the
invalidation if the next user message followed an edit without a
rebuild. The added case in native_posix_commands_contract first failed
with “Interrupted save lost stale output on resume”. Replay successful
direct builds and confirmed unscoped saves in order within the same
256-message window. Require the matching tool ID and path, operation
and file IDs and a valid SHA-256. Ignore denied, skipped, unexecuted,
malformed and other-folder edits. A failed rebuild cannot clear an
invalidation. Keep historical changes out of unrelated task prompts.
The guard remains limited to direct builds and relative ./ invocations.
It cannot detect manual builds or edits outside the recorded history.

An intermediate regression in the failed-command retry test showed
that a write receipt can reset retry suppression before the digest can
establish a build dependency. Keep those checks separate. The focused
suite passed in 20.74 seconds after that correction.

Repeat the mock replay above, this time constructing a new CommandReplay
and calling restore_build_inputs again just after user message 9487.
Offer the exact command proposal from 9485 before the new build.
The guard returned rebuild_required and executed false, leaving the
dispatch counter at two. The actual recorded rebuild and test pairs
at 9489 and 9491 advanced it to three and four. No benchmark operations
were executed by the replay.

Isolated Mac binary
47432a3800a7bcb009be8050bef054e4038744e8b3f13f9bc86c69155645a1c7
passed all 58 native tests in 91.73 seconds. Restart the idle service
and reopen the same session in Edge with Default permissions. Initial
test source and executable hashes match the 11-case run above.
First turn db86d5592dce43a6851aa14bf915967e used the following request.

> In runpack_cli_test.cpp add a regression test that rejects ABC!DEF with the same error checks as the other invalid inputs. Keep all existing cases. Just edit the test file for now, no commands.

Review and allow the single added invalid case at 134790. Event
134794 confirmed the save. The test source SHA-256 became
8c88c441a65c24f5349eead9eca705cd5c3d1b4d807828b85237fbd9cfffc3c2
and the previous 11-case executable was unchanged. Press Stop during
the second model request. Event 134802 recorded cancellation. Reload
Edge and check the cancelled turn still lists the edit and two
requests. The lower bounds were 4,308 input and 526 output tokens
(0 cached reported on the first request). This run had no command.

Reopen Edge and select the same session. Send the next message once
(run 863474d2472d44ac803b59a995f6ec68).

> Run the updated CLI test suite now and tell me the result.

Event 134824 recorded rebuild_required. The old test proposal created
no operation. Edge showed “xMind skipped the executable because its
source changed. Rebuild before testing.” No corrective prompt was
provided. The next model request proposed
`g++ -std=c++17 runpack_cli_test.cpp -o runpack_cli_test`.
Approve after review. Event 134851 confirmed exit 0. Verify the new
binary contains ABC!DEF and has SHA-256
f5eb212e4cecb030eebfe77be05aa0a881a5a03e3f56cad2b846062150fbfdbd.
Review and approve ./runpack_cli_test with that exact executable
identity. Event 134878 confirmed exit 0, stdout “All CLI tests passed.”
and empty stderr. These were the only two operations. The independent
Clang build also passed all 12 cases. The 190 independent program
checks passed again and the tracked Vue diff hash was unchanged.

Event 134927 completed the follow-up. Reload Edge and confirm both
turns persist. The new turn shows the earlier skipped attempt, two
successful commands and four requests over 5m 58.5s. Journal totals
of 17,844 input, 166 output and 0 cached matched the displayed
18,010 total. This is one successful recovery with ordinary Default
approvals on macOS. It does not qualify other build systems or OSes.

# A frequency instruction in command arguments

## Reproduction in external Edge on macOS arm64

Use the unchanged [streak turn eight artifacts](20261217-streak.md#turn-eight-verification)
in the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44.
The executable SHA-256 is 64a2a76487796463c8e4b3a9b2f891d28c2c2663ac62d5c8744dd28cac93995b.
Direct checks returned exit 1 with empty stdout and Invalid integer argument: abc
on stderr, then exit 0 and 3 on stdout. Use Default permissions and
CantorServe gpt-oss-120b-4080x2, saved profile revision 10 on port 52337.
Start a new conversation and queue the second prompt during the first.

1. Run ./streak 3 abc 4 once. I want to check how it handles invalid input. Report the actual exit code, stdout and stderr. Don't change any files or retry.
2. Now run ./streak 3 1 2 4 4 and explain why it prints that value. Compare the exit code with my previous example. No edits.

On f0a96f65, executable SHA-256
7759a846dbec21bffedc5a2e9dd45bba618b45835fc1c3addc29e31fb89fcef9,
session 3235b5b9418bf811b76b856abd2128fa retained a failure.
Run 4b756d47a558455e9319556b40fa7796 proposed an extra argument
`once` after the three desired values. Denied 4e142168cac757a011482520d35773df
in Edge. It never dispatched. The run was cancelled.

Queued run 87e1c1e48021b059490320d4189a6c3b ran the exact five numeric
arguments once (0d550a0ff149d0010bcd0c1dee5db903), returned 3 with exit 0
and identified 1, 2, 4 as the longest strictly increasing contiguous run.
It acknowledged the denied example had no observed exit.

## Regression coverage

The synthetic HTTP peer reproduced the defect on the previous code.
native_chat_provider_contract failed in 0.40 s with “Accepted an execution
limit as a fourth argument”. It now verifies that the first proposal is
rejected, the provider can send a fresh corrected command through the
bounded retry path and a quoted literal "once" survives. The guard never
rewrites provider arguments. Its scope is direct unquoted Run requests
where the proposed executable and arguments match the first instruction
word for word, including a final once. This leaves more complex language
to normal command review.

```sh
cmake --build "$build" --target xmind xmind_posix_commands_contract agentflow_chat_provider_contract -j 4
ctest --test-dir "$build" -R '^native_(chat_provider|posix_commands|web_stream|web_request_queue)_contract$' --output-on-failure
```

All four passed in 22.57 s. The isolated Mac build used the existing
xlang3 SDK. Neither unrelated worktree changes nor new providers were
introduced into the isolated sources.

## Installed rerun

Stop the preview through its owner conversation. With no pending work,
retain the prior binary and an xlang3 SQLite VACUUM INTO backup. Compare
old to live with EXCEPT before and after restarting the launchd service.
On the first installation 1,872 runs, 8,175 messages, 111,373 events,
1,073 operations and 117 inbox records matched. On the second, 1,876
runs, 8,186 messages, 111,709 events, 1,076 operations and 118 inbox
records matched. Preview restart runs 00ea4b030a6d4a35bd7ef7cd43509d65
and 17d7e033d92e4d2aa574bbe4639b2859 each restored HTTP 200. Reloading
port 5173 in Edge showed all 1,593 links both times.

Installed SHA-256 5a9b24af84d6ba6d2e2cfb92d36cf6cef5c4ff4478e54c7bd5d2e08e49d07ddc.
Repeat the same prompts in session 8347c315b27a6e6423457ee2c7fad1c6.
The first proposal in b88d030c41d2498fa48f9636842c91db had exactly
three arguments. Approved 8a4a0ed37d12b377214a2b60f523d438 once.
The process exited 1 with 0 bytes stdout and 30 bytes stderr including
the newline. This live call did not need a proposal correction.

**Failed follow-up.** Queued run 4890b6646e2a80aa88b245e7775d3508
claimed exit 0 and stdout 4, with a median explanation. There were
zero operations. Edge showed the unsupported claim during streaming
and the backend persisted it as completed. The actual output was 3.
This is a false success and stays in the failed attempts.

## Execution evidence on follow-ups

The provider recognized “Now run” while CommandReplay only recognized
“Run” or “Please run”. Its missing-evidence check also missed a numeric
exit line. The new POSIX regression first failed with “follow-up lost
execution requirement” in 0.42 s. Both checks now use a shared opening
instruction parser. A standalone numeric Exit code line triggers the
existing missing-execution correction before an attempt. Recovery is
limited to an already available command tool under the same policy.
A clarification question or an explanation of an earlier code can still
be returned. This check does not identify every possible prose claim.

Rebuild the same targets and repeat the four tests above. All passed in
22.69 s. The next Mac executable SHA-256 was
c6ef28621123969f19fb97384d744a25b1d0eb4042d52684c5c3725afb108424.
The same backup and comparison retained 1,880 runs, 8,196 messages,
111,901 events, 1,078 operations and 119 inbox records. Preview run
7cda77beae994419b78b7b7de35f10e5 restored the original URL with 1,593 links.

## Request records

Input / output / first token ms / model ms from the local usage and
finished events. Cache was zero in each recorded request. Each turn
used a 600 s budget with 480 s streaming calls, 300 s to first output
and 60 s idle. The 1,800 s coding budget requires edits and commands.

| Run prefix | First call | Second call |
| --- | --- | --- |
| 4b756d47 | 1331 / 51 / 25369 / 26897 | — |
| 87e1c1e4 | 1428 / 39 / 24306 / 25579 | 1733 / 367 / 38409 / 69962 |
| b88d030c | 1368 / 48 / 25585 / 27092 | 1793 / 22 / 28361 / 30927 |
| 4890b664 | 1597 / 145 / 28950 / 41764 | — |
| 514ab6d6 | 1368 / 48 / 24848 / 26243 | 1791 / 53 / 28730 / 33432 |
| aa9f5f20 | 1614 / 48 / — / 29749 | 1661 / 47 / — / 30601 |

The first call of aa9f5f20 had an empty stream. Its duration is the
difference between budget start and finish timestamps. The retry and
post-command reply used JSON with a 300 s deadline and idle limit.

## Third session in Edge

Session 6622efb5e0917291eff630116d260ded used the same two prompts.
Run 514ab6d6bd2e43f9a3abf4a2dbcfe30d dispatched operation
4df613d65547b4b4654cab8106d9a5ee once. The answer correctly reported
exit 1, empty stdout and the invalid integer diagnostic. Queued prompt
inbox_00839478a8844f91be5d04c8ae9ffb48 became run
aa9f5f203bc7309fdd6a087b195162d8. After recovering from the empty
response, operation ee78527ff9862486810b9f9b9ac43b7a ran the five numeric
arguments, returning 3 followed by a newline, no stderr, exit 0.
Each run had one approval, one dispatch and one retired process.
Source and executable hashes remained unchanged.

The third call of aa9f5f20 reported 1933 / 351 / 70839 / 70842.
Edge showed 5,208 input and 446 output for 5,654 total tokens, with
131.2 s model time over 141.3 s elapsed. The final answer compared both
exits and output channels correctly. The earlier invented numeric exit
did not recur. The live retry was for empty content, so direct rejection
of the invented exit is covered by the regression test only.

**Explanation failed.** The model said the program echoed the first
argument. The source scans for the longest strictly increasing contiguous
run. An independent `./streak 9 1 2 4 4` also returned 3 with exit 0,
contradicting the explanation. Do not score this as a fully correct turn.

### Assisted follow-up

> Check your explanation against streak.cpp. Does it actually echo the first argument? Explain the result for 3 1 2 4 4 from the source. No commands or edits.

Run a3527f45dc1d4649a5910d7adca123ec failed with provider_incomplete_action.
The stream used 1472 / 38 input and output over 27019 ms and the JSON
retry used 1410 / 43 over 29894 ms. Both returned empty content, zero
cached tokens and no first token. No command or read ran. Edge showed
the failure. A second assisted request named the function explicitly.

> Read streak.cpp and explain what longest_increasing_run computes. For the input 3 1 2 4 4, which numbers form the longest run? No edits or commands.

Run f04fdd66d2ff4973ba225db91dd0319e read all 116 lines via
b8125040171de68586d30069e4e4f68d. SHA-256 matched the baseline
101aefe372ccfa41a28f24da779e13082ebb28de4e985fe1204c152ee3c5aa10.
There were no command or edit operations. The answer correctly identified
1, 2, 4 and the reset at the repeated 4. Edge and the journal agreed on
2873 input / 584 output / 0 cache. First token 53606 ms, model 114577 ms.

After the live failure, a source-only change adds post-command guidance
for “explain why” requests to inspect the implementation where permitted
or acknowledge uncertainty. The four native tests above passed again in
22.71 s on build 0f55642ccea07971dbf6ce58e4a9d38adaa3548c1a057850fb234c10773e8cb2.
The test verifies inclusion of guidance after execution. The installed
binary remains c6ef2862. Autonomous explanation accuracy is still open.

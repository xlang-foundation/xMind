# Mixed Edge conversations across a Mac and Linux restart

External Microsoft Edge on macOS 26.7.3 arm64 drove the local service
and a diskless Linux 6.12.115-0-virt aarch64 guest. Both used Default
permissions, the xMind Vue Benchmark project on CantorServe and
gpt-oss-120b-4080x2 with streaming. First output, idle, call and run
limits were 300, 60, 480 and 600 seconds respectively. Vue revision
`50aaa3c75d4caed0a73b85e870ed907a76f9ec44` had existing local changes.
The guest reused the verified 707-file inventory with digest
`ebb611077e37ac74f7e54a8a1ae955dfc05075d422d9e928cf05c36ce3102809`.

## First attempt

[Before the fix](20261219-mixed-before.receipts) both journals showed 30
completed runs. Both failed the last assertion for current file evidence.
The answer was correct, but the requested check had zero new reads.
On Mac, the Edge selector timed out for turns 19 and 20. Each appeared
once on inspection and neither was resubmitted. The guest stopped with
a failing grade. The scanner did not recognize the single-file directive
or accept a root TypeScript manifest. The native test reproduced this
even with a conflicting answer in the conversation history.

## Reproduction

Use [the Linux Vue setup](20261219-linux-vue-live.md#reproduction)
with `--mixed` and a fresh session in each UI. Use a temporary guest key.
Follow the exact prompt array in [the grader](../../Tools/check-vue-mixed.mjs).
The two server cycles each include one reviewed loopback launch, eleven
status checks and a stop. Require one HTTP 200 link for every start and
status, and a process-ended message on stop. These are 26 local turns.
The other four ask for configuration values. The two recall turns forbid
tools. Compare the first and last file evidence with the actual SHA-256.

After turn 15 compare the Metrics panel with the journal. Wait for an
idle Mac service and back up the two workspace databases. Restart with
the same binary, workspace, assets and profiles. Send SIGUSR2 to the
guest relay. Both checks hash the ordered rows of sessions, runs,
operations, messages, events, session inbox and credentials across the
restart. Do not export the credentials. Reload both tabs, compare Metrics
and continue in the same session. At the end reload again, expand each
model turn, check tokens and timing, revoke the guest key and send TERM
to the relay. Require a successful guest grade and unchanged source.
Use the following on Mac only after checking the restart separately.

```sh
node Tools/check-vue-mixed.mjs "$db" "$session" "$workspace" --restart
```

## Revised implementation

A leading “check only”, “inspect only” or “verify only” directive with
read-only restrictions can now select a single validated source path,
optionally followed by “for” and one field name. The three additional
root manifest names are tsconfig.json, jsconfig.json and package.json.
The usual workspace tool performs the read and records its result.
Memory-only questions, vetoed reads, arbitrary JSON, traversal, ambiguous
lists and conditional clauses do not trigger this new shortcut.

[Rebuilt runtime, test and journal evidence](20261219-mixed-after.receipts)
includes the 60-test Mac suite and 11 Linux guest scenarios. The fixed
opening turn showed a read of lines 1–41 before the first model output
in both Edge sessions. Both returned es2016, then recalled esnext after
restart with no tools. The final question was identical to the failed
attempt. Both UIs showed the new file read before model output.

| Checkpoint in Edge | Turns | Requests | Failed | Input | Output | Cached input | Model time | Turn time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Linux before and after restart | 15 | 2 | 0 | 2,412 | 99 | 0 | 82.6s | 89.7s |
| Linux after reload | 30 | 4 | 0 | 6,792 | 199 | 0 | 165.7s | 192.6s |
| Mac before and after restart | 15 | 2 | 0 | 2,418 | 92 | 0 | 58.81s | 65.3s |
| Mac with manual retry | 31 | 5 | 2 | ≥3,596 | ≥134 | ≥0 | 297.1s | 310.4s |

The Linux session passed the independent grader. Each of the four
expanded requests matched its input, output, cache, first token and
duration in the journal. The source digest was unchanged. Both temporary
Linux keys displayed Revoked in the portal before guest shutdown.

Mac turn 30 read the correct file before model dispatch. The HTTP 200
stream returned an error after 163,536 ms. With no changes or command
to replay, Edit prompt copied the original request and the operator sent
it once as turn 31. It read the same file again, then received HTTP 503
after 30,130 ms. The expanded requests showed missing token counts and
first token times. No receipt was inferred for either. The first three
calls took 34,941, 23,870 and 44,664 ms with first tokens at 29,510,
23,064 and 43,655 ms. All five intervals total 297,141 ms. Two server
operations succeeded, with none left open. The Mac working diff and
status digests were unchanged. The dashboard separately reported a
broker failure, reference `9a60c8f9416346daacf1dd0a17dc6c5c`. There
was no change to quota or model configuration. This Mac attempt failed.

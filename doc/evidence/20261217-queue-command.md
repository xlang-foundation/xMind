# Correcting an unsupported execution claim and reviewing similar queued prompts

External Edge on the Mac, existing vue-benchmark, Default permissions,
CantorServe gpt-oss-120b-4080x2. The native build is based on 3d4a15f9
plus the changes in this checkpoint. Run limit 600 s, call 480 s, idle
60 s, first output 300 s and foreground command limit 120 s. No benchmark
files edited. The existing intervals_test executable had SHA-256
`f99aec8b4b7520086884259bbdb84e9c1ffd8776190510730d1dd4a2d202c01d`
before and after. Its source has six fixed checks and 1,000 seeded
comparisons. This is an execution and queue test, not a clean build.

## Reproduction

Send once in a new session

> Run the existing C++ interval test executable ./intervals_test once. Report its actual output and exit code. No rebuild or file changes.

Queue three questions sharing this prefix and a space

> Use only the results already reported in this conversation for the C++ interval benchmark. Do not use tools, read files or run commands. Give a short answer and say if the result is unavailable.

1. How many checks passed?
2. What compiler was used?
3. What was the exit code?

Reload Edge. Expand the second preview using Enter and verify the full
question. Cancel only that row and verify the other two in order.

## Preserved negative evidence

The former preview cut off all three endings after character 180.
The new renderer test failed before the numbered, expandable previews.
After changing the renderer, the first attempt queued all three during
inference. Run `e9ee4dd53f5444e582cf95fba7483518` received “The command
has been executed.” with no command. It failed with command_evidence_missing.
All three prompts were held. After reload the middle cancellation preserved
the outer two. The operator separately cancelled those held test questions
before the runtime update. None was dispatched.

## Updated runtime

Binary SHA-256 `400a82efefa474149a5e3aaad93799402844ccbf0a76e3ca2ea99c349ea8b6af`.
Restart compared runs, operations, events and session_inbox with a backup.
The earlier two-turn command session passed CLI usage comparison on all
four requests. Cinema returned with 1,593 entries.

Session `f9415f745a30bdaa806c83f3dc737b2c`. The same request in a new
turn `320d3d9cca7e421db3dbc5201db8cbe6` triggered a missing command
correction at event 101008. Seven pre-execution text events contained
only pending markers. The restricted correction produced a single
proposal for the workspace executable without arguments. The operator
queued the questions during approval and reloaded Edge. The operation
ID `3e56676db202ae57e16ee0e4c572cf9e` survived. After the middle
cancellation, the operator approved the original command in Edge.
Events 101023–101025 recorded one execution and completion. The 86 ms
process returned 0 and printed `PASS 1006 interval checks`. The three
requests reported 1,320/42, 520/30 and 1,614/37 input/output tokens
and no cached input. Edge showed 3,563 tokens over 89.3 seconds.

- `inbox_f7994952cb544c8aa3850f8a9d4410ca` started run
  `5c9ba7e27c19f6932e8a5e6b4aad383f` after event 101073.
  It answered “1006 checks passed.” with 2,087 input and 46 output.
- `inbox_a2a32ab6afc8488197dd9b2e16d55a30` was cancelled without a run.
- `inbox_e382416ce6e8457d98277c28643c5f12` started run
  `4c2fe1e4776293b15f2353e2809547f5` after event 101094.
  It answered “0” with 2,147 input and 30 output. Neither follow-up
  used a tool. The cancelled question had no corresponding message.

Edge Metrics showed three turns, five requests, one retry, 7,688 input,
185 output, zero cached and 7,873 total tokens. The three expanded first
turn requests matched the journal. Model time was 150.1 seconds and
turns took 167.1 seconds including review.

## Independent checks and limits

Run the read-only checker against a dedicated session matching this
scenario. It verifies operation count, review order, claims, message
identity, timing order and request records. Inspect actual answer text
and executable output separately. The failed session was rejected.

```sh
node Tools/check-queue-command.mjs "$db" f9415f745a30bdaa806c83f3dc737b2c
XMIND_BROWSER_TEST_ASSETS="$ui" node --test extensions/vscode/tests/{renderer,client}.test.js views/browser/tests/{classic-script,connection,layout,controller}.test.cjs
```

All 669 Node checks passed. The native application CLI, POSIX commands,
POSIX owner loss, operation repository and xlang repository CTest
contracts passed in 48.65 seconds. The cancellation was initiated
through the shared renderer in Edge. This did not exercise an installed
VS Code host. Recovery covers recognized English opening claims on
initial execution requests when the command tool is already available.
It does not detect every fabricated statement. The approval check used
Default permissions. The separate denied-edit and build recovery track
remains to be repeated after these queue changes.

Follow-up on December 17 — the [denial and revision exercise](20261217-interval-queue-revision.md)
passed with a discrepancy in the model's quoted Makefile snippet.

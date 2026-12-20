# Ordered program output and queued follow-up

This continues the [two-program trial](20261220-literal-commands.md)
in the existing Vue benchmark. The previous two-command success did
not cover a model stopping after one command. The test runner checked
the current command before dispatch but could accept a final answer
after one successful launch.

## Regression checks

* Scope2005 failed because the runner released execution claims after
  the first of two commands. Scope2006 then failed because an otherwise
  complete pair of stdout receipts could not produce a local report.
* Scope2007 and scope2008 passed on Mac and Linux ARM64. Scope2009 ran
  the two existing replay functions on both systems. Use the compiler
  and guest setup from the prior trial. The new cases live in
  Native/tests/requested_source_contract.cpp.
* For a clean prefix, hold streamed claims and request one correction
  per missing step while the command tool is still offered. The same
  approval and command checks apply. Refusals, failed launches and
  unverified exits do not trigger automatic execution.
* A direct output request can finish after the last recorded tool turn.
  Each command must have a distinct operation ID, exit 0, retired process
  tree, complete matching artifact, empty stderr and short nonempty
  UTF-8 stdout. Counts must match the captured data. Truncated, excerpted,
  control-bearing or fence-breaking output does not use this report.
  The report labels the output with the program and exit code.
  General coding and explanation requests keep normal model reporting.

## First Edge attempt

Mac gcd2010 and Linux gcd2011 passed the application CLI contract.
The Mac binary SHA-256 was
`8db0dd338b3a1bbb6fb22dff6b08a09164c6a63b95ce3f55dceb8734ff64799c`
and the Linux binary SHA-256 was
`3dcf7301a44bd86e2f1e51e7c25c0bfe53c554c28c8c78f460170ea49d65df68`.

In Mac Edge, reopen session 0759623d124a9a416cc230d057458ff7 with
CantorServe gpt-oss-120b-4080x2 and Default permissions. Send:

> Run ./gcd_test and ./gcd 48 18 now. Report the actual output of both programs. No compilation or edits.

During that turn, queue:

> Run ./gcd 100 25. Show the actual stdout and exit code.

Refresh Edge before the first approval. Confirm one queued prompt.
Run 3e51a1dcf1f245f7b982d87703dc0121 proposed ./gcd 48 18 first.
The runner rejected it with command_scope_mismatch before any process
or approval. An empty stream followed by an empty JSON response ended
the turn after 4m 2.3s. Three requests used 11,045 input and 367 output
tokens with zero reported cached. The held item
inbox_5204d22eff2b4be78137cf5f845e7c21 was cancelled after review.
It has no associated run. The literal2013 manifests matched before and
after, including the source files and executables. This trial failed.

## Corrected proposal guidance

Scope2014 reproduced the missing literal vector on the provider wire.
When an explicit step remains and run_command is already available,
xMind can now include the next literal argument list in the user message
sent to the model. This changes neither saved user text nor approval.
The hint stays out of system instructions and is withheld for ambiguous
word operands, a known stale build or an unverified prior launch.
Scope2015–2018 passed the focused source and replay checks on both
platforms, including the normal and retry projections.

Both incremental runtimes passed the application CLI contract and
input comparisons again. Linux 6.12.115-0-virt aarch64 validated
watch JSONL. The builds emitted compiler warnings and the Mac link
reported duplicate libraries.

| Target | Build | SHA-256 |
| --- | --- | --- |
| macOS arm64 | gcd2019 | 20fe2a5ca795915d6827448c630437605c3a205c1ab5548685174885ce2b8ea6 |
| Linux arm64 glibc 2.35 | gcd2020 | fe1f3875906a4e5c4a9d02b8853fb212c817566db46e5f59ba5296f874c65b6f |

The Mac server was idle for the update. SQLite backups passed quick
checks, row counts matched after restart, and the four served scripts
matched disk. Repeated both prompts and the reload in the same session.
Run 6f91ae58a1864849bda20b34b327a147 used two requests with 7,482 input,
90 output and 0 cached over 2m 36.5s. Edge and the saved answer showed
both exit codes and the two outputs. No summary request followed the
last command. Compare with the prior [three-request
turn](20261220-literal-commands.md). These are individual observations,
not a latency distribution.

The queued item inbox_ab25f52000fb49acabf9c6b7f9d1b3c6 survived reload
and was claimed as run 7460df2817a00b0d0fe3c70f8da5f976 immediately
after the first run completed. No manual resubmission was needed.

## Verified results

| Turn | Operation | Reviewed command | Exit | Stdout |
| --- | --- | --- | ---: | --- |
| First | d252170d3dd75de5de2b5e9dec1a45f0 | ./gcd_test | 0 | All tests passed. |
| First | daf2f162d77f927e158afad285d9576b | ./gcd 48 18 | 0 | 6 |
| Queued | 2df36f5b1b44db4047242c11b97b3ab7 | ./gcd 100 25 | 0 | 25 |

The queued turn used one request with 3,953 input, 44 output and
zero cached tokens over 1m 20.2s. The answers and request counts
were identical on reload. Send was available and the queue was empty.

To verify the saved records, compare the two run IDs above with
session_inbox.run_id and order events by seq. The first check tried
to read rowid from a JSON export whose field name was seq. Using
the explicit seq field gave ranges 141563–141617 and 141618–141645.
Each run had one queued, running, completed and assistant event.
Each operation had one tool start, one approval request and one tool
completion. The ordered argument arrays were [], ["48","18"] and
["100","25"]. All results matched their operation IDs, with retired
process trees, empty stderr and no truncation. No additional run
appeared in this session after the second refresh.

The literal2022 input manifests matched across the exercise. They
include the benchmark revision, tracked changes, all root files,
both executables, Mac runtime, Edge, UI, compiler, SDK and native
sources. This establishes a successful supervised Mac queue trial.
It does not establish a general success rate, automatic recovery
from every empty response, Linux desktop behavior or Windows parity.
The early-stop correction was tested by native fixtures. The
successful live model proposed both steps without needing it.

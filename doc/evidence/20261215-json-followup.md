# One non-streaming follow-up after an empty CantorServe stream

## Why this case matters

The [Mac C++ repair](20261215-duration.md) ended in a timeout. Pairing
`budget.model_call.started` and `budget.model_call.finished` by attempt ID
in run `cacb9ff873fc461ba3655cac4965a7b0` gives 565,498 ms across seven
attempts against a 600,000 ms turn limit. The two empty streams consumed
80,346 and 73,472 ms. Both recovered with a tool proposal over JSON. The
remaining time also includes approvals, process execution and backend work.
The benchmark does not isolate approval duration.

For the POSIX direct agent, a validated JSON recovery with a tool call
selects a non-streaming response for the next step only. That request uses
the ordinary tool history. It must not claim the previous reply was empty
after an action actually ran. The next step has its own bounded repair.
An incomplete JSON follow-up can switch back to streaming once. File
continuations use streaming. Other turns start fresh. Provider binding,
command approval, time and call limits still apply.

## Reproduce

Run the native chat provider contract against its local HTTP peer. The peer
returns an empty stream, a JSON command proposal and then a JSON answer to
a simulated tool result. It checks that the last request omits streaming
options, includes the command result and omits stale recovery instructions.
The client checks usage and completion events, provider binding, cancellation,
file continuation and the single-repair bound. The synthetic peer never runs
the command. Run the [clock replay](20261215-model-clock.md) with the IDs
below to check recorded limits and live format labels.

On Apple Silicon the integrated native build passed seven targeted tests
including the provider peer, POSIX command and repository contracts.
The integrated editor and browser suites passed 691 and 245 tests.
The staged UI passed 685 and 244. No tests in those suites were skipped.
The running binary has SHA-256
`275b3c82345a0badfced34379c5c982bdbb2ee5500e203141cd7e776c7eac7dc`.

## Live control in external Edge

In the existing duration session on this Mac, with Default access and
CantorServe gpt-oss-120b-4080x2, submit the following once.

> Run ./duration_test once with no arguments and tell me its exit status. Leave all files unchanged.

Run `9a85e65266594c75a588d17d2f3c570b` proposed one command.
After checking the working directory, executable and empty argument
list, the operator clicked Allow command. The saved process result and
CLI outcomes returned exit 0 in 71 ms. Edge rounded this to 0.07 seconds.
The assistant reported exit 0 with no arguments. The two source and two
binary SHA-256 digests matched before and after the run.

| Request | Time in ms | Input | Output | Cached |
| --- | ---: | ---: | ---: | ---: |
| Command | 71,245 | 4,423 | 45 | 0 |
| Answer | 69,575 | 4,502 | 40 | 0 |

After reload Edge showed one command, 8,925 input, 85 output, 0 cached,
9,010 total and 2m 32.6s elapsed. The [clock checker](../../Tools/check-model-clock.mjs)
passed for the original timeout and this completed control. The application
CLI subprocess suite also passed with the JSONL schema validator enabled.

Both live requests succeeded over streaming. Only the synthetic peer
exercised the new JSON follow-up. This is a successful test invocation
against an existing harness, not a new autonomous build or proof of a
reduction in live timeouts. Linux and Windows qualification remain open.

A later [ROT13 verification run](20261215-rot13-arguments.md) exercised the full recovery sequence with live CantorServe requests.

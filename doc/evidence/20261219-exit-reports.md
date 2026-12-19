# Reporting command exits from process records

The [baseline run](20261219-stale-executable.md#successful-compile-after-a-failed-turn)
took three CantorServe calls. The last call spent 72,716 ms restating
the two recorded exits. Edge showed 3m 12.9s for the entire turn.

## Procedure

Use the same Apple silicon Mac, external Microsoft Edge in headless mode,
Default permissions, existing Vue benchmark and CantorServe
`gpt-oss-120b-4080x2`. After verifying the backend is idle, restart
with xMind SHA-256
`1822abd4509b5140aef2ff0d46d78cc261b06f334008e29a8d508e1051d6a202`.
Reopen session `58a0bca4d1bd057cd83aaf8c64b52eea` and send the
baseline prompt again.

> Compile parity_check.cpp with g++ -std=c++17 -Wall -Wextra -o parity_check parity_check.cpp and run ./parity_check. Tell me both exit codes. Leave the source unchanged.

Allow each proposal individually after checking the workspace, source
hash, executable and full argument array. Compare the saved answer,
request counts and usage after reload to the operation and provider
records. Check the source and program hashes against the baseline.

The isolated Mac build passed all 58 tests in 95.93 s with
`ctest --test-dir "$build" --output-on-failure`. The POSIX command
contract checks nonzero exits, distinct operations, exact case and flags,
missing confirmation, denied or skipped actions, extra actions and
requests containing additional work.

## Results

Turn 11, run `42a25ad4dd364692a43b574b6fdddf02`, completed after
two approvals. The 30 minute run budget, 8 minute call deadline, 5 minute
first output deadline and 60 second idle deadline were unchanged.

| Operation | Command | Exit | Duration |
| --- | --- | ---: | ---: |
| `db9a0bde4802bf4e88f82ebb13a019b1` | `/usr/bin/g++ -std=c++17 -Wall -Wextra -o parity_check parity_check.cpp` | 0 | 98 ms |
| `671be85f3596805111b824dceb11aafd` | `./parity_check` with zero arguments | 0 | 315 ms |

Both process trees retired. Source and binary hashes matched the baseline.
A byte comparison to the saved binary and an independent run both exited 0.
After reload a fresh Edge process showed “Compiler exit code 0. Program
exit code 0.” Expanding the turn showed the following usage, matching
the two model.usage and budget.model_call.finished events.

| Request | Input | Output | Cached input | First token in Edge | Model time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Compiler | 4,306 | 49 | 0 | 65.4 s | 73,322 ms |
| Program | 2,908 | 25 | 0 | 48.14 s | 50,285 ms |
| Total | 7,214 | 74 | 0 | 113.6 s | 123,607 ms |

Edge displayed 7,288 tokens and 2m 5.3s elapsed. This turn used one
fewer call, 4,160 fewer tokens and 67.6 fewer seconds than the previous
turn. History and model latency varied. This single comparison establishes
that the final call was removed for this request. It does not establish
a typical speedup. Detailed tasks still need a model response.

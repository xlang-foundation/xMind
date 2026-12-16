# Invalid arguments and expected nonzero exits

Continue the [ROT13 conversation](20261215-rot13.md) in external Edge
using Default permissions and the same CantorServe model. The existing
CLI returned 1 with no stdout and a usage message on stderr for no
arguments, two arguments and an extra argument after --self-test.
Preserve its original source and binary before the next turn.

> Update rot13.cpp so missing or extra arguments print usage on stderr and exit 2, with nothing on stdout. Keep normal input and the existing self-tests working. Rebuild rot13, run the self-tests and verify both error cases.

Run `d552a1daecb048cd84f403a830611e24` used the prior native build
`838ac45c1125f3d9e6ff188c93b9fbfaee8149777bb2cfd96907f2e2acda0106`.
The operator reviewed and approved a single line at 48590. The only
source change was the usage branch returning 2 instead of 1. The
self-test failure code stayed 1. After rejecting an invalid block at
48636, xMind proposed a C++17 rebuild with -O2 -Wall -Wextra. It exited
0 after review. Both source and executable are still in the benchmark.

## Independent checks

Before the change the following checker failed on the first argument-count
case. After the change it passed on both xMind's build and a separate
Apple Clang build using -std=c++17 -Wall -Wextra -pedantic-errors -O2.

```sh
d=.agentflow/macos-web-capability
node Tools/check-rot13.mjs "$d/vue-benchmark/rot13" --check-arity
```

Each pass made 218 invocations, including 107 pairs of valid inputs,
the self-test and three invalid invocations. The latter require exit 2,
empty stdout and usage text on stderr. The existing empty argument is
still a valid input. The new source SHA-256 was
`33947e43decd3565df5488bd0b3ba9bc232e9deeaea24bc9ba2eeee7ee2ba0f8`.
The xMind executable for ROT13 had SHA-256
`5fefc94c5f3734b0895bf105ebba2454fec921381b98f8d8237897c3bbe11e34`.

## Model guidance and live continuation

The original turn stopped at 48701 with no usable answer from either
post-build request. Its history contains one successful edit and one
successful compile. No generated tests ran in that turn.

The model request and CantorServe projection tests reproduced guidance
which classified all nonzero exits as failed checks. The new guidance
asks the model to compare the expected status and both output channels.
It leaves observed status, approval decisions, batch stopping and duplicate
suppression unchanged. The model request test target now compiles the
context digest dependency needed to exercise this path. Eight native
contracts and the application CLI subprocess suite with schema validation
passed on the Mac. The tested native candidate has SHA-256
`ade97f0b78f0c9a738c50c3f1aaea9997b9c71c0cd93542dcd6ac49ead50124d`.

After restart the failure card showed one edit and one command exit 0.
The operator sent this follow-up in the same session.

> Run ./rot13 --self-test, ./rot13 with no arguments, and ./rot13 one two, then report each exit code, stdout and stderr. The last two should exit 2 and print usage only on stderr. Do not edit or rebuild.

Run `e03dd9ab33af4fc5998cdc7b681161ee` is a separate, assisted verification.

## Live JSON recovery and verified output

The first stream proposed the self-test. The second stream was empty
at 48766. The matching retry at 48768 requested JSON. It proposed the
missing-argument case, which was approved and exited 2. Request four
used JSON as a fresh follow-up without another retry event. It proposed
the extra-argument case with two distinct arguments. Request five
returned to streaming and delivered the final table at 49001. The run
completed at 49002.

| Arguments | Exit | Stdout | Stderr | Elapsed |
| --- | ---: | --- | --- | ---: |
| --self-test | 0 | empty | empty | 60 ms |
| none | 2 | empty | Usage line | 47 ms |
| one two | 2 | empty | Usage line | 53 ms |

Both usage lines contained the full path of the executable and a newline.
The process receipts recorded three completed operations. The two nonzero
commands retained their tool.failed events. xMind reported the correct
status and channels without trying to modify the code. Reloading Edge
preserved the report and all three action links. The CLI outcomes matched.
The source and binary hashes remained unchanged through verification.

Edge reported five requests in each turn. SQLite usage totals agreed
with the display after reload. The failed edit/build turn consumed
19,701 input and 401 output tokens in 342.3 seconds. The verification
turn consumed 18,764 input and 380 output tokens in 334.8 seconds.
Both had zero reported cached tokens. The clocks include approval time.

The [read-only audit](../../Tools/check-rot13-recovery.mjs) checks the
recorded formats, retry identity, three separate approvals, literal
argument lists, operation IDs, outputs and terminal state. It rejected
the still-running turn and passed after completion. Run from the checkout.

```sh
d=.agentflow/macos-web-capability
run=e03dd9ab33af4fc5998cdc7b681161ee
node Tools/check-rot13-recovery.mjs "$d/vue-benchmark.sqlite" "$d/vue-benchmark" "$run"
node Tools/check-model-clock.mjs "$d/vue-benchmark.sqlite" "$d/ui/index.html" \
  d552a1daecb048cd84f403a830611e24 "$run"
```

This verifies the live JSON follow-up on macOS in one assisted run.
It does not establish reliable autonomous completion or performance
on other platforms.

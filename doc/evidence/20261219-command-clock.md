# Command timing in a fresh Edge window

During [the xlang3 Release build](20261219-xlang3-optimized.md#compilation-deadline),
Edge approved CMake at 18:41:21 UTC. A second clean browser context
joined that same live run at 18:42:14. The turn clock showed 136 s.
The command row showed Observed 0s and Ninja output 1/33 even though
the command had been running for about 53 s. The tab's observed clock
survived reload but counted only from 18:42:14. The code could not
reconstruct the omitted time from events already on disk.

## Change and checks

The repository timestamps a process operation when it enters executing.
This is time in the execution phase, including dispatch. It excludes
proposal and approval time. POSIX output and byte-count events also
record their publication times. The browser uses the corresponding
operation and run only. Historical commands without a start timestamp
retain their Observed label. A malformed, future or older output
timestamp cannot reset the silence indicator. A long silence alone
does not establish whether a compiler is consuming CPU.

The new renderer test first reproduced Observed 0s instead of Executing
60s. Both event orders now pass. The configured UI tests passed
672/672 with no skips in 20.19 s. The native POSIX command contract
passed in 32.18 s with the real CMake and Ninja options enabled. It
checks the execution timestamp against saved output and the timestamp
on bounded progress events.

## Edge replay

With XMIND_BROWSER_TEST_ASSETS pointing at the generated UI, run

```sh
node views/browser/tests/reconnect-edge.mjs --command-clock
```

Open the printed loopback URL in two independent Edge contexts. Open
Activity and reload each page. This fixture supplies a 140-second turn,
a command that entered executing 60 seconds ago and a Ninja line sent
45 seconds ago. It does not contact a model or execute CMake.

Edge 159.0.4402.72 headless, layout.js SHA-256
`7151d3bbd152a2729ff2b54afe0504e1e4ad89f7eecc9fbeba5b724d27818604`.

| Window | Turn elapsed | Command executing | Last update |
| --- | ---: | ---: | ---: |
| First | 141 s | 61 s | 46 s ago |
| First, reload | 143 s | 63 s | 48 s ago |
| Second | 144 s | 64 s | 49 s ago |
| Second, reload | 146 s | 66 s | 51 s ago |

Each view showed exactly one running command, Ninja output 1/33 and
matching quiet intervals in the header and row. The original build
was left running on the previous binary throughout these checks.

After the build completed, the full native suite passed 60/60 in
49.02 s. The idle restart installed xmind SHA-256
`c2eaa74ac5f5eeef67c40583efe195ff848c83e9e7a8bbbea18035a38f88c339`.
Verified the served layout against the file above.

The real CTest turn `12941f10817c4827a568298bf1c8fdfe` subsequently
recorded operation.executing at 1797706818291 ms (event 3358), after
approval. Its five process.output events 3359–3363 spanned 1797706818577
through 1797706820300. The process duration was 2,010 ms. These are
real timestamps. The cross-window check above used the fixture.

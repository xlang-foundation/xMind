# Silent local event streams on macOS arm64

The [native event handler](../../Native/src/http_server.cpp) writes a
keepalive after roughly one second of inactivity. It rotates the stream
after 25 seconds. The shared browser and editor client allows five seconds
for headers and for each pending read. Heartbeats count as traffic. Time
spent rendering or validating delivered events does not consume the next
read's window. The existing 35-second request limit remains in place.
The timeout retires only the observation request. Reconnection uses the
last accepted cursor. After three retries, the clients can recover through
[saved progress](20261215-stream-recovery.md). These limits apply to local
observation. They do not change provider or command budgets.

## Regression checks

Run the [macOS transport suite](20261215-mac-asgi-fixture.md) using the
existing embedded xlang3 fixture. The original client failed both silent
header and incomplete event tests. The first change passed the focused
checks but failed the full webpage disconnect scenario, with 892 passes and
one failure. The outer cancellation handler was removed too early. Keeping
it through body consumption restored immediate cancellation on disconnect.
A stalled HTTP 401 body retains its status. An unresponsive cleanup promise
cannot block reconnection. The revised suite passed 894 tests with zero
skips. Its source, dependency, fixture and runtime inventory matched before
and after at `3df0d36459da2ed4930912096ae2f17aba8ce7c0b2d4152429f60f9953fcf51f`.

Export extensions/vscode and views/browser from the staged tree
`08351016c7f986b24566e01f56c6e3cb43bb3188` and link the locked dependencies.
Run the following from that export.

```sh
node --test extensions/vscode/tests/{client,client-timer-binding,extension-host}.test.js views/browser/tests/{classic-script,controller}.test.cjs
```

All 398 tests passed. The source, dependency and Node inventory matched at
`2fcc240a9752af1a2c50263c3d03dc4d3d0beaf21050f5ac5187d61852a7b0c3`.
The integrated live build also includes pending renderer and browser work.

## Real Edge fault injection

1. Use an idle private snapshot of the existing Vue benchmark with no
   queued turns. Reuse its configured key file without printing credentials.
   Use a disposable UI bundle with the shared client under test. Insert
   [the fault script](../../Tools/browser-stream-stall.js) immediately
   before the CommonJS export inside the browser.js closure. Keep this
   script out of shipped assets.
2. Start a separate POSIX embedded server against the snapshot and the same
   workspace, using a fresh local token, separate loopback ports and the
   disposable bundle. Supply `--web-provider-base https://serve.cantorai.com/v1`
   with edits and commands disabled. The first launch omitted the provider
   flag and showed disabled Send. No turn was submitted on that launch.
3. In external Edge open the test view, select the existing intervals
   session, Default permissions and CantorServe Chat gpt-oss-120b-4080x2.
   Send once per trial. Reload the test view between trials to rearm it.
   The script withholds the bodies of four real, successful stream requests.
   The tab title records the run, opening offsets and cancellation count.
   Watch the same run via CLI JSONL. Compare the final saved rows, reads,
   usage and control state. Check that each trial added exactly one run.
4. Independently compile intervals_test.cpp with Clang 21, C++17,
   `-fsanitize=undefined -fno-sanitize-recover=all` and run it. It printed
   `PASS 1005 interval checks`. The benchmark files stayed unchanged.

The first trial asked for the seed, random cases and total checks in
intervals_test.cpp. The next asked which ranges contribute in the fixed
case containing {4,2} and {5,5}, with fresh reads of intervals_test.cpp
and intervals.hpp. Both asked for no edits or commands.

| Trial | First client | Revised client |
| --- | --- | --- |
| Run | `147c3bbc69dc4810aea6ef6dafb0652a` | `53a9fd2693b04d1a8da7332480426b00` |
| Stream opens in ms | 0, 5515, 11528, 18548 | 0, 5513, 11526, 18537 |
| CLI sequences | 37052–37094 | 37095–37155 |
| Fresh reads | 1 | 2 |
| Input / output / cached | 1678 / 216 / 0 | 2181 / 171 / 0 |
| Total tokens / Edge time | 1894 / 57.83 s | 2352 / 52.96 s |
| Verified result | seed 97, 1000 random, 1005 total | [-3,1) and [1,2) give 4 + 1 = 5 |

The revised client displayed the five-second recovery message. Both trials
restored Send and displayed matching answers and usage without a reload
during the turn. The snapshot grew from 481 to 482 to 483 runs. The revised
trial inventory matched at
`851394eb4426ceb57b2d4513f739856f4dd2d0584cdfd40a49304a1b1987efda`.
The isolated server was stopped after the turn settled.

## Deployed Mac service

After verifying the service was idle and the preview belonged to the
original session, retain the old script, install only client.js, restart
the service and restore the reviewed preview. The served client SHA-256
was `f088d6cdbd34fe62e1d5e0aed43360cd5783a78d5d5a6702d66f148919df2cf1`.
The served browser.js matched the ordinary working copy with no test
injection. The preview still matched cinema/index.html. The deployment
inventory was unchanged at
`1a37ad8bde532ff116446f080676d2d5a15656a6c217932f12ba8f122b572fbc`.

On the original service in Edge, ask why intervals_test.cpp has 40 slots
for 41 possible endpoint values and request both index bounds. Run
`9a44610978ea4ead82de67f3bf81a819` read the requested file, used one
CantorServe request and completed after 51.56 seconds in the UI. Edge and
CLI agreed on 1,669 input, 205 output, zero cached and 1,874 total tokens.
A separate Clang 21 probe replaying the seeded random sequence and tracking
the set of indices confirmed 0 through 39 inclusive, as reported. The
loop excludes its upper endpoint. Send was available again. This proves
completion over a long wait. It does not measure the number of underlying
stream rotations. The installed VS Code package was tested for
[disconnections](20261215-stream-recovery.md) before the new idle timer.
The silent-stream test in an installed editor remains open.

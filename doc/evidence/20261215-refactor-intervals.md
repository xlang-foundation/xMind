# Refactoring an existing C++ function in Edge

On December 15, 2026, Edge on macOS arm64 connected to the local xMind UI
on port 52337. The session used Default permissions and CantorServe
`gpt-oss-120b-4080x2`. The existing Vue benchmark at
`50aaa3c75d4caed0a73b85e870ed907a76f9ec44` already contained the generated
interval exercise. The Vue commit alone does not contain those local files.

## Send and queue

Session `1e2f123200e24560d26a0db70e805bf1` used the browser's HTTP
[Send path](../../views/browser/browser.js) and [session client](../../extensions/vscode/client.js).
The separate Node application CLI contract passed against the rebuilt binary.
See [application integration requirements](../coding-agent-product-readiness.md#cli-for-developers-and-embedding-applications--r2-r5-r7-r11).

> Refactor covered() in intervals.hpp so it sorts its by-value input in place without allocating a second vector. Make the code readable and preserve all behavior, including reversed and empty ranges and the full signed int span. Change only that header, then run make -f intervals.mk check.

- Run `febfa975c1a844dea34ebc3c8cee1f09` failed after an empty response and one retry. Events 38845–38854 recorded no tool execution. Both requests together used 2,836 input and 78 output tokens in 59.94 seconds.
- After rebuilding, resubmitting the same prompt produced run `d3b7ffde7da144ca9b03b65b7b1b79da`. The workspace read completed at event 38874 before the model started at 38876. This confirms source selection changed. The earlier empty reply remains unexplained.
- Reviewed and allowed the header replacement and the exact make command separately. Events 39362 and 39403 recorded success. The generated build passed 1,005 checks. Three requests used 7,467 input and 719 output tokens in 4m 13.6s. The new implementation filters and sorts the original vector in place. It repeated the introductory comment.

Queued during the build through Edge's Queue control:

> Edit intervals.hpp to remove the duplicated two-line comment above covered(). Keep one copy and leave all executable code unchanged. Verify the edit by reading the file back.

Inbox item `inbox_16dc8d4188834bafadbe64ac8c99ae8c` mapped to run
`64c533d1e5d1cba2411fa5b5589fc0d3`. The initial read completed at 39515.
The scoped change succeeded at 39627. The next request returned an empty
stream at 39635 and triggered one retry at 39637.

The retry failed at 39641 after 60,165 ms of silence. The turn failed after
4m 0.5s with three requests. Two reported usage (6,966 input and 171 output
combined). The third had no usage receipt. No edit was replayed.

> Read intervals.hpp and confirm how many copies of the introductory two-line comment remain and whether covered() uses a second vector. No edits or commands.

Read-only recovery `c56439163b68407087a9e65cdb485c8d` read the file at 39645
and completed at 39759 with one request (2,793 input, 130 output, 59.47s).
It confirmed the comment and in-place algorithm. Every reported cache count
was zero. Missing usage stayed unknown.

After restarting the service and reloading Edge, the failed run displayed
**Finished · 2 · 1 edit applied**. The prior build displayed **Exit 0 · 1175 ms process**
and its accessible name included **13578 ms total**. The latter includes
review and dispatch. The separate Cinema preview was restored and matched
its local index. The timeout itself remains a reliability issue.

## Independent checks

Run from xMind with the reviewed local benchmark files. Use a fresh executable name.

```sh
d="$PWD/.agentflow/macos-web-capability"
w="$d/vue-benchmark"
out=$(mktemp "$d/interval-check.XXXXXX")
clang++ -std=c++17 -O2 -Wall -Wextra -pedantic -fsanitize=undefined \
  -fno-sanitize-recover=all -I "$w" Tools/check-interval-storage.cpp -o "$out" && "$out"
```

The [checker](../../Tools/check-interval-storage.cpp) compares an independent endpoint sweep
against six fixed cases, 4,096 seeded examples and 100,000 disjoint ranges in reverse order.
It counts calls with ordinary C++ allocation during `covered(std::move(input))`.
Caller copies and other allocation mechanisms are outside this measurement.

| Header SHA-256 | Wrong answers | Calls allocating |
| --- | ---: | ---: |
| `b6f4c5c9a609d286ff618616e8c1ee94587e98e60e423cd7f2587ca3ff3ce4f6` | 0 | 4,037 |
| `c8fe1dd2ab853f86a4ba6cc56597cd32a9abb076ea1282e9821e68dbaaed9250` | 0 | 0 |
| `262cc1a11815c2bf9986c612abff61999cf7dcc5465ab2beed5cdac85f267974` | 0 | 0 |

Repeating lines 5 and 6 in memory reproduced the middle digest exactly.
The makefile, test source, demo source and existing Vue ref.ts change remained intact.
An independent rebuild passed 1,005 checks with UBSan. The [input checker](../../Tools/check-interval-input.mjs)
rejected the original executable digest on the separately named rebuild before running any tests.
With each executable's own SHA-256, both passed 10 valid and 18 invalid inputs.

Native requested-source and POSIX command contracts passed. The focused JavaScript
suite passed 684 tests with zero skips. This covers one Mac. Linux, Windows
and installed editor runs remain separate release checks.

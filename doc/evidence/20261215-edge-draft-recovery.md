# R2 · Stop, reload and continue a C++ review

On macOS arm64, use external Microsoft Edge at http://127.0.0.1:52337/ui/.
The Vue checkout at `50aaa3c75d4caed0a73b85e870ed907a76f9ec44` already
contained the local interval exercise. Session `3d0573ef8d9175829290c10f45999d73`
used Default permissions and CantorServe `gpt-oss-120b-4080x2`. The
integrated local build included existing worktree changes.
The final served chat.js digest was
`3bba60904c19b7f05b21c8d96c100e0db75286d3fd57078073d06e62b9fc67b7`.

## Interruption and recovery

> Read intervals_test.cpp and summarize the existing C++ test coverage. Suggest a missing edge case. No edits or commands.

While Edge showed Waiting for first token, type the following draft without
clicking Queue and press Stop.

> Read intervals_test.cpp and tell me whether it explicitly tests two disjoint intervals at opposite ends of the signed int range. No changes or commands.

Run `74d4b135f4cd4333a08211f5ca6b9679` showed Cancelling in 396 ms and
a cancelled run option within 626 ms, measured from before the click,
including computer-use round trips. This is one observation. Events
40119–40128 recorded one source read and one model request, followed by
cancellation. The draft still matched all 152 characters. Reloading Edge
restored the cancelled run and **lost the draft**.

An initial fix requiring a navigation signal passed a simulated test and
failed in real Edge. The updated renderer also handles pagehide without
a prior navigation signal and checks for reload on the receiving page.
See [the one-time handoff and limits](../browser-view.md#unsent-text-during-a-browser-reload).
I re-entered the lost draft for the retest. Reload restored it exactly.
After one click on Send, run `7bb6781d06604f22b23b0bcfc3691e69` read the
file and correctly identified the missing case. During inference, type
the following request and reload again without clicking Queue.

> Add one regression test to intervals_test.cpp for two disjoint unit intervals at opposite ends of the signed int range. Expect a combined length of 2. Change only that file and run make -f intervals.mk check.

All 208 characters survived the reload and completion of the previous turn.
I sent it once after that turn completed. No queued item was created.
Run `9833db2a17e74f94a7f9c6fe94ccb73c` read the test at 40224. Reloading
during approval kept operation `8f18529566881d9946b7f1a2442c40fd`
pending. I reviewed it again, approved once, and observed success at 40379.
The diff contained only a comment and the following assertion.

```cpp
check({{INT_MIN,INT_MIN+1},{INT_MAX-1,INT_MAX}},2);
```

Command operation `7234eec18ee22f09b14cf2b5389c180b` showed
`/usr/bin/make -f intervals.mk check` in the existing benchmark root.
I approved once. Events 40404–40408 recorded a single execution and
exit 0. Edge showed PASS 1006 interval checks. The process took 1,152 ms
and the enclosing tool took 13,475 ms. The session journal contained
exactly the three user messages above at 1378, 1383 and 1385.

## Independent grading

The original test source SHA-256 was
`402b15837ca2dbbae4ca8632a4bcf541c93d433ff43fcb5add372786f54bd281`.
The new source was
`ffe1195bb9d09a29f825e0b70776f5bb62deebf85d81b8c91c9db25bbfce6fd3`.
The header, makefile and demo source matched the saved originals byte for
byte. The prior Vue ref.ts edit retained its SHA-256. An independent
C++17 build with -Wall -Wextra -Werror -pedantic and UBSan passed 1,006
checks. The xMind-built binary passed again. The demo passed 10 valid
and 18 invalid cases from [the input checker](../../Tools/check-interval-input.mjs).

For a negative control, prepend the following wrapper to each test source
in the compiler's standard input. Compile with the benchmark include path
and UBSan. This leaves both the implementation and the test files untouched.

```cpp
#include <climits>
#define covered original_covered
#include "intervals.hpp"
#undef covered
long long covered(std::vector<std::pair<int,int>> ranges){
    std::sort(ranges.begin(),ranges.end());
    if(ranges.size()==2 && ranges.front()==std::make_pair(INT_MIN,INT_MIN+1) &&
        ranges.back()==std::make_pair(INT_MAX-1,INT_MAX))return 3;
    return original_covered(std::move(ranges));
}
```

The old suite passed all 1,005 checks against this deliberately wrong
result. The new suite exited 1 with `FAIL #6 expected 2 got 3`.

## Remaining failure and CLI replay

The model proposed the identical successful make command again at 40445.
I denied operation `2a15c5d028515326a2c32b728e4c9236`. The turn ended
**cancelled** at 40450. The successful command ran exactly once. This is
an assisted recovery with a passing build and an incomplete final response.

Using an authenticated CLI with `watch RUN --after 0 --jsonl --diagnostics`,
the three runs returned 10, 76 and 230 records respectively. Exits were
130, 0 and 130. All records passed the schema validator. Replaying from
each terminal cursor yielded zero records. Resuming the last turn from
40379 produced exactly the suffix after the edit. The third turn's
individual totals were 2,395, 2,438 and 2,894. Edge showed 7,238 input,
489 output and zero cached tokens. Cancellation of the first turn yielded
no reported usage.

## Regression checks

From xMind run the following in zsh with the matching browser assets.

```sh
XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui" node --test \
  extensions/vscode/tests/{workspace-backend,editor-selection,client,renderer,extension-host}.test.js \
  views/browser/tests/{layout,controller,classic-script,connection}.test.cjs
```

All 746 tests passed with no skips. A test initially attempted to submit
after pagehide disposed its controller. Separate fixtures fixed that test.
The staged renderer and connection test also passed 60 checks using
local dependencies. No Windows, Linux or installed editor result is inferred.

## Retaining Check run and Check queue across reload

With the updated renderer, repeat the suite above. All 751 tests passed
without skips in `.agentflow/macos-web-capability/layout-389.log`.
The connection fixture supplies a pending lookup ID and a matching draft
for each button. Reload consumes the entry, restores the button and displays
the warning. With the backend receipt missing, clicking Check returns to
that same lookup and produces zero POST requests. Page exit saves the
original ID with the prompt again. The test rejects ambiguous, expired,
invalid, unrelated and non-reload entries. It does not simulate a live
network interruption in Edge.

The updated integrated chat.js SHA-256 was
`234c2e5b3535f9212f85c9b81cd7c120abf0798b239672149df2d9a87bbc637c`.
After the local asset replacement, the first script fetch still returned
the old snapshot. Loading the UI root and fetching again matched the new
script. No runtime restart was needed.

In external Edge reload the C++ session above with an empty composer, then
enter the following two lines and reload again without sending.

```text
Review intervals_test.cpp
检查边界条件
```

The entire draft matched including the line break. Clear the test text.
The benchmark journal had 484 completed, 38 cancelled and 86 failed runs
both before and after. The existing Cinema preview still matched its file.

## Reload during admission

The original page exit handler skipped every pending submission. The client
had already stored an ID before dispatch but the composer lost the text
needed to look up that ID. The browser now passes the ID to the matching
composer ticket at dispatch. An unchanged text draft can then transfer
as a read-only check while the response is outstanding.

Repeat the nine-suite command above. The integrated macOS development
checkout passed 763 tests with no skips in layout-453.log. In the two
[connection tests](../../views/browser/tests/connection.test.cjs) named
`reload during`, hold the original POST open until page exit. Transfer
session storage to a fresh page that reports reload. For Queue, make
the conversation idle on the new page. Verify the matching check button,
click it and return HTTP 404 for the original ID. The text and check
button remain, with one total admission POST across both pages. Changing
the text while Send is pending suppresses the handoff.

The first script requests after updating disk still returned the previous
version. Requesting `/ui/` refreshed the server's asset snapshot. All
three served scripts then matched the tested files byte for byte. The
Cinema preview still matched its index. This verifies the development
deployment and DOM behavior. A real Edge reload during admission remains
open because the Mac was locked.

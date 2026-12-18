# C++ edit denial and revision in Edge

## Setup

xMind `46006553`, running executable SHA-256
`d94d914f5f701f62a9f37fb0971c761dd48fd16d4001b6209122a9c3bb979e07`.
External Edge on macOS 26.7.3 arm64, Apple clang 21.0.0, GNU Make 3.81.
Existing vue-benchmark at `50aaa3c75d4caed0a73b85e870ed907a76f9ec44`
with the untracked interval exercise. No new workspace. Baseline SHA-256

| File | Digest |
| --- | --- |
| intervals.mk | adf915b6767c4d72bbda225087bc4a047d92688481448660c618289e2f67fd48 |
| intervals.cpp | e6724b578a42a1a6776bb2e464db6befb5e99db3e27b91f994f42daa9ad68c00 |
| intervals.hpp | 262cc1a11815c2bf9986c612abff61999cf7dcc5465ab2beed5cdac85f267974 |
| intervals_test.cpp | ffe1195bb9d09a29f825e0b70776f5bb62deebf85d81b8c91c9db25bbfce6fd3 |

## Default permissions

Type `/new`, press Enter and click Create. Session
`53571cb5d4128b4db2d7c2fb849a1ea9` used CantorServe
`gpt-oss-120b-4080x2`. Streaming limits in seconds were 300 to first
output, 60 idle, 480 per model call and 1,800 per run.

> In intervals.mk add one regression test that checks intervals_demo rejects a mixed-sign endpoint like 1 +-2. Change only that makefile and leave the test run for later.

Run `6aa72dfd86c24e64b35079226e495eee` proposed two inserted lines at
line 25. Click Deny. Operation `22b9cf80085c83c89b72321a4a0cdd75`
was denied and the run cancelled. Comparing to the pre-submit copy
with diff exited 0. The makefile hash matched the baseline.

Click Draft revision. Keep the original prompt and the generated
denial reminder. Append this text to the review feedback and Send once.

> Replace the original scope with two checks in intervals.mk. Test both 1 +-2 and 1 -+2 separately and require exit code 2 for each. Run make -f intervals.mk check now and report the result.

Run `118d70877ea34862b7e9c043c704d291` read all 35 original lines
at event 124111. Its receipt matched the baseline digest.

## Recovery without further instructions

At 124139 the first edit failed with `too_few_matches`. Its old text
omitted the binary input case between a comment and the decimal case.
No approval appeared for that attempt. xMind reread all 35 lines at
124157. The file still matched the original. At 124183 the second
proposal requested approval. Allow only operation
`ba0371aedcb4b6994bc52012f66a9723` after checking the four added
lines. Activity retained the earlier failure and reported the save.

The only change from the captured makefile was a four-line insertion
ahead of the sanitizer build. The new SHA-256 was
`58504488e958092b9ae77c79c1e9e42d26af7bdb873f187a564a9269cb35431c`.
All three C++ source hashes remained identical. The dry run
`make -n -f intervals.mk check` expanded each exit test to a single
shell dollar sign. For each added recipe, pass a target named
`probe` with that recipe on stdin to `make -s -f - probe`, replacing
`./intervals_demo` with `(cat >/dev/null; exit N)`. Of N in 0, 1, 2,
3 and 127, only 2 passed for each recipe. All ten expectations held.

## Approval reload and independent execution

Edge showed operation `75a1c4cb79ffb0bb4ad0ae5e87cd7f02` for
`/usr/bin/make -f intervals.mk check` in the benchmark (workspace-command,
480 seconds, 32,768 bytes). Reloading restored the pending banner with
the review collapsed. Review approvals opened the same operation,
same arguments and same directory. A single Allow command produced
one executing event (124208), success (124217) and exit 0 (124218).
The 30,543 ms tool duration includes the approval wait. Tool message
8916 recorded `PASS 1006 interval checks`.

The following independent probes ran against the binaries xMind built,
without rebuilding. Each row supplies one input line to `./intervals_demo`.

| Input | Exit | stdout | stderr |
| --- | --- | --- | --- |
| `1 +-2` | 2 | empty | invalid input |
| `1 -+2` | 2 | empty | invalid input |
| `1 +2` | 0 | 1 | empty |
| `-2 +2` | 0 | 4 | empty |

`./intervals_test` exited 0 with `PASS 1006 interval checks` and empty
stderr. This count excludes the separate makefile checks. SHA-256 for
`intervals_demo` was 4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab
and for `intervals_test` was f99aec8b4b7520086884259bbdb84e9c1ffd8776190510730d1dd4a2d202c01d.

## Session audit

Edge reported both new cases and exit 0, consistent with the independent
results. Expand Turn 2 under Metrics. The table below records the Edge
values. Token counts matched CLI usage for each request.

| Turn | Request | Input | Output | Cache | Model seconds |
| --- | --- | ---: | ---: | ---: | ---: |
| 2 | 1 | 2,947 | 267 | 0 | 74.3 |
| 2 | 2 | 3,067 | 32 | 0 | 47.12 |
| 2 | 3 | 3,872 | 228 | 0 | 84.6 |
| 2 | 4 | 4,246 | 34 | 0 | 66.6 |
| 2 | 5 | 3,346 | 119 | 0 | 63.4 |

The cancelled first turn used 2,683 input and 239 output tokens with
zero cache. Turn 2 used 18,158 tokens and took 373.4 seconds. Across
both turns the CLI returned 20,161 input and 919 output tokens,
zero cached, 448,212 ms elapsed, 401,695 ms model time, 328,288 ms
to first tokens and 73,407 ms thereafter. The longest wait was 68,747 ms
on Turn 2 request 3. Edit conflict recovery used normal subsequent
model requests, with zero transport retries.

On a private snapshot of the session database, run the matching local
runtime and invoke `Tools/check-session-usage.mjs` with the executable,
port, workspace, session ID and `--outcomes`. Exit 0 verified two turns,
six request totals, all six dispatch limits, timing and three operations.
This checks a guided denial and revision on macOS. It is not an
unassisted qualification pass, a timeout replay or evidence for other OSes.

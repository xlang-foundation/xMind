# Deny, revise and test in Edge on Mac

This follows the [queue cancellation test](20261218-edge-queue-cancellation.md)
in Vue session 8c2f749b6fe87498b064f3c984cd2f83 with the same host, UI
and provider. Vue HEAD was 50aaa3c75d4caed0a73b85e870ed907a76f9ec44.
The existing intervals files are benchmark artifacts. Default permissions,
30 minute run budget, 480 s streaming call, 300 s to first output, 60 s
idle. This exercise uses a new failure case because the original interval
examples were already corrected. No new project directory was created.

1. In intervals.mk add a regression check that intervals_demo rejects the input 1 0o10 followed by a newline, expecting exit code 2. Add it immediately before the sanitizer build. Change only the makefile.
2. Please add that regression test in intervals.mk, but now check both exit code 2 and the exact diagnostic invalid input on stderr. Keep the other recipes unchanged. Then run make -f intervals.mk check once and report the result.
3. Edit intervals.mk only. Your grep proposal would accept extra text and overwrite a file named stderr. Instead insert one recipe before the sanitizer build for input 1 0o10 followed by newline. Use shell command substitution to capture stderr with 2>&1 >/dev/null, save the exit code immediately, require 2, and compare the entire captured string to invalid input using test. Escape shell dollars for make. No temporary files. Then run make -f intervals.mk check once.

## Decisions

Run e5015dec4a864226858972fd35952fb5 proposed the requested exit-only
check. Reload Edge while approval is pending. Open Review approvals and
deny 3392763cf9bf31d8aede97e2881a7807 to exercise refusal. The second run,
c8e72ba673ed4ea4b6dcee11e3bc9bb4, proposed redirecting to a fixed file
named stderr and checking with grep -q. The counterexample below exited
zero, accepting an incorrect diagnostic. Deny 756d64482d1d94b3ca8a2a19b089f75c.

```sh
printf 'invalid input EXTRA\n' | grep -q 'invalid input'
```

The native journal recorded two denied operations and two cancelled runs.
After each denial the six original SHA-256 values matched (sources,
header, makefile, test binary and demo binary). The original intervals.mk
digest was 58504488e958092b9ae77c79c1e9e42d26af7bdb873f187a564a9269cb35431c.

Run 9e13e97f56364d378e591209d96804f3 proposed a two-line insertion
(comment and one recipe) at the requested location. Before allowing the
edit, extract just the new recipe from the pending operation, verify the
diff, and feed it to /usr/bin/make -s -f - check under a check target.
Substitute a subshell for ./intervals_demo that prints each diagnostic
to stderr and exits with the chosen code. Only exit 2 with “invalid input”
passed. Exit 0 or 1 with that text failed. Exit 2 with empty text, “wrong”,
“invalid input EXTRA” or a second nonempty line also failed. As usual,
shell substitution strips trailing newlines. This recipe checks the
diagnostic text, while the independent binary test checks the newline.

Allow edit e5ad2971281542cfe3dfcf3c3af01471 only. Event 128241 succeeded
and intervals.mk matched the reviewed SHA-256
536dafe5b593a555ea9f45af6f65412a815ddbc308ef9d404b3f340aab1c0fc6.
Review 96b2ac782789e12d4918442888839d7e in Edge. It specified the Vue
benchmark root, /usr/bin/make with literal arguments -f intervals.mk check,
no environment overrides, foreground execution and 480 s timeout.
Allow command once. Event 128276 succeeded with exit 0 in 1,607 ms.
The remaining five hashes matched the originals after compilation.
The cancelled queue item remained cancelled with no associated run.

## Independent verification

From the xMind root use the reviewed binaries in the existing project.

```sh
"$w/intervals_test"
node Tools/check-interval-input.mjs "$w/intervals_demo" 4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab --radix-prefix
```

The test executable reported PASS 1006 interval checks. The independent
checker accepted 13 valid inputs and confirmed exit 2, empty stdout and
the expected diagnostic for 55 invalid inputs. The default and binary
prefix modes also passed. No extra make invocation was issued to xMind.

## Edge usage and journal

In the same session after completion, expand each chat turn, then open
Metrics. Compare against model.usage events for these three run IDs.
All five reported zero cached input. During the last call, missing
counts were marked unavailable and rolling totals were marked partial.

| Turn | Request | Input | Output | Total |
| --- | --- | ---: | ---: | ---: |
| 1 cancelled | 1 edit | 2526 | 359 | 2885 |
| 2 cancelled | 1 edit | 2665 | 365 | 3030 |
| 3 completed | 1 edit | 2635 | 349 | 2984 |
| 3 completed | 2 command | 3276 | 34 | 3310 |
| 3 completed | 3 reply | 2714 | 168 | 2882 |
| 3 subtotal | 3 requests | 8625 | 551 | 9176 |
| Session | 5 requests | 13816 | 1275 | 15091 |

The final turn took 6m 0.1s, including 5m 29.5s of model time.
The build succeeded, but two proposals were denied and explicit user
guidance was needed to get the final check. This is a recovery test.
It does not qualify as an unassisted release pass.

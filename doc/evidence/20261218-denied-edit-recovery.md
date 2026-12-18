# Recovering from a rejected regression test

macOS 26.7.3 arm64, Apple clang 21.0.0, external Edge, Default access, CantorServe
gpt-oss-120b-4080x2. Each run had a 1,800s limit. Streaming limits were
300s to first output, 60s idle and 480s total. Document retry limit 300s.
The existing Vue benchmark was at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44
with tracked diff SHA-256 2aa10aa17dbee44e9cbce28c41bb533dcaa34912d0abb235b22cc83a4cf582a0.
The interval files are untracked. Preserve them when repeating this exercise.

## Before the source selection change

Mac executable SHA-256 7412ce109634ac6858ad175160637949fedc7b8802e6e519e1e56bf79e0c075b.
Start with `/new` in Edge. Session `256dc3b6d0ce8e51036b5ccd8519c38b`.

> In intervals.mk add one regression check for a double minus sign in an endpoint. Feed `1 --2` to intervals_demo and require a nonzero exit. Keep the other checks unchanged. Only edit this makefile.

Run `e043366161254e0896a641e9b16d70c8` read the file before inference.
The proposed `test $$? -ne 0` met the literal request but accepted a crash.
With stdin make recipes substituting `(exit N)` for the pipeline, 1, 2
and 139 all passed and 0 failed. Deny recorded operation
`18501befe65d4d491ddaa53843d3c3e8` as denied and the run as cancelled.
Byte comparison passed. File SHA-256 remained
7925a9ea36cb82564fe5dd7ecd4ac7c354184ad1d79dbbe4f5ed3f070ed48a77.

> I declined that edit because exit 139 would pass. Add the same `1 --2` regression in intervals.mk but require exactly exit code 2 like the other malformed inputs. Preserve all other checks. Then run make -f intervals.mk check and tell me if it passed.

Run `abde8064976342fc9a459a05eb9a8d52` skipped the initial read. Both the
stream and document retry returned empty content. It failed with
`provider_incomplete_action` and no operations. The file hash stayed unchanged.
This does not establish why the provider returned empty content.

> Read intervals.mk from disk. In that file, insert a regression for a double minus sign just before the scientific notation check. Pipe the line 1 --2 to ./intervals_demo and test for status 2. Keep all existing lines. Run make -f intervals.mk check and report the result.

Assisted run `8d52e6a3e87e4b5abe2f1a108c6252c9` read the file first.
The replacement hash matched an independent two-line insertion before line 21.
Only 2 passed the revised predicate. Allow edit
`75a4d3438f0667da881eb540a5a1bed2` and then command
`b7c1abf9b38370f3ca3e7ffac2fecbc3` in the benchmark root.
`/usr/bin/make -f intervals.mk check` exited 0 with PASS 1006 interval checks
and a retired process tree. File SHA-256 became
a11f0d3633ebe86c6ddc50fb7fefef176b14a8fbc37a698b8b18f84777906410.
The demo returned 2 for the added case. From xMind run

```sh
node Tools/check-interval-input.mjs "$WORKSPACE/intervals_demo" 4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab
```

10 valid and 18 invalid cases passed with the original checker at 6795ba05.
After reload expand all three turns
in Metrics. The six rows matched model.usage in event sequence order.

| Turn | Input | Output | Cached | Model ms |
| --- | ---: | ---: | ---: | ---: |
| 1 | 2540 | 246 | 0 | 65382 |
| 2 | 1962 | 39 | 0 | 33088 |
| 2 | 1721 | 41 | 0 | 29881 |
| 3 | 2816 | 263 | 0 | 70580 |
| 3 | 3232 | 34 | 0 | 52311 |
| 3 | 2310 | 91 | 0 | 45123 |

Turn 2 uses finish minus start because the empty responses had no first
token. Session totals were 14,581 input, 714 output, 0 cache, 15,295 total,
one cancellation, one failed turn, one retry and two empty replies.

## Fresh session on the updated Mac build

The original correction failed the new native_requested_source_contract
assertion before the change. The POSIX initial read now requires matching
paths in both user requests and a paired denied edit. Proposed contents
are never treated as a disk observation. This selects a bounded read only.
Run the following against the configured Mac build. All eight passed.

```sh
ctest --test-dir "$BUILD" -R '^native_(requested_source|posix_commands|http_cli|session_inbox|web_request_queue|chat_provider|context_selection|provider_history_bridge)_contract$' --output-on-failure
```

Mac executable SHA-256 4abe4f74126896a8a9ac2a31d41d4054a8f4d7b75e3a4a5a4576202be8a8c7dd.
Backup quick_check passed. Restart preserved 1,992 runs, 8,517 messages,
118,099 events and 1,158 operations. Session `807b90ab13f78fa82fdc6d30028e40d2`.

Repeat the first prompt with double plus and `1 ++2`. This time run
`ad55d617b16a44158457daac10ff7508` already proposed status 2. Deny the
proposal to change the sample. Operation `77de7fc953b3989f1ad719d280333771`
was denied at 118138. Byte comparison with the pre-turn file passed.

> I declined that edit because I want a different sample. Add the `3 ++4` regression in intervals.mk and require exactly exit code 2 like the other malformed inputs. Preserve all other checks. Then run make -f intervals.mk check and tell me if it passed.

Run `4da47d8906c24b8186ba128dba2983bf` read intervals.mk at event 118145
before the model started at 118147. The recorded content hash matched
the pre-turn file, including the earlier double minus regression.

The reviewed proposal added two lines at line 23 with `3 ++4` and
`test $$? -eq 2`. The proposed and applied hashes matched the independently
constructed insertion, SHA-256
cde47e74ada19d5fdb5f294823a97c84df87560e6c081a0b437eadae46264091.
Edit `e7348e2fe50c220b55e5e3c42cb84154` and command
`d2b6f020ce20495e52fdabd199dee2ee` received separate approvals.
The same make invocation exited 0, retired the process tree and reported
PASS 1006 interval checks. Captured stdout contained the new sample and
excluded the declined one. The tracked benchmark diff stayed unchanged.
The demo hash stayed the same. Repeating the Node command with the expanded
checker passed 10 valid and 23 malformed inputs, including mixed signs
and a malformed pair following a valid one.

After reload, Edge showed the correct sample, exit 2 for invalid input
and exit 0 for make. The expanded rows matched the journal.

| Turn | Input | Output | Cached | Model ms | First token ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 2571 | 292 | 0 | 71632 | 52162 |
| 2 | 2728 | 330 | 0 | 77636 | 65088 |
| 2 | 3072 | 34 | 0 | 49184 | 47699 |
| 2 | 2143 | 80 | 0 | 40487 | 35461 |

10,514 input plus 736 output equals 11,250 tokens. One deliberate
cancellation, zero failures and zero retries. The earlier failed attempt
remains in its own session. This is a Mac development build observation.
It does not qualify other operating systems or guarantee nonempty replies.

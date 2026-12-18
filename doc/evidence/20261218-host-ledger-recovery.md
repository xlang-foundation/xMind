# Parent app usage reconciliation and expired approvals

Mac arm64, Node v26.12.0. This continues the
[Vue scope check](20261218-vue-alpha-consumer.md).

## Reconcile the snapshot before displaying it

The Node parent example trusted schema-valid sums and timings after checking
the session and row counts. Changing just the session failure count after
the CLI returned its result reproduced the bug. The application CLI contract
failed with “Missing expected rejection”. The client now checks each turn
and the whole session against the request rows, preserving missing values,
partial inputs and zero counts. It reconciles elapsed time using turn
durations. It checks the longest wait even when a request has no duration
and includes only matched timings in the split.

Run the native_application_cli_contract CTest with the CLI and editor
dependencies available. The test uses the real CLI with a fixture server.
Ten cases change a field without invalidating the schema. They cover
failures, retries, input, cache coverage, partial totals, model and elapsed
time, cache rate coverage, longest wait identity and generation time.
Each must reject the snapshot. The CLI contract passed after the fix.
A separate local subprocess replay returned 17 saved snapshots unchanged,
with 36 turn rows and 86 request rows across the files. These counts include
overlapping histories. The client cannot detect a backend that changes the
underlying rows and all corresponding totals consistently.

## Expiry and draft recovery

The shared renderer used to suggest granting access again on an expired
operation. The new failure notice tells the user to review previous actions
and request a fresh proposal. Expired operation rows distinguish an expiry
before execution from a command timeout or an uncertain outcome.

The new renderer test first failed against the old notice. It now checks
that Edit prompt restores only the user text, sends no message, exposes
no approval control for the expired operation and keeps proposed file
contents out of the failure summary. All 298 renderer tests passed.
The initial browser test invocation lacked the default asset directory.
Using the existing Mac asset path, all 90 browser tests passed.

```sh
node --test extensions/vscode/tests/renderer.test.js
XMIND_BROWSER_TEST_ASSETS="$ASSETS" node --test views/browser/tests/classic-script.test.cjs views/browser/tests/connection.test.cjs
```

The staged chat.js hash was c9a6e498154f29ace3509fc47fcfbadbd62c0772fc576bdc6ad5404585e5c758.
The running backend continued serving the previous script from memory.
These are renderer and browser fixture results. Live Edge verification of
the updated wording remains open.

## Live approval expiry and CLI recovery

The Mac remained locked. The original backend process continued running.
Run 430bee550c0d4593b3dc550765de7760 recorded operation.expired at 127949
for dac71ce8f1bdeae63f39b328ce04e8b7 and run.failed at 127950 with
permission_expired. No command or write occurred. The source and spec
retained both hashes from the scope check. The old comment remains.

On an isolated SQLite backup served by the installed Mac binary with a
temporary local token, readTurnOutcomes returned the same single expired
replace_file operation. readSessionUsage with limits, timing and diagnostics
matched the native JSON result. No follow-up was submitted. Reproduce with
the seven-turn snapshot, authenticated local backend and the command below.

```sh
node Tools/check-session-usage.mjs "$XMIND" "$PORT" "$VUE" 75d9b2fbd5899b16305877ca161100b1 --outcomes
```

All 17 requests had dispatch limits. Seven operations included two completed
test commands with 94 passes each. Five turns failed and four retries were
recorded. All requests reported usage, with 58,029 input, 3,182 output,
zero cached and 61,211 total tokens. Model time was 1,314,839 ms and turn
time was 1,883,808 ms. A separate long session with 1,175 turns and 113
requests retained a partial total of 508,084 from 110 reported requests.
The CLI was exercised on a copy. No live VS Code or Edge expiry display
was observed while locked.

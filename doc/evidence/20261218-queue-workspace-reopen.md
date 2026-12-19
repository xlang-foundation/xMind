# Queued edit isolation on macOS

## External Edge and CantorServe

In Vue session 75d9b2fbd5899b16305877ca161100b1, start a read-only
follow-up about numbers, whitespace, accented letters and the empty string
using the existing ASCII helper conversation. While the turn is running,
use Queue for a unique comment-only edit proposal scoped to
packages/shared/src/general.ts. Before cancellation, capture a private
SQLite online backup while this is the sole queued prompt and its parent
is the only active run in the database.

In Edge, cancel the queued prompt, verify the cancellation message, then
stop the parent. Edge restored Send and reported 24.50 seconds. SQLite
recorded the following outcomes.

| Record | Outcome |
| --- | --- |
| Run 357e28f2df3c400b9fc76d1ba6986fd0 | cancelled, zero operations |
| inbox_f7eed4bcab044b2cbd5a6e163b8d591c | cancelled, no run ID, revision 1 |
| Queued edit in user history | zero occurrences |

## Reopen with the production server

Use a private working directory and the configured credential file.
Keep the backup outside the repository's tracked files. Remove it after
the test. The harness makes a disposable copy and starts two successive
servers using the same copy. Both workspace roots must already exist.

```sh
node "$root/Native/tests/posix_queue_reopen.mjs" "$build/Native/xmind" "$sdk" "$d/ui" "$root/views/browser" "$backup" "$w" "$w/xlang3"
```

The candidate executable SHA-256 was
`3792903e54f62a01939c05fd45d58e8a6afc9b5fa1cc01d2232028a1861c4f39`.
The original Vue directory and nested xlang3 checkout had different
filesystem identities. The xlang3 server reported workspace_changed in
both list and point receipts for the original Vue item. Cancelling it via
the VS Code backend client persisted across reopening Vue. No new run
appeared, and the queued edit stayed out of history. The Vue source SHA-256
and xlang3 working diff SHA-256 were unchanged. The original Edge server
remained online. The temporary backup and server copies were removed.

Crash recovery marked the interrupted parent failed and set prior_failure
to 1. That condition also prevents dispatch. This scenario proves the
visible workspace hold and durable cancellation. It cannot isolate the
effect of Stop on dispatch.

## Cancellation without a failure hold

The native contract uses real persistence and the inbox dispatcher with
instrumented execution owners. It transitions a running parent to cancelled
and checks there is no failure hold. After reopening with a different root
or membership revision, automatic dispatch makes zero submissions and a
manual claim is rejected. Restoring the original owner admits the saved
input once.

A separate mixed-workspace batch holds the original edit and the new
owner's follow-up in order. Cancelling the stale head admits only the new
owner's prompt. Returning to the old owner retains the cancelled receipt.
All three repetitions passed in 16.50 seconds total.

```sh
cmake --build "$build" --target xmind_session_inbox_contract
ctest --test-dir "$build" -R '^native_session_inbox_contract$' --repeat until-fail:3 --output-on-failure
```

The native owner is a fixture. Interactive switching between two independent
live web workspaces and Linux and Windows verification remain open.

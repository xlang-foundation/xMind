# Parent app recovery at a retry on macOS

The native CLI emitted `invalid_edit` for a rejected edit. The previous watch v1
schema rejected that event. This stopped a strict caller before it could save the
retry checkpoint. The loose test validator missed it.

## Reproduce

Use the native Mac binary, the matching SDK, Node 26.12.0 with SQLite and AJV
8.20.0. From the native build's Native directory, with absolute paths in
XMIND_SOURCE and SDK_BIN, run

```sh
node "$XMIND_SOURCE/Native/tests/application_cli_contract.mjs" \
  "$PWD/xmind" "$SDK_BIN/modules" "$SDK_BIN/lib/python3.14" \
  "" "" "" "$XMIND_SOURCE/extensions/vscode/node_modules/ajv"
```

Omit the last four arguments to exercise automatic validator discovery with
the extension dependencies installed. Require both the JSONL schema validation
and disk restart success lines. Without AJV the test still checks the exact
rejection categories. Without Node SQLite the disk test is skipped.

The [fixture](../../Native/tests/application_cli_contract.mjs) runs real CLI
processes and the [parent store](../../Tools/application-store-v1.mjs) against
a controlled loopback HTTP peer. It drops the connection after sequence 4,
closes SQLite, reopens it and resumes through watch. It closes and reopens
again to read the terminal result without a connection. The parent process
itself stays alive. Provider replies and times are synthetic. This test cannot
establish live CantorServe or Edge behavior.

## Mac results

The original explicit AJV run failed at badRetry (local log 727). With the
schema fix the explicit run passed (728). Automatic discovery passed with
the first two disk cases (729). The expanded run (730) checks the following.

| Rejected reply | Retry format | Final result |
| --- | --- | --- |
| Empty | JSON | Completed |
| Empty | JSON | Failed with provider_incomplete_action |
| Invalid edit | Stream | Completed |

Each case requires one submission, one resume page after sequence 4, two
distinct attempts, one terminal event and no tool or operation event. The
first request took 3,500 ms and the second 1,500 ms. The saved total is
5,000 ms of model time, 24 input tokens including 12 cached, and 8 output.
Offline replay must return an identical usage snapshot with no network calls.

Native executable SHA-256 was
`c760a56631046bbfa359d1d064aea3bab2eba32505a1dec68ce861183070c4f8`.

Run 730 passed all three cases. The 3,840 entries in the before and after
input hash manifests matched.

# Reporting skipped edits to a parent application

The [readback test](20261215-edit-readback.md) established that a repeated
insertion can remain a valid edit. The POSIX guard returns a skipped tool
receipt. Its previous operation ID and skip reason were lost at the watch
boundary. The human console printed Finished and the editor lacked a notice.

On macOS arm64 the first native test build failed on a reused fixture
variable. After renaming it, the new projection assertion failed on the
previous code. The new editor assertion also failed before the change.

## Controlled checks

Build xmind, xmind_cli and the native test targets. Run the eight tests in
the readback trial together with native_application_cli_contract. All nine
passed in 40.87 seconds. The configured editor and browser suites passed
980/980 in 52.67 seconds. The editor test distinguishes the selected run,
an unrelated tool, invalid notice and older event. The native console
fixture exercises a skipped edit and a normal completion separately.

Run the following from the existing benchmark workspace with repo and
build set to absolute paths and sdk set to the runtime bin directory.

```sh
node "$repo/Native/tests/application_cli_contract.mjs" "$build/Native/xmind" \
  "$sdk/modules" "$sdk/lib/python3.14" "" "" "" "$repo/extensions/vscode/node_modules/ajv"
node --input-type=module -e 'const {verifyCliUsagePresentation}=await import(process.argv[1]); await verifyCliUsagePresentation(process.argv[2])' \
  "$repo/Native/tests/cli_usage_presentation.mjs" "$build/Native/xmind_cli"
```

The schema-validated application suite and console fixture passed. The
native test projects a raw edit completion twice and checks the legacy
shape separately. The controlled HTTP peer supplies an original operation,
a started activity and a skip, then disconnects. After 3 the real CLI
returns five redacted progress records for invalid references and one
terminal record. No file contents, new execution or repeated notice appear.
The default stream retains tool.completed. The new CLI sends the edit
skip header only with diagnostics. Older clients retain the previous shape.

## Retained Edge run

Use run e37a66f906f64c9381290a8b049c0cfc from the existing vue-benchmark
workspace. Compare the working-tree Mac executables by SHA-256.

| Build | SHA-256 |
| --- | --- |
| Previous | 02cb8f9059c860e3ec25c2d1d426aeec259884dc99884cc8683faeecd827bb1e |
| Updated | 4a5e7af26fd240a0df40898174a608f8cd6011d1158e9377b6fc4b20e4dc05c3 |

Before and after restarting the idle service, run both clients with
`capabilities --json` and `watch RUN --after SEQ --jsonl --diagnostics --tool-receipts`.
Only the updated pair advertised the new diagnostic. Every pairing returned
388 validated records after 0, the same 210 remaining records after the edit
at 53922 and zero after completion at 54132. Each full stream contained
two successful operations and no skip. After removing observed_ms, the
SHA-256 of the JSON.stringify array was
5e32788c396a7fa2b5226c6a5c9073164965b0883588e5277e0f9a4ead567a13
for all four pairings. Edge reloaded the earlier cancellation and the
completed turn with 20,455 total tokens and Send available.

The live model did not repeat the edit. The skip evidence comes from
fixtures. Installed editor behavior for that event and platform release
qualification remain open.

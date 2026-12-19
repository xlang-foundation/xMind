# CLI and installed editor usage on macOS · R2, R7, R11

On December 18 PST, use a private online SQLite backup of the idle Vue
benchmark host, the existing project root and the external Mac ARM64
extension. Use a new owner token and loopback ports. Keep the profile's
credential key file private. No new model calls or project writes were
needed to read the recorded CantorServe runs. The backup, temporary token
and private host were removed after verification.

## Reproduction

Build xmind and use this executable for both the private owner and CLI.
Build and install the external client following the [isolated VS Code
procedure](20261215-installed-external-vsix.md) with version 0.1.142.
Set XMIND_AUTH_TOKEN and XMIND_BACKEND_PORT for the private native port.
Use absolute paths for the executable, Vue root, VSIX and installed
extension directory. Use a private output path for the usage JSON.

```sh
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" 0.1.142
session=8c2f749b6fe87498b064f3c984cd2f83
run=9e13e97f56364d378e591209d96804f3
"$exe" --workspace "$w" usage "$session" --limits --timing --diagnostics --json >"$report"
"$exe" --workspace "$w" outcomes "$run" --json
"$exe" --workspace "$w" watch "$run" --after 128276 --jsonl --diagnostics --tool-receipts
node Tools/check-usage-parity.mjs "$exe" "$w" "$installed"
```

For the installed host use Tools/vscode-observe-usage.cjs as the test entry
point. Set XMIND_TEST_USAGE_FILE to the absolute report path, and provide
the isolated bootstrap's origin, ready file, installed path and one-use FIFO.
Open the workspace with this session last in the catalogue and no overriding
saved selection. The observer passes through real history and status reads,
compares request records and writes a small .usage receipt. Run it only
on a trusted test installation. API observation does not establish the
visual appearance of the VS Code sidebar.

## Results

- Native SHA-256 b869dcf73456d902e96b221dc91b6e99241fe5c87a789e8dc92e7e62194572f4
- VSIX SHA-256 3a4ca260bccc6fc9d4ccfdafe79a4697feb9d99f4d6ebbc336be78bf6364efe7
- Installed extension.js, client.js and media/chat.js matched the source.
  The VS Code extension test host exited zero. It selected the correct
  completed root and read all three turns and five requests.
- Headless Edge expanded all three turns and opened Metrics. It showed
  13,816 input, 1,275 output, zero cached, 15,091 total and two cancellations.
  These match the CLI and [original journal checks](20261218-interval-approval-recovery.md).
- The CLI reported one successful replacement and one successful command
  with exit 0. Replay from zero gave 234 ordered events. Resuming after
  128276 gave exactly the final 158 events through run.completed at 128434,
  ignoring observation timestamps. Using the wrong workspace for usage
  exited 3 with empty stdout. An earlier unscoped watch from the validation
  directory refused the workspace mismatch.
- The Node check calls the installed client library directly for all
  sessions and the embedding example with a compiled usage schema. Before
  the fix, 90 of 179 sessions lacked content_state on the CLI side only.
  Afterward all 179 sessions matched, including 17 with paginated messages,
  2,224 turns, 1,973 requests and 359 content-state labels. The comparison
  covers IDs, states, elapsed time and every request field.
- The CLI regression failed before the fix. A second failure was a fixture
  requesting unsupported limits for the plain comparison. After correcting
  that test option, 58 of 58 CTest tests passed in 90.68 s. Only diagnostic
  output gains the allowlisted field. Older strict diagnostic consumers
  should refresh the schema. Historical records with absent data remain
  unknown. Packaged Linux and Windows parity is still open.

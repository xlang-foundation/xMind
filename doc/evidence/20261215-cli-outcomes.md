# CLI operation history on macOS, December 15, 2026

The candidate CLI queried the running Vue benchmark backend on this Mac.
The independent [verifier](../../Tools/check-application-outcomes.mjs) used
read-only SQLite access to compare the CLI with the saved records. Production
hosts need only the CLI and the authenticated connection.

Install the VS Code extension development dependencies for the AJV validator.
With the benchmark idle, export the service token as `XMIND_AUTH_TOKEN` in
the test environment. Supply the binary, API port, workspace and database
for the same service. The final argument selects the completed control run.

```sh
node Tools/check-application-outcomes.mjs "$XMIND" "$PORT" "$DIR" "$DB" \
  app_e1f0ea06395ec994ab40b1b93242ac1bcc24878f6ad1ee13f94ffa2d51c5fd0c
```

The verifier matched all 16 failed runs with operations and one completed
run, including eight file changes and twelve process results. Counts before
and after were 653 runs, 326 operations and 44,016 events.

All seven native tests and the [subprocess suite](../../Native/tests/application_cli_contract.mjs)
passed. The synthetic backend covered foreign workspaces, duplicate operation IDs,
a live run, a child run, denied access, malformed evidence, Unicode paths,
timeouts and redaction. The Mac replay used saved attempts and made no new
model calls. Linux, Windows and graph runs remain outside this check.

## Recovery from a parent application

The same verifier recovered three CLI turns from the 17 runs above, two
failed and one completed. For each, it obtained the request ID from
`watch`, reserved that identity in an in-memory host database and confirmed
that a lookup before the terminal checkpoint was rejected. It then resumed
the original run, reopened the store on the same connection and compared
`store.outcomes` with the direct CLI snapshot. Usage and the checkpoint were
unchanged. This check exercises a fresh host instance within one process.

The CLI contract suite also tested denial, a foreign caller, a mismatched
session and a conflicting terminal state. The synthetic backend observed
only GET requests during the lookups. The foreign caller failed locally.

## Isolated Edge checks

On December 16, 2026, the pre-change application CLI contract failed in trial br1561 because the CLI omitted browser_check. Trial br1562 on Apple Silicon built xmind and xmind_cli from the staged source mirror with unrelated work excluded. Input manifest 204f583bc103cec1f68da1037430cba6d865c5479b1214df07dd5c49a6d8787e stayed unchanged. Run CTest serially with `-R '^native_(application_cli|cli_output|http_cli)_contract$'`. All three passed in 32.48 seconds. Fixtures exercise raw and reference-client projections, redaction, duplicate fields, inconsistent outcomes, mismatched identity, errors and missing results.

Upgrade1563 installed xmind SHA-256 fca87fcca47d17178406abb312480244247d5a50faf4f8aed538a6f6b3ce5d6f in the existing local Mac runtime. All prior rows in runs, operations, events and session_inbox matched the backup. With the preview stopped, call readTurnOutcomes from Tools/application-client-v1.mjs against this executable and the authenticated local API. Use the absolute Vue benchmark path, session 4359707cf1123cf6be73a58f3239e8af and each saved run ID and terminal state from the [four Edge checks](20261216-desktop-approval.md#isolated-edge-assertion-results). This reads capabilities and outcomes only. Compare the operation ID and projected result with the matching operations.result response_json and its single text content block.

All four MCP exchanges succeeded. In order, browser_check returned true, true, false with reason expect, and true in the passed field. No other peer fields were returned. The failed assertion belonged to run d502c6d4b46f4da88340c6725116cd45. SHA-256 over JSON.stringify of every row in the four tables above in that order, each ordered by rowid, remained d48f062c04c893515a5929b8297dd341b513bc40dd8a2d41a45bef48cd0a492b across the reads. Relaunch through external Edge restored HTTP 200 and 1,593 displayed records. This is a historical read on the updated binary, without new model calls or replay of the checks.

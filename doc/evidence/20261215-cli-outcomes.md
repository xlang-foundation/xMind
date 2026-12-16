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

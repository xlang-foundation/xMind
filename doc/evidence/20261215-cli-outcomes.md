# CLI operation history on macOS, December 15, 2026

The candidate CLI queried the running Vue benchmark backend on this Mac.
The independent [verifier](../../Tools/check-application-outcomes.mjs) used
read-only SQLite access to compare the CLI with the saved records. Production
hosts need only the CLI and the authenticated connection.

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

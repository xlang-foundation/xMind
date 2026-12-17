# R7 · Session metrics in the reference host on macOS arm64

Using Node 26.12.0 and the extension's installed Ajv, run
`node --test Native/tests/application_session_usage.test.mjs` from the
repository root. Two tests initially failed because sessionUsage was absent.
All three tests passed after implementation. They validate watch records
against the published schema before inserting them into a memory-only host
database. Coverage includes duplicate identities, scope checks, an active
request, missing timing, split input, a retry, true zero, cancellation and
overflow. A failed turn and a cancelled turn both count even if they have no
usage. The existing application_cli_contract.mjs also passed against the
installed Mac executable using the [CLI procedure](20261215-command-replay-cli.md).
Trial session1611 verified the same executable, client, store and contract
hashes before and after the run.

## Independent comparison with a saved Edge turn

Use the [direct test in Edge](20261215-edge-node-cli.md) from session
4359707cf1123cf6be73a58f3239e8af. Open each existing host-store-157.sqlite
and host-store-158.sqlite read-only. Copy the host request, observation and
event rows into separate in-memory host stores under their original scope.
Pass the same request ID twice to sessionUsage. Each copy reached cursor
29481 and counted one turn and two requests. Both matched Edge with 9,581
input, 58 output, 4,516 cached and 9,639 total tokens. The weighted rate was
47.1%. The older records lack model timing, so model_ms was null. The 98.0 s
turn time shown in Edge cannot substitute for model time.

This checks stored receipts for one real turn and controlled sessions with
multiple turns. It does not verify a complete live session across clients,
wall time over CLI watch, or Linux and Windows. No model call was replayed.

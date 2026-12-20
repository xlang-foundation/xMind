# Human CLI recovery for local server failures

The Mac console originally printed only `Run failed. no_server_in_session.`
in the new fixture. Human watch output now explains local server failures,
gives the recorded port when valid, and separates local HTTP checks from
provider errors. [Usage](../native-interactive-cli.md) covers recovery.
Only fixed messages and bounded integer fields contribute to these hints.
Application watch JSONL and the legacy raw event mode are unchanged.

## Reproduction and results

- Run `native_http_cli_contract` in the Mac CTest build to exercise
  `Native/tests/cli_usage_presentation.mjs` with the native console.
  The 24 additional cases cover recovery syntax, port and status limits,
  invalid types, control characters and private messages. The initial
  failure is in red902.log. The rebuilt Mac suite passed 60/60 in 38.45 s.
- Run the [Linux journal checks](20261219-failed-queue.md) on the local
  ARM64 guest. All seven scenarios passed including http_cli in
  journal-20261220T050150Z-76980. The archive SHA-256 was
  `bc9686c8fec44dba7b2bd5ce22a211b89d1d0efb70e1be4aafbad3ee7e391a06`.
- After adding the combined executable check, rerun
  `native_application_cli_contract` on Mac and `application_cli` in
  the Linux web guest. Both passed. The synthetic backend checks GET-only
  observation, exit 1, empty stdout, the port-specific start syntax on
  stderr and absence of the private marker. Linux protocol903.cpio
  SHA-256 was
  `d03f9669148012c5513eb1eb9cce490bbe902fd79751c0c312f5c22169bde842`.
- On Mac, start an isolated native server on a private SQLite backup of
  [the seven-turn Edge session](20261219-server-after-failure.md) with
  fresh loopback authentication. Use human output and run
  `xmind --port PORT watch RUN_ID` and `xmind_cli PORT watch RUN_ID`
  on turns 1, 2, 3 and 7. Both binaries identified provider HTTP 503 on
  the first two and suggested `/server start 5179 /path PROGRAM` on
  the others. Each watch exited 1 with empty stdout. No inference or
  command was replayed. The temporary copies were removed.

Mac xmind SHA-256 was
`04ce0a8728d63987cd740b8c1a120253ae9a73eded25a11c2c67f2998ff15a81`.
Linux xmind SHA-256 was
`6cb23d34c79349ef109e3c35327b62be7d9e29dd65bc06a7e72bfde9b942933d`.

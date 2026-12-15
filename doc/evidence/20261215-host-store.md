# Parent application recovery after interrupted writes

On macOS ARM64 with Node 26.12.0, the [integration check](../../Tools/check-application-store.mjs) replayed the [completed C++ follow-up](20261215-edge-node-cli.md) through the authenticated local CLI. This exercises the external application's private store independently of xMind's persistence. It consumes no new model turn.

## Reproduce

Use a completed application turn that contains one successful operation and one admission. Supply the absolute native program, API port, absolute workspace, session ID, original request ID, absolute Ajv package path and an unused file in a private host directory. Pass XMIND_AUTH_TOKEN through the child environment only. The database can contain private event data. Keep it outside version control.

```sh
node Tools/check-application-store.mjs "$PROGRAM" "$PORT" "$WORKSPACE" "$SESSION" "$REQUEST_ID" "$AJV" "$FILE"
```

The fixture reserves a placeholder envelope with the original identity and an already aborted launch signal. It never sends the placeholder. The earlier [live lost receipt test](20261215-live-lost-receipt.md) covers actual submission and a lost first response.

## Results

- Invalid fields, oversized UTF-8 input, a zero workspace revision and blank prompts failed before reservation. An open outer transaction was rejected. A duplicate start failed before spawning. Changing the caller, backend label or workspace hid the saved task.
- A separate random request ID absent from the backend returned unconfirmed with no checkpoint.
- A child exited with code 78 inside the first insert before commit. The next process recovered zero events and used the original request and session IDs. Exit inside the second insert left exactly one durable event.
- Two connections then resumed concurrently from that cursor. Both observers agreed on completion. The host retained 57 distinct ordered events through sequence 29481, including one admission, one execution, one success and one terminal record. SQLite integrity_check returned ok. Reopening with no CLI connection returned the same terminal result offline.

Before and after the final check, the aggregate SHA-256 was `c07c19b81940b9f9b76cc81dff7f4ce09555365187d8c915d71b1335f06bba9b`. The input list comprised tracked Native and root CMake files in Git order, the absolute CLI and Node executables, application-client-v1.mjs, application-store-v1.mjs, check-application-store.mjs under Tools, doc/watch-v1.schema.json and sorted VS Code dependency files under ajv, fast-deep-equal, fast-uri, json-schema-traverse and require-from-string. The digest includes paths.

This verifies process interruption during host writes and replay on one Mac. It does not cover power loss, profile authentication, encrypted host storage or Linux and Windows behavior.

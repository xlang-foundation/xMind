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

## First response loss in the Node caller

The native CLI already returned exit 7 for a missing or mismatched admission receipt. The caller only set `unconfirmed` on a later lookup. The new mismatch assertion reproduced the missing flag in host-receipt-2.log. The first shell wrapper stopped before launching a test because it assigned a reserved zsh variable.

With the updated [caller](../../Tools/application-client-v1.mjs), the [application contract](../../Native/tests/application_cli_contract.mjs) passed on Apple Silicon with Node 26.12.0 and Ajv. From the existing Mac build directory, set ROOT to the checkout and run

```sh
pkg="$PWD/Portable xMind"
node "$ROOT/Native/tests/application_cli_contract.mjs" "$PWD/Native/xmind" \
  "$pkg/modules" "$pkg/stdlib" "$PWD/ui" "$PWD/vue-benchmark" \
  "$pkg/packages" "$PWD/node_modules/ajv" "$pkg/web"
```

The loopback peer dropped the response after reading the entire POST. The host returned unconfirmed without a cursor, then reopened against the same in-memory host database. A missing lookup stayed unconfirmed. A second lookup recovered completion, and offline resume returned the identical result. The peer counted one POST across all steps. A mismatched receipt and an invalid first event stream also returned unconfirmed. A conflict and a stale workspace remained distinct rejections. This simulated transport failure did not contact CantorServe.

The separate on-disk check above read the previously completed C++ run through the live CLI. Crashes during inserts one and two left zero and one durable events respectively. Concurrent recovery retained all 57 events through 29481 and reopened offline. The backend stayed at 395 runs across 18 sessions. No new inference or benchmark command ran.

Before and after hashes matched. Both inventories include Native sources, root CMakeLists.txt, Tools/application-*.mjs, watch-v1.schema.json, the native executable, Node and the build directory's node_modules. The contract also includes the portable modules, stdlib, packages, web, lib and browser assets. The disk check adds check-application-store.mjs to the common inputs.

| Scope | SHA-256 |
| --- | --- |
| Failing contract | 3ce650f2c7b475609bb889ca0c2faa71561bda9340d8f587a2bbf1d136871eab |
| Passing contract | cbde4eed2c214e19f4575e5fcbdc2068149e256f0de1ff3f16fd16677b501897 |
| Disk recovery | 3143bd9d1e80b63abe113fd35ecbc70287d688261b9960169a5c069b37be65d8 |

# Parent application recovery after interrupted writes

## Window progress and offline pages

On macOS arm64, the [window example](../native-interactive-cli.md#show-progress-in-a-host-window) uses a callback after commit and a separate cursor for rendering. Repeat the disk check below with the updated script and a fresh private file. This was a read-only replay of an existing CLI turn through the local backend. No model prompt or operation was repeated.

After the two interrupted writes described below, the first new notification exposed the second durable record to a separate connection. Throwing inside that callback detached the observer. Two subsequent observers recovered to the same terminal cursor. After reopening offline, the host read 57 events through sequence 29481 in pages of five. The records exactly matched an independent ordered query. Changed caller, backend and workspace scopes were each denied. The database integrity check passed.

The separate [application CLI contract](../../Native/tests/application_cli_contract.mjs) used a controlled peer for approval, restart and capacity scenarios. Callbacks ran outside transactions and could read each checkpoint through approval at sequence 12. The next page held the interrupted call and failed run at sequences 13 and 14. A changed session ID in the earlier event was rejected. Invalid callback and mismatched diagnostics options left the confirmed capacity retry available.

The runtime SHA-256 was `032614f9ee95575cee20dbf03db47bd76fde549aad56cca47775385600d6ee1b`. The contract inventory matched before and after at `f1fce1108a13a1709198218a1bb743ced3b8b37a135d2ca1257f2cef6c5adfb0`. The disk inventory included the prior read-only host fixture for its request identity and matched at `8db5cc79135c0bc6aa22b4e4316723f903b9eb222cc35be6e05b9dc32e1256bc`. The simulated window closure tested callback failure in Node. A rendered third-party application and other operating systems remain unverified.

## Original recovery check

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

## Diagnostic recovery across host restarts

Using the same Mac contract invocation above, a controlled peer paused a diagnostic submission at approval sequence 12. A fresh store instance resumed without an explicit mode. Before the fix, host-diagnostic-1.log recorded progress at 13 and run.failed at 14. That lost the interrupted attempt and its reason.

With the updated store, host-diagnostic-2.log passed. A failed mode insert rolled back the envelope. Conflicting options in either direction produced no network calls. A peer without diagnostic support received only discovery reads and the cursor stayed at 12. With support restored, the host recorded budget.model_call.interrupted with the attempt ID, was_started and server_restart, then run.failed with server_restart. Extra private fields were absent. One submission was observed. The approval and subsequent failure were scripted protocol responses.

The separate disk fixture now requests diagnostics before an aborted launch. After each process restart it rejects an explicit downgrade. Two observers resumed the saved C++ run concurrently, one with an implicit mode and one with explicit diagnostics. They agreed on all 57 stored events through 29481 and the offline result. Both write interruptions preserved the expected counts. The live server still held 395 runs. This exercises a real completed turn, while the interruption payload comes from the controlled peer.

The inventories described above matched before and after each check.

| Scope | SHA-256 |
| --- | --- |
| Failing diagnostic contract | 28d666b46d453df250489eb14a6cc913303f7da05849d5047a41124d13317ba2 |
| Passing diagnostic contract | 47f1325dc615aadb4714edaba4aa99ff7fcfb28f84e8d1338121939794089036 |
| Disk recovery with diagnostics | e40adae99e74718d1f09be32d8e6f1f0fb37ecfa2de43d5d13be03d566752c00 |

# Installed editor and native edit replay

## Native server test on macOS 26.7.3 arm64

Use the [build and previous executable](20261215-edit-skip-cli.md) from
bcaac0ce with the integrated working tree. The runtime SHA-256 remained
4a5e7af26fd240a0df40898174a608f8cd6011d1158e9377b6fc4b20e4dc05c3.
Build xmind and xmind_posix_commands_contract. With Node available, run
`ctest --test-dir "$build" --no-tests=error -R '^native_edit_skip_replay$' --output-on-failure`.
The initial test passed in 0.45 seconds. The rerun with the application CLI, POSIX commands and owner loss contracts passed all four in 36.67 seconds. For the additional previous-client
comparison, run the following with absolute paths.

```sh
node Native/tests/edit_skip_replay.mjs "$build/Native/xmind" \
  "$build/Native/xmind_posix_commands_contract" "$workspace" \
  "$sdk/modules" "$sdk/lib/python3.14" "$previous_cli"
```

The [generator](../../Native/tests/posix_commands_contract.cpp) creates a
unique temporary file and a separate database through PersistenceService.
The first proposal uses the native editor, a test decision and a real
write. The repeated insertion is still a valid literal replacement.
The guard returns the first operation's ID. The fixture supplies the tool
activity envelopes and assistant text. There is no model request. The
[replay test](../../Native/tests/edit_skip_replay.mjs) launches the real
HTTP backend, checks one approval and one successful operation, runs
watch with and without diagnostics and resumes from the skipped activity.

## Installed clients

Run the generator directly with the workspace, modules, standard library
and `--edit-skip-journal` arguments to keep the fixture for UI inspection.
Use the returned database only for this test. In this trial the closed
database was moved out of the benchmark before serving. Start xmind
serve on loopback with that database, the existing Vue benchmark root
and the local web assets. Leave the provider disabled. Keep the service
running until both clients close. The test uses no provider credentials.

Package 0.1.99 for darwin-arm64 and use the [isolated VS Code procedure](20261215-installed-queue-cancel.md)
with VS Code 1.151.0. The archive SHA-256 was
40c656514808da2e616280d042276302072b7262f0b7db588ca0d8d64d4ae36b.
All 24 installed files matched after removing installer metadata. The
test host used the installed external extension, in-memory secret storage
and a private one-use pipe. The ordinary editor profile was untouched.

The first launcher stopped the fixture server when the launcher returned.
The skip notice appeared alongside a fetch failure. Reopening the same
journal with the server kept alive resolved the connection. The second
host selected the completed run. Refresh history retained “Skipped a
duplicate edit. The earlier change was already applied.” Review action 1
showed a successful replacement and one added line, extra. External Edge
showed one recorded action. Expanding Finished in Activity showed one
completed edit and a second row labelled Skipped and Already applied.

The new diagnostic CLI linked activity d repeated 32 times to operation
c repeated 32 times at sequence 10. Both default streams and the previous
diagnostic client retained tool.completed. All four combinations returned
12 schema-validated events. After sequence 10 each returned only
conversation.assistant and run.completed. The fixture server was stopped
and the verified test file moved out of the benchmark. All 14,965 benchmark
file hashes matched the baseline after the additional automated replay.

## Return to live history

Reconnect the isolated editor to the normal Mac service and select
session 01c4c308cb2529ea571efbf9a1456cbf. The sidebar showed the
[completed Edge turn](20261215-edit-readback.md), two recorded actions
and no fixture notice. The four request inputs were 4,616, 5,009, 4,417
and 5,542. The last turn used 20,455 tokens in 7m 2.2s.

VS Code Session metrics and Edge Metrics showed five turns, four
cancellations, no failures or retries and 11 requests. Ten usage receipts
sum to 37,309 input, 2,691 output and zero cached. Both clients marked
40,000 tokens as a lower bound and limited the cache rate to 10 of 11
requests. The eleven model attempt intervals total 1,040,635 ms.
The five run clock intervals total 1,186,690 ms. Both UIs displayed
17m 20.6s model time and 19m 46.7s total turn time.

The installed test covered completed history. A live duplicate from
CantorServe, in-flight client recovery for that event, Linux and Windows
remain separate checks.

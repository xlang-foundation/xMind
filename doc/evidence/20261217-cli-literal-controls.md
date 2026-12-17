# Literal slash input while watching a run

Partial R2 and CLI evidence on macOS arm64. The native chat reader decoded
double slashes before testing live control words. In the new open-pipe
case in [application_cli_contract.mjs](../../Native/tests/application_cli_contract.mjs),
the prior 5c56d1ee executable posted a cancellation and detached before
queuing any text. The first assertion recorded only one cancel. No real
user run participated.

The updated CLI tests raw control words first. It removes one slash from
prompt text only. The server command recognizer now lives in a shared
header so that a decoded server action cannot accidentally reach local
dispatch. The contract exercises the executable with a loopback test
backend and keeps stdin open. With the run still active, the peer received
`/cancel`, `/exit` and `//path` as three ordered inbox writes for the
escaped inputs. A subsequent raw cancel sent one cancellation and raw
exit detached. Both idle and active escaped server commands were rejected
locally, including mixed case and a tab. The fixture verifies requests
and acknowledgements, not subsequent processing by a live agent.

## Reproduction

Use the existing isolated native build with the three changed app files
synced byte for byte. Run the current source contract from the build
directory as in the [offline timeout check](20261217-cli-offline-timeout.md).

```sh
set -e
root="$PWD"
build="$root/.agentflow/macos-web-capability/.native-source-179/build"
bin="$root/../out/artifacts/cantorai-macos-arm64-fixed-20261125/bin"
cmake --build "$build" --target xmind xmind_posix_commands_contract -j3
cd "$build/Native"
node "$root/Native/tests/application_cli_contract.mjs" "$build/Native/xmind" "$bin/modules" "$bin/lib/python3.14"
ctest --test-dir "$build" --output-on-failure -R '^native_posix_commands_contract$'
```

Candidate SHA-256 f2065d6272489570e213dd900d97746c229290474b4416d4348b2210439fc008.
The application contract exited 0 and the POSIX commands contract passed
in 14.65 s. This build excludes unrelated native changes. The running
web backend was left intact. Installed CLI, other platforms and equivalent
browser and editor input handling remain separate checks.

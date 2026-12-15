# Queued prompts and workspace changes on Apple Silicon

On 2026-12-15 a macOS arm64 build passed three native contracts, the provider default check and the application CLI contract. The candidate used the staged Native sources over `70e8825f` and the existing xlang3 SDK. The benchmark workspace was `vue-benchmark`. The tests used disposable databases with no live inference.

## What passed

- The native inbox test changed workspace and membership independently, rejected mismatched claims and resumed exactly once after the original workspace returned. Unverified legacy prompts held later prompts in order. Pending prompts stayed visible after 129 claims. The 4 MiB limit counted UTF-8 bytes and cancellation released capacity.
- The repository rejected an out-of-order manual claim. The secret protection and default provider regression checks passed.
- The CLI created a session. Two real headless server processes opened the same database in sequence. HTTP queued a Unicode prompt without attachments. After restart, stale authority received HTTP 409 and a duplicate submission returned the existing item. Cancellation removed it from the list, a late retry received HTTP 409 and the CLI reported zero runs.
- Trial 177 incorrectly expected a cancelled item to remain visible. Trial 178 checked the list behavior against the repository implementation and added the late retry check. The archived failure log remains local.

## Reproduce

Use a configured test build and the existing portable package, UI, workspace and AJV installation. Set the variables to absolute paths.

```sh
cmake --build "$build" --target xmind agentflow_secret_contract xmind_session_inbox_contract agentflow_repository_contract
ctest --test-dir "$build" -R '^(native_secret_protection_contract|native_session_inbox_contract|xlang_repository_contract)$' --no-tests=error --output-on-failure
node Tools/check-default-provider.mjs "$program" "$pkg" "$ui" "$workspace"
node Native/tests/application_cli_contract.mjs "$program" "$pkg/modules" "$pkg/stdlib" "$ui" "$workspace" "$pkg/packages" "$ajv" "$pkg/web"
```

Trial 176 verified the executable signature. Its SHA-256 was `a121d37a1a0283c3c05ebe108f847f941098cd103f465c839a3e995dda564e65`. The build inventory stayed at `9139a5f88619fc08ea15f7050fa535c6832a4f1efd665d12ab1f182de0968efd`. The suite inventory stayed at `7a1c77317e30f5837834223e180c804f8784cc1657cc62b1e174edafc01fd402`. After the JavaScript test change the application check inventory stayed at `47e89ca14e91bc42108e6e37f64f417c46bdad8cb748146009e50b790e1413c4`.

This check does not establish standalone JSON queue commands, Edge behavior, live provider execution or Linux and Windows parity.

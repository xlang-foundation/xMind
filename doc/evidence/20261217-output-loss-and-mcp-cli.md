# POSIX output failure and CLI discovery on macOS

## Scope

On 17 December 2026, repeated the [intermittent command failure](20261217-bytefreq.md#validation-limits)
test ten times on the previous Mac build. All ten passed in 155.64s.
The original failure remains unexplained. The controlled fault below
is a different test.

## Output recording interrupted

The [POSIX contract](../../Native/tests/posix_commands_contract.cpp)
runs an approved child that prints its PID and process group before
writing periodically to stderr. After reading the IDs from the private
test artifact, the parent seals the artifact as incomplete. On the next
write the old launcher correctly quarantined the operation but failed
the new diagnostic assertion. The updated launcher in 192dbb01 passed
the test. The receipt contains only the operation ID, profile ID,
`process_effect_uncertain` reason and `output_capture` stage.

The test checks absence of the child, guard and group, then ends the
failed run. It verifies that a review note cannot release quarantine
and that a fresh approval in a second run cannot bypass it. The shared
renderer uses fixed labels only for matching profile and operation IDs.
The renderer test checks that the incomplete receipt never enables the
reconciliation form. The fault used a disposable contract database,
separate from the live benchmark session.

## Application CLI

The first combined test run failed on a stale expectation that omitted
`mcp-servers` from capabilities. The server advertises discovery even
with no configured servers. Exercising the command exposed an actual
authentication error returning 1. After 05b68322, denied requests
return 3. Unavailable or invalid catalogues return 5. A loopback peer
checks metadata for HTTP and stdio servers, duplicates, missing access
revisions, unexpected credentials, invalid revisions, 403 and 503.
Rejected replies have empty stdout and never echo the test token.
The CLI issues one request per case.

A subsequent CLI run failed at the persisted timeout phase assertion.
The isolated build contained an earlier copy of Tools/application-store-v1.mjs.
Rerunning with the current tracked helper preserved response_body.
No change to the tracked helper or phase assertion was required.

## Reproduction

Use a configured macOS arm64 native build with the repository test
sources and Tools helpers from the same revision. Set sdk to the
xlang3 bin directory, assets to the web UI assets, w to the existing
benchmark checkout and scratch to its existing runtime parent.

```sh
cmake --build "$build" --target xmind xmind_posix_commands_contract xmind_requested_source_contract agentflow_chat_provider_contract -j2
ctest --test-dir "$build" -R '^native_(application_cli|posix_commands|posix_owner_loss|requested_source|chat_provider)_contract$' --output-on-failure
node --test views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js
node Native/tests/mcp_access_cli_contract.mjs "$build/Native/xmind" "$sdk" "$assets" "$w" "$scratch"
```

All five native tests passed in 52.83s. The renderer and layout suites
passed 321 tests. The authenticated MCP test confirmed access denial
after restart, rejection of stale changes, re-enabling access and
suppression of a delayed editor discovery result after CLI revocation.
It used the editor client controller. Installed editor parity remains open.

After backup and restart, the local runtime SHA-256 was
`c246b9984e98b64cf31f529a87c65c2a567e4d0dd9699bd2aabc8c1af21d524e`.
Edge confirmed HTTP 200 for the managed cinema preview and the restored
bytefreq session still showed eight turns, 28 requests, six failures,
eight retries, nine empty replies and 105,921 total tokens. These are
Mac development build results. Linux and Windows qualification remains open.

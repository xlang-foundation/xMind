# CLI approval across workspaces and clients

Apple silicon Mac, isolated native build
`1291db69d2c482ff883fe313ea6a2a3de088ce78b8380f7bc572710bc6c551dd`.
The build excludes unrelated working tree changes.

## Reproduction

[Two historical operations](20261219-existing-edge.md#session-reconciliation)
have a different recorded workspace ID. The outcomes command refused
them. No assumption was made that matching inode numbers prove ownership.
Their saved identities and decisions remain unchanged.

The interactive CLI had a separate problem. A synthetic backend returned
a valid pending file creation followed by another workspace's proposal.
The original console emitted the first preview and offered approval.
The test detached without posting a decision.

Run `ctest --test-dir "$build" -R '^native_application_cli_contract$' --output-on-failure`.
The native chat subprocess now rejects foreign, missing, malformed and
duplicate identities before displaying any approval in the batch. A
concurrent denial before allow and changed arguments before deny each
trigger one read and no POST. An unchanged approval posts exactly once.
Detaching makes no mutation. The fixtures cover human and JSON output.

## Live worker

From the existing private build area with the credential key file configured
in the environment, use the existing benchmark and an idle database.

```sh
node "$root/Native/tests/posix_xlang_live.mjs" "$build/Native/xmind" \
  "$sdk" "$d/ui" "$root/views/browser" "$w" "$d/multi378.sqlite" --cli-approval
```

The test starts a separate localhost server using a private SQLite backup.
It submits through HTTP, attaches the workspace-scoped CLI, compares the
review against the saved operation and submits the decision through chat.
It then checks the persisted outcome. The local fixture and database copy
are temporary. This test does not drive Edge.

CantorServe `gpt-oss-120b-4080x2` received the same request on three turns.

> @xlang:transform Use xlang_transform exactly once with text "Orchid" and count 41. Report the result you receive.

| Run | CLI decision and exit | Outcome | Input / output per request | Model ms |
| --- | --- | --- | --- | --- |
| `c463e9ee9a4d2a8925e5cd50b13aaacd` | allow, 0 | One successful worker operation, result `worker:Orchid` and 42. Answer checked against both values. | 507 / 35, 401 / 52 | 15,731 + 19,311 |
| `d84b0666d9b930842faa0e73731ed51d` | deny, 2 | One denied operation, cancelled run | 659 / 35 | 19,048 |
| `2011659ce76c4e24e7eab3e563fdfd6a` | allow, 1 | Source changed after proposal. Worker reported `trusted_callable_not_dispatched` and run failed with `xlang_source_changed`. | 749 / 41 | 16,976 |

All four requests reported zero cached tokens. The isolated native suite
passed 58/58 in 95.62 seconds. This covers macOS only. CLI and storage
contracts use separate test fixtures for historical identity mismatches
and changed pending proposals.

A second run on macOS 26.7.3 arm64 with Node v26.12.0 enforced the
three exit codes and compared proposals by value. The unmodified
worker fixture SHA-256 was
`3f397471bc2aa68dcd0afaf756c45e03f084e96739ca661aa354bc0e3bccdcb3`.

| Run | Verified exit | Input / output per request | Model ms |
| --- | --- | --- | --- |
| `28b444e2456075c955b86fe10190e855` | 0 | 507 / 35, 401 / 65 | 15,490 + 23,733 |
| `d8778a0174752f593d364ed3d84abc56` | 2 | 659 / 36 | 15,422 |
| `76998217b03b1cf0e04f92cecfa255e7` | 1 | 749 / 41 | 17,252 |

The same three outcomes repeated. Cached input was zero throughout.
The current checkout's application CLI contract also passed separately
against the isolated binary, including the extra read-retry cases absent
from the build mirror.

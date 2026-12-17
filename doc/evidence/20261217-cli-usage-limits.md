# CLI and Edge request budgets on macOS

## Live comparison

On macOS 26.7.3 arm64 with Edge 159.0.4402.55, use the existing
vue-benchmark workspace and the same authenticated runtime as Edge.
The local inputs, prompts, permission decisions and build results are
in the [interval exercise](20261217-interval-recovery.md) and
[cinema exercise](20261217-cinema-scope.md). Both used CantorServe
gpt-oss-120b-4080x2 and Default access. This comparison reads completed
history. It makes no new model calls.

The previous binary `bd75cd3c7381b6441d69ea51472333357fd4698b73ba893f8068504ebbf4f5fd`
returned usage without the recorded limits even though Edge displayed them.
The updated local binary was
`f5797add343ef4f1533c2756fc01b6cc1efbf3cb08d941308230ebadbfdc0e8a`.
The renderer was unchanged at
`8133067afd84e4d57a2afcf83b009405cbe4ce89de6ef310f5e88a3fdc4791bd`.
Comparison to the pre-upgrade backup found zero missing or modified prior
rows in runs, operations, events or session_inbox.

Use the native API port with the authenticated CLI environment. In
Edge, open Metrics and expand the turns. The panel orders turns newest
first and requests chronologically within each turn.

```sh
"$XMIND" --port "$PORT" --workspace "$PROJECT" capabilities --json
for session in 699148317f5b69f65c403da63d787c23 9fb8a3c3a723d81b2ea7b0325ccd99b8
do
  "$XMIND" --port "$PORT" --workspace "$PROJECT" usage "$session" --json
  "$XMIND" --port "$PORT" --workspace "$PROJECT" usage "$session" --limits --json
done
```

| Session | Turns | Requests | Cancelled | Failed | Retries | Input | Output | Cached | Total | Model ms | Turn ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Intervals | 3 | 5 | 2 | 0 | 0 | 11,498 | 967 | 0 | 12,465 | 377,243 | 414,047 |
| Cinema | 5 | 10 | 0 | 2 | 3 | 21,368 | 895 | 0 | 22,263 | 499,364 | 517,607 |

The old CLI's status and outcomes commands also confirmed two cancelled
C++ turns with denied replacements followed by one completed turn with
a successful interval makefile update and a successful process (exit 0,
1,368 ms). The model request status completed on a cancelled turn means
the model returned a proposal. The operation receipt determines its effect.

On the new binary the Node host client used readSessionUsage with the
updated Ajv schema, first with default options and then with limits enabled.
Both default reports matched the earlier JSON by deep equality. Removing
only requests[].limits from each extended report gave the same result.
Independent read-only comparisons matched all 15 token rows to model.usage
and all 15 limit objects to agent.model_call_limits in the journal. The
displayed values agreed to Edge's 0.1 s precision. The CLI client itself
reads the authenticated API.

The C++ final reply had 424,385 ms left, so its call budget was 424,385 ms
instead of 480,000. The last cinema turn moved from a 60,000 ms idle limit
to 300,000 ms for the retry and following call. Both document calls
omitted first_output_ms. All 15 requests had a 600,000 ms turn budget.
The real cinema page returned 1,593 entries after restoring its server.

## Read-only backend correction and final verification

The original application contract failed on the missing usage_limits
feature. After implementing the option, the CLI, command and repository
tests passed. An additional host compatibility case then failed because a
backend providing usage without an inbox omitted the scoped workspace
identity in capabilities. The host could not reach its limits check.
Discovery now includes the transport-verified ID without a revision in
this case. It leaves the inbox commands unavailable. The fixture verifies
that a host requesting limits on an older backend rejects the request
before fetching usage. On a supporting backend it verifies separate
attempts with and without first-output limits. The direct command tests
also cover malformed budgets, extra private fields, unknown options,
default compatibility and schema validation.

The final binary SHA-256 was
`216c2dc8a3d043a36e7f85aa31b64edbd4ade77d873c64a07fa99a35fcc373d8`.
With the local incremental build and Ajv installed, all three tests passed
in 41.85 seconds. From the configured native build directory run

```sh
ctest -R '^(native_application_cli|native_posix_commands|xlang_repository)_contract$' --output-on-failure
```

After the final installation, both live host comparisons, the independent
15-row journal comparison and the Edge checks passed again. The final
restart also preserved all four tables checked above. Verify an idle
session from the xMind root with

```sh
node Tools/check-session-usage.mjs "$XMIND" "$PORT" "$PROJECT" "$SESSION"
```

The verifier reported 5 of 5 and 10 of 10 dispatch limits. This covers
read-only retrieval of real Edge sessions through the CLI. The no-inbox
case used a controlled backend. Live cross-client submission and editor
continuation, installation on PATH and packaged platform qualification
remain separate checks.

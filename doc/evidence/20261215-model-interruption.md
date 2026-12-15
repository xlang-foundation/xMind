# Interrupted model attempts in the CLI and Edge

On Apple Silicon the original server persisted run.failed before budget.model_call.interrupted. The parent app resumed from its last committed sequence, received only run.failed and stopped. The new recovery transaction records interrupted attempts first. Diagnostic observers see the attempt ID, was_started and the server_restart reason. Ordinary observers see progress followed by failure. This change applies to newly recovered runs and leaves historical journals intact.

## Reproduction

Use the existing Mac build area with the [portable modules](20261215-macos-package.md), the Vue benchmark and the matching browser assets. The [crash fixture](../../Tools/check-approval-restart.mjs) creates its own database, local auth token and placeholder provider. Its loopback listener pauses at the TLS ClientHello. It never completes TLS or accepts an HTTP prompt. Only the fixture's own backend is terminated.

```sh
repo="$PWD"
cd .agentflow/macos-web-capability
program="$PWD/Native/xmind-model-interrupt2"
node "$repo/Tools/check-approval-restart.mjs" "$program" "$PWD/Portable xMind" "$PWD/ui" "$PWD/vue-benchmark" --model
```

Use `--model --hold` to inspect the temporary address in Edge before the second restart. Expand the request in chat and the corresponding turn under Metrics. Close the test tab and press Enter. The regular test checks exactly one TLS connection throughout. The interactive test checks one before the UI opens, counts additional connections during inspection separately, then checks that a second restart makes no additional connections. Both require an unchanged recovered journal, one run and no operations.

## Results and limits

* The original failure is preserved in model-interrupt-1.log. The next two checks exposed fixture assumptions. The CLI can lag the journal, and observed_ms measures the current observation. The corrected test checks every durable field, contiguous replay relative to the actual journal, and valid observation timestamps. A run with an early cursor also recovered the original start event.
* The first Edge inspection showed a generic Attempt row and two extra TLS connections. The browser initiates saved-model discovery. TLS did not complete, so the exact purpose of those connections was unobservable. The final Edge inspection observed one extra connection, no extra run or attempt, one failed turn, zero retries and 0.31 seconds elapsed. Both expanded views showed Interrupted and requested fixture-model. Missing counts and TTFT remained unavailable. Activity showed Run failed with no tool calls.
* The final application CLI contract passed with Ajv validation against watch-v1.schema.json, including malformed and private diagnostic fields. Three noninteractive model interruptions passed. Pending approval cancellation, interrupted service startup and completed service ownership loss also passed. Both service cases preserved an uncertain operation and rejected a duplicate launch. All 624 extension tests passed with no skips.
* The incremental native candidate used Ninja's compile and link commands with separate outputs for repository, HTTP server and CLI, plus the [headless restart](20261215-headless-restart.md) objects. It includes existing working-tree changes beyond the scoped commit. The primary server stayed online on its previous binary and cached assets. The local fixture does not demonstrate how a remote provider handles a received request, partial response, billing or retry. Live provider interruption and other platforms remain open.

| Checked input or output | SHA-256 |
| --- | --- |
| Native candidate | 6aae8f1c156e28768e925c60f5d3875e4e2cfd3d510c3e37ea11b9be52f3f514 |
| Browser chat.js | 810f396f99aa995354169d29a480077f3ee45b044b7713b30c61fa50f8f69e24 |
| Native build inventory before and after | 17c88ba3fb187198bd959831e527cf67ee42ac80536b6646b53e557d6b521609 |
| CLI and crash suite inventory before and after | 55e3a7dbe44ecf3fd2c1a7b02a79fc321439c410b9f34c3ef71aa4836eefa273 |
| Extension inventory before and after | 63b35d51436c4d21888749facf3422297527d28a74fe0d35b220c72c00d265ab |

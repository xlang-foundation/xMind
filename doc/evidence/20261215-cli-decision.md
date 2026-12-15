# CLI operation decisions on macOS · 2026-12-15

The [application contract](../native-interactive-cli.md#review-and-decide-a-pending-operation) covers one-time approval of a pending tool. The [parent program](../../Tools/check-application-decision.mjs) runs against the Vue benchmark on a Mac with Node, serve, Ajv 8 and a configured xMind backend. Use a Default session, an idle workspace at membership revision 1, approved web commands and an unused loopback port 5174. The owner credential comes from the launching environment. This fixture explicitly tests a known local development server command. The slash command executes locally and consumes no model requests.

```sh
node Tools/check-application-decision.mjs "$PROGRAM" "$PORT" "$SESSION" "$WORKSPACE" "$AJV"
```

## Live results

- The first attempt recorded a denial and a successful start and stop, but the HTTP probe failed with ECONNRESET. The precise source of the reset was unconfirmed. The revised probe opens a new connection each time and accepts only ECONNREFUSED as evidence of a closed listener. Both logs remain in .agentflow/macos-web-capability under decision-live-1.log and decision-live-2.log.
- The rerun checked the exact Node path, arguments, working directory, environment, workspace and URL. Both submissions exited 4 at approval. The parent rejected a foreign run and incorrect digest, verified that the proposal was unchanged, checked the port again, made one decision and confirmed replay was rejected.
- In session `4359707cf1123cf6be73a58f3239e8af` embedded xlang3 read journal events 24945–24951 for the denial. Operation `67386ac0d6252fdf64f424fe7d5b143b` went from awaiting approval to denied with no execution. The run ended cancelled and watch exited 130.
- Events 24952–24960 recorded approval of `1be228bb4a8c97f57fc54c72974b9786`, one ready event, one executing event and a completed run. The parent observed HTTP 200 with bytes matching cinema/index.html. Events 24961–24967 included the managed stop and the original operation’s success. A new connection was refused.
- After restoring the normal launcher, Microsoft Edge showed Default permissions and the cancelled and completed runs. The original service returned HTTP 200 at port 5173 and Edge rendered 1,593 entries.

## Scope

Both focused builds passed native application CLI, web stream, web request queue, POSIX commands and chat provider contracts. The dual-listener test included controlled peers for lost acknowledgements, incorrect receipts, denial and malformed input. The second build added ready and expired to the public stream. The native input inventory and six binary hashes were stable around verification. The tested development binary SHA-256 was `b0a845f87b117e71108e26913931af0c84ec0fe7cbf1f30b526b861bd312c61c`. Other in-progress changes were present. This test does not certify file edits, MCP actions, packaged clients or other operating systems.

# Human CLI and parent application command exits

## Failure and change

On this Mac, attaching with human output to the [missing-file turn](20261216-command-evidence.md) printed JSON for the entire session and the run object. The tool line said “Failed run_command.” and the final line said “Run completed.” The human tool display gave no numeric exit. The provider's answer and the application receipts were separate sources.

A synthetic backend included a private sentinel in old history and run metadata. Trial grouped-934 failed because that value appeared on attachment. In the corrected client, human attachment identifies the session and run. Explicit JSON mode still supplies session, history, attachment, events and terminal records. The human tool display projects the bounded exit code and tool interval through the same numeric checks used by JSONL. It distinguishes an unknown code, a nonzero code and a tool failure. The terminal summary counts observed command and validation results, not test cases.

## Verification on 2026-12-16

The selected 11 native checks passed in 42.26 seconds (grouped-935). The application CLI test covered both human and JSON attachment, a synthetic command failure, successful validation, an unrelated read, a string instead of a code and an oversized integer. Both attachment scenarios used GET requests only. Native inventories matched before and after the checks. The existing working tree included pre-existing edits.

Deployed SHA-256 a54cecb6065b3ccbf8a67032d731fe57d7b1fe4a2f04d90bcec1a574b413378c to the existing local development runtime (deploy-936). The preview response matched the cinema index. With an authenticated workspace connection, use the same saved run ID for all of these checks.

```sh
printf '/watch %s\n/exit\n' "$RUN_ID" | XMIND_CLI_OUTPUT=human "$XMIND" --port "$PORT" --workspace "$DIR" chat
"$XMIND" --port "$PORT" --workspace "$DIR" watch "$RUN_ID" --after 0 --jsonl --tool-receipts
"$XMIND" --port "$PORT" --workspace "$DIR" outcomes "$RUN_ID" --json
```

For each turn the Node application client read the terminal checkpoint with readTurnOutcomes. Each conversation state was completed. Only two had process receipts.

| Run prefix | Human tool output | JSONL and application exit | Process evidence |
| --- | --- | --- | --- |
| c9a80e0d | No command summary | No command | No operations |
| 2fded5c5 | Exit 1, tool failed, 11,232 ms | 1 | 254 ms, no runner counts |
| 7a022007 | Exit 0, 14,265 ms | 0 | 431 ms, four Vitest passes |

For each command, starting human watch at its tool completion cursor excluded that event from the summary. The before and after watch-936 checks matched executable, Node, application client and validation profile hashes. The journal retained 69,016 events, 2,572 messages, 971 runs and 497 operations. Reloading external Edge restored the selected corrected run with one recorded command and four passes.

This was a saved-run replay with human mode forced over pipes. It did not test a physical terminal, global PATH installation, Windows or Linux. Ordinary model text can still contain user-requested content. The human display change removes the automatic history dump on attachment.

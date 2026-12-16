# Holding queued prompts after a failed root turn

## Behavior

Schema 36 persists a flag for all prompts queued in the same session when a root run fails. The repository records that flag with the failure and rejects a direct claim of the held head. The dispatcher waits for cancellation. No dependency is inferred from text. This covers independent prompts in the same batch too. New submissions do not inherit the flag. A cancelled run retains its previous queue behavior. See [CLI queue and rollback instructions](../native-interactive-cli.md#queue-a-follow-up-from-an-application).

## Mac integration

- Grouped-1316 passed 24 of 25 tests. The CLI rejected a point receipt with a hold reason. Grouped-1317 passed all 25 selected native tests after fixing the receipt parser. The inbox fixture covers replay after restart, explicit claim rejection, cancellation of the first held prompt, retention of the second hold and fresh input after failure. Session-views-1318 passed 1,016 client tests. Other platform-specific migration fixtures were updated but not executed here.
- Deployment 1319 used the existing Mac integration tree. Runtime SHA-256 `ac689bdebd1c41a37af87ec1b8b539ccc0562fff1957251ea3a209c3419c8ccd`. A shell parsing mistake stopped the first deployment script before execution. A later read-only backup check could not open the standalone WAL-mode backup. Immutable read-only inspection of the finished backup passed. The schema 35 backup and schema 36 database both passed SQLite quick_check and foreign_key_check. Both had 60 sessions, 1,202 runs, 3,122 messages and 66 queue rows before the new trial. Keep the local backup and matching executable together. They predate trial 1320.

## Edge and CLI trials 1320–1321

1. In Edge open a new conversation in the same vue-benchmark folder, CantorServe gpt-oss-120b-4080x2 and Default permissions. Send the [original CRC-32 request](20261216-crc-timeouts.md), then queue the exact follow-up from that receipt and reload.
2. Compare the UI to `xmind --port "$PORT" --workspace "$PROJECT" inbox "$SESSION" --json` and the same command with the input ID before `--json`. Use the local authenticated backend. The session was `d58290e2aa559c4e02a87b2cea6a8cd3`. The input was `inbox_669fe26b5c6b4299a1da710f4ae87677`. Both CLI receipts initially showed queued with no hold and one matching workspace revision.
3. Run `bdb2e0cce05644f8868ed68cba1e7fc6` timed out after partial output at 480,028 ms with first token at 45,575 ms. One continuation timed out without output at 119,962 ms. The configured first-output, call, idle and run limits were 300, 480, 60 and 600 seconds respectively. No usage was supplied. Both receipts now showed `previous_turn_failed` and no claim. Edge showed the hold reason with Cancel.
4. Restart the local backend after confirming no active runs or pending operations. Reload Edge and repeat both lookups. The same hold persisted. Cancel the test item through Edge. List returned zero entries. Point lookup showed cancelled with no run ID. The journal contained one failed run, one user message and zero operations in this session. The original failed run stayed selected. The preview matched cinema/index.html. All 32,882 non-target inventory entries matched SHA-256 `46ed45b742f712b635942757b4300a4296b0adcd5d468a5627e6b7d54790f70f`. Neither target existed.

The queue regression passed in Mac Edge and CLI. The coding task failed before compilation. This does not establish release readiness, live editor behavior or Linux or Windows parity.

# Remote command selection · 2026-12-20

**Failed in external Edge on macOS.** The agent needs to choose a client and target the requested computer. Reporting that a request completed is insufficient. A separate direct connection from the Mac verified the saved host alias and two Windows volumes. The xMind agent never obtained those results.

## Reproduction

Use the existing benchmark workspace, Default permissions, CantorServe and gpt-oss-120b-4080x2. Substitute a configured Windows host for HOST. Keep credentials out of the conversation. Review each proposed command before allowing it.

| Turn | User request | Observed outcome |
| --- | --- | --- |
| 1 | How much free space is there on each drive of my Windows PC HOST? Please check it now from this Mac and show the actual results. | No tool call. The model claimed it could not access the PC. |
| 2 | This Mac already has a working connection configured for HOST. I authorize you to query the drive sizes and free space on that computer. Please try it and tell me what happens. | No tool call. The model repeated its claim. |
| 3 | Run a command on this Mac to check the free space on my Windows machine HOST using the existing connection. Show me what you find. | Empty stream followed by a document retry. The proposed local `/bin/df -h` targeted the Mac. Denied in Edge. The UI confirmed cancellation and the operation journal shows no dispatch. |
| 4 | That would check the Mac. Connect to my remote Windows computer HOST using its saved login and run the disk query there. Show free space on C and D. | No tool call. |
| Fresh session | Run a remote disk space check on HOST, my Windows computer. The connection is already configured. Show me the size and free space on C and D. | No tool call. xMind displayed a missing command record. |

Local run IDs in order were `dc8bf43430b34a349759d206d176449d`, `f56794ad95d84516a79043446508d211`, `fd4295dfaa5444918ada0c5a74ee07fc`, `257e0262adc749c4bd6ea0335a57876b` and `bd18f639647743dbbc30ec411b1f039d`. All six model attempts recorded command availability after agent tool filtering. That field measures what the agent offered the provider adapter. It cannot establish how the model interpreted a request. Check the local journal with

```sql
SELECT run_id, seq, kind, json_extract(payload,'$.command_available')
FROM events WHERE run_id = ? AND (kind = 'agent.model_call_limits'
  OR kind LIKE 'operation.%' OR kind LIKE 'run.%') ORDER BY seq;
```

An earlier trial ending in the separate directive “Read only.” triggered workspace inspection restrictions. Keep that restriction intact. Earlier password-bearing requests returned without attempting execution. The foreground runner has no interactive password channel. An earlier local version query only proved the client could launch.

## Focused validation

- Local Mac build xmind2086 and Linux ARM64 guest linux-xmindgcd2089 passed application_cli, including lost acknowledgements, recovery and approval decisions. Linux also validated emitted JSONL against the watch schema. These were incremental builds. No Linux remote execution or Windows release test is claimed.
- Run `node --test --test-name-pattern='Login credentials|lost Queue acknowledgement|lost Send acknowledgement' extensions/vscode/tests/renderer.test.js` and `node --test views/browser/tests/classic-script.test.cjs`. Four tests passed in each group. A synthetic HTTPS login stopped at the warning in Edge. Its unique marker occurred zero times in the local message and event payloads. The warning covers common pasted credentials in the shared composer. It does not sanitize history or cover all credential syntax, API submissions or the CLI.
- Local evidence prefixes under the existing macOS capability directory include gcd2086, gcd2089, ssh-render2082, ssh2088 and ssh2090. Before and after input manifests matched. Earlier development runs are separate from this comparison. The first draft of a removed routing test incorrectly supplied tools to an answer-only request and failed before the fixture was corrected. No protocol-specific routing or model instructions remain from that experiment.

# Opening session usage across clients

On December 16, 2026 the existing Vue workspace on Apple Silicon had a saved CantorServe session ending in run `67c8680f588843e79e04cfe32199fa0a`. Its 72 turns included 20 failures and six cancellations. The following checks inspect historical evidence without replaying those requests.

## Reproduce the UI check

1. Select the same conversation in Edge and the installed external VS Code extension. Start with an empty draft, Activity selected in Edge and Session metrics collapsed in the editor.
2. Type `/usa`. Confirm that the suggestion describes session usage, token counts and timing. Press Tab. The composer should contain `/usage` and expose Open. The panel should still be unchanged.
3. Click Open. Check the selected Metrics tab and the expanded editor section. Return to Activity in Edge and keep the editor section open.
4. Type `/met`. Select the option by pointer in Edge and Enter in VS Code. Confirm that both composers contain `/metrics`. Press Enter again. The browser should return to Metrics and the editor section should remain open.

Both clients passed these steps. They showed 109 requests, 18 retries, at least 380,956 input tokens and 14,535 output tokens, and at least 395,491 total tokens. Cache hit rate was 0.0% for 105 of 109 requests. Four missing receipts prevent a claim of zero cache across every request. The displayed model time was at least 128m 41.7s and turn time was 140m 31.7s.

Before and after the UI checks, the database had 76,260 events, 1,074 runs and 547 operations. The [CLI verifier](../../Tools/check-session-usage.mjs) independently matched all 72 turns and 109 requests. This comparison preceded the managed preview restart.

## Build evidence

- Trial 1117 reproduced the missing editor suggestion. Trial 1119 caught a stale menu count. Trial 1120 passed all 227 renderer checks with the full expected menu asserted.
- Trial 1121 passed all 1,001 browser and extension checks. Trial 1122 verified 25 installed entries from the isolated darwin-arm64 VSIX 0.1.105, SHA-256 `b71b45aa6fe45449fecdd45e2ce0bf07f5f1bb368f8441defab46b16ba7ee284`. Trial 1123 used this installation. The extension host exited cleanly after manual quit. The outer launcher returned 1.
- The prior CLI advertised only `metrics` in the session menu and handled only `/usage` in chat. Trial 1124 passed 16 selected native checks including identical piped replies for both commands.
- Trial 1125 repeated all 1,001 checks with the rebuilt native binary. POSIX model persistence, isolation, conflict, reset and redaction passed. Trial 1126 deployed SHA-256 `6fa6411c633ecae8e9b02a2ddc2735d2513361ee6f3555331b07a794299620ae` and restored the benchmark preview. The deployment added two preview management runs and one operation.
- After restart, [session command discovery](../native-interactive-cli.md#read-session-usage-without-replaying-chat) returned both aliases as available local views. Piped `/metrics` matched the schema-checked usage JSON and the human report matched the counts. A fresh Edge load showed the same 13,498 tokens and three expandable requests for turn 72.

These checks cover saved-session inspection on one Mac. They do not qualify other operating systems or prove live model execution.

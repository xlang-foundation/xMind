# Isolating observer failures from user actions

## Why this matters

Loss of the event stream does not say whether a settings save, approval, plan submission or other action succeeded. During the first live trial, the sidebar briefly displayed a second connection warning in the general status area. Both clients had sent a general action error in addition to the stream notice. That error can release unrelated controls. The hosts now send observation state through the dedicated channel alone. When inspecting history, the notice belongs to the link to the active turn. It disappears on recovery or a change of active run.

## Mac reproduction

Use an idle benchmark server, the [isolated external extension setup](20261215-installed-external-vsix.md) and the [stream loss driver](../../Tools/vscode-stream-loss.cjs) with `XMIND_TEST_STREAM_MODE=silent`. Pin the same session in external Edge and the isolated installed extension. The driver withholds four successful event response bodies for that editor client only. Keep the browser and local service unchanged. Use Default permissions and CantorServe. Check the editor's fault records against run IDs, local times and the actual journal. Compare Edge and VS Code usage and verify both return to Send. Only the editor observation fault is injected.

### Baseline on 0.1.106

> Read packages/reactivity/__tests__/computedReattach.spec.ts. Which lines stop the effect and check the dependency count? In two sentences, distinguish what the test measures from what it cannot prove about the remaining link. No edits or commands.

Trial 1148 selected `6a23b7642bc8488fb2824714bac06327`. Four reads timed out after 5,001, 5,001, 5,000 and 5,001 ms. The editor first showed reconnecting, then saved progress, then the completed answer. The effect stop and count check were on lines 30 and 35. Both clients reported 3,847 input and 112 output tokens with zero cached tokens. The input manifest matched before and after. An initial launch check rejected an obsolete binary hash before opening the editor. The retry verified the installed build against trial 1146.

### Regression tests

Trial 1149 reproduced generic error dispatch in four cases. Trial 1150 exposed a cross-realm test object comparison. Trial 1151 passed all nine focused checks, including background activity, a pending settings control, reauthentication and malformed cursor rejection. Trial 1152 passed 1,007 extension and browser tests with matching input inventories. Trial 1153 verified all 25 entries in the isolated Apple Silicon extension install, version 0.1.107, VSIX SHA-256 `1d9b366ddd6e1d3810ad653bce1e9993804a38806f594a96d33d4b813100ab0f`.

### Repeat on 0.1.107

> Read packages/reactivity/__tests__/computedReattach.spec.ts. Across all loop iterations, how many effect registrations, stops and callback invocations does this test expect? Give the arithmetic briefly. No edits or commands.

Trial 1154 selected `5e099beb76e24c2cbb40c5033542fdc4`. During reconnection, type a draft into the otherwise empty isolated editor and leave it unsent. The four reads timed out after 5,000, 5,001, 5,001 and 5,001 ms. A single fallback warning was visible in the editor. The draft remained intact when Queue changed back to Send. Clear only the test draft. Both clients reported 3,889 input and 154 output tokens, 0 cached, 4,043 total in 77.3 seconds.

The source showed four iterations at line 12, registration at 16, two expected calls per iteration at 21 and 25, and stop at 30. The saved answer matched 4 registrations, 4 stops and 8 calls. The file read at 76809–76810 matched the local SHA-256. The journal showed a single model call starting at 76812, one assistant message, completion at 76905, no operations and no queued input. The CLI check counted 77 turns and 115 requests. The source, installed extension and runtime inventory matched before and after, with manifest SHA-256 `5b4a0e494eee127ba8b2917db8f843eb4602f2ab3c77c1df9a388fd8fe76f930`. The Vue workspace inventory also matched.

Both isolated extension hosts exited with code 0. The outer launchers returned 1 on manual quit. The Settings lock was tested in the renderer. The desktop trial exercised a draft. This covers editor observation failure on macOS with a reachable backend. Loss of the backend itself is a separate scenario.

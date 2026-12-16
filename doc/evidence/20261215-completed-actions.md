# Completed replies and recorded operations · 15 December 2026

## Why this matters

The [assisted C++ repair](20261215-workspace-retry.md) changed a makefile and ran the suite, then the model opened its reply with “No edit needed.” A selected completed reply now shows the operation records even when the reply disagrees. Its text and token accounting stay intact. Reviews use the saved operation IDs and open Activity. They cannot approve, submit or replay an operation.

## Reproduce in external Edge on macOS arm64

Use the existing Vue benchmark session `3d0573ef8d9175829290c10f45999d73` with the [recorded prompts and starting conditions](20261215-workspace-retry.md). This is read-only replay of saved CantorServe work. No new model calls are needed.

1. Reload, select completed `71eb0a4963d04c6cafedc459d3356d27` under Run details and let its operation list load. Above the original reply, check for “Edited intervals.mk” and “Command · exit 0”. The usage receipt should still show 20,763 input, 1,640 output and zero cache.
2. Review the edit. Check that focus reaches operation `33f8001fa616e899b134b20c25a199b1` and that line 4 shows one line replaced, with both complete snapshots available.
3. Review the command. Check for operation `c61838d64ae5d08c95d0ad6e4edf2f5c`, the existing benchmark directory and the exact argument vector `["/usr/bin/make","-f","intervals.mk","check"]`.
4. Switch to cancelled `a95652131b9f45288d46b3d533ba308e`. The old links must disappear immediately. Its denied proposal is still visible in Activity. Return to the completed turn and check both links reappear.
5. Compare the original run's last event and operation count before and after. Expect event 45158, two operations and no new execution.

## Regression checks

The initial renderer tests failed for transcript-first and operations-first delivery. After the first implementation, Edge showed a stale panel between the native selection change and the next server refresh. Both tests reproduced this by dispatching the picker event before the server message. They also verify that duplicate or cross-session metrics cannot own a panel, failed command exit 7 is shown despite a success claim, and a detached button cannot dispatch an action.

Use the [editor and browser suite commands](20261215-workspace-retry.md) with the same dependencies. For focused checks use

```sh
node --test --test-name-pattern='completed reply links|failed run shows only' extensions/vscode/tests/renderer.test.js
```

Working build ui-507 passed 685 editor and 244 browser tests. Staged renderer, CSS and test files in the existing source mirror passed 679 editor and 243 browser tests (staged-view-508). Neither run skipped tests. The installed VS Code extension and the other operating systems still require qualification. Only operations loaded for the selected run appear. The panel makes no claims about work outside those receipts.

## Observed on restart 509

All five replay steps passed. Immediately after selecting the cancelled run, Edge returned zero matching edit and command buttons. On switching back, the focused sections identified the exact operation IDs above. The saved run still ended at event 45158 with just the original two successful operations. The historical “No edit needed” text was preserved.

| Deployed component | SHA-256 |
| --- | --- |
| Mac native runtime | `c8b41dfa52dff0c7d070ffa9edb8061d17861e99ef22de178727d4dfb6c23bcf` |
| Integrated chat.js | `a7806ec36c97468263b1d916fed04abd1355d30f92517f57fd01a2969bf2a5ac` |
| Browser chat.css | `0ef26513cafe593c72aa9a932577f39441c27e7a57eb09d92969caf952296d93` |

The deployment retained the existing browser stylesheet and added the completed-action rules. The integrated checkout contains local changes beyond the staged files. The build is a development deployment.

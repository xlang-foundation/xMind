# Editor recovery and background observation on macOS

In the existing vue-benchmark, attach the [isolated development host](20261215-vscode-mac.md) and external Microsoft Edge to session `4359707cf1123cf6be73a58f3239e8af` on the same local backend. The host used temporary in-memory secrets and disabled Workspace Trust only in the isolated test profile. Both manual window closures returned 1 from the waiting bootstrap. The two extension hosts logged exit 0. Normal profiles were unchanged.

## Checks with CantorServe

1. Inspect the [completed CLI edit](20261215-live-lost-receipt.md) in VS Code. The editor displayed “Incomplete reply skipped” with the explanation that xMind retried without executing that reply. The total was 14,529 tokens. Start a turn in Edge while the editor displays this history. The editor retained the selected turn and offered Show active turn. Type a draft and click the shortcut. The draft survived and the old retry message disappeared. Clear the test draft.
2. Before the timing fix, the same run `c77c399ee9794a36a9db895332e12d21` showed 50 seconds of silence in Edge and 37 in VS Code. Replaying observations reset the editor clock. The host now remembers the latest sequence and local observation time for up to 32 runs per client, including a subscribed background root. No message content is retained by that cache. The timer is local to the connection. It cannot establish when a disconnected client would have received an event.
3. Reload the extension host and repeat from Edge. For run `f62e89b3fe8849c9beb9cfa0019448fc`, VS Code and Edge showed 30 seconds elapsed and 28 and 29 seconds of silence respectively. After reselecting the earlier CLI edit and returning again, silence was 41 and 43 seconds. The previous notice appeared only on the relevant historical run. Both clients completed with 4,153 input, 151 output, zero cached and 4,304 total tokens in 79.9 seconds.

## Verification of the model response

The first coverage review identified the mixed-case and padded tests but incorrectly recommended false for LEU in Tony Leung. A whole-word-only implementation passed all five current cases. Independently running the real module returned true for LEU. In the next turn, request a source read and a corrected assertion without editing. Both clients showed the following checks, and both passed when executed with Node in the benchmark.

```js
import assert from 'node:assert/strict';
import {matchesName} from './cinema/名字 filter.mjs';
assert.equal(matchesName('Tony Leung', ' LEE '), false);
assert.equal(matchesName('Tony Leung', ' LEU '), true);
```

The module and generated suite retained their previous hashes. The new assertions were evaluated independently and remain outside the five-test file. A model answer still needs independent verification.

## Focused regressions

Local editor-recovery-red captured the missing notice and discarded timeout evidence for canonical CLI IDs. Editor-age-red reproduced the absent timestamp on return from history. The [nine client suites](20261215-send-ownership.md#focused-checks) passed 675 checks with matching inventories in editor-recovery-2. Seven targeted checks and then 289 renderer and extension host tests passed with the four staged JS files and local dependencies in editor-recovery-index1 and editor-recovery-index2. Timeout mapping used synthetic provider events. The live checks cover recovery display and timing on this Mac only.

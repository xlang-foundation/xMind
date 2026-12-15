# Recovering an unapproved command after backend loss

The Mac arm64 backend failed the interrupted turn, cancelled its pending command and rejected the old approval. A new request in the same session required a separate review. The shared chat renderer now explains the interruption and directs the user to check earlier results in Activity.

## Reproduction

Use the configured development build, the [relocated modules](20261215-macos-package.md) and existing Vue benchmark. The benchmark must have the Node serve package installed. Run from the repository root. The test creates a temporary SQLite database and private key in the build directory. It kills only its own backend. It uses a placeholder profile at fixture.invalid for a local slash command and never requests inference.

```sh
set -eu
root="$PWD"
d="$root/.agentflow/macos-web-capability"
node --test views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js
node views/browser/build.mjs "$d/ui"
cd "$d"
node "$root/Tools/check-approval-restart.mjs" "$d/Native/xmind" "$d/Portable xMind" "$d/ui" "$d/vue-benchmark"
```

Append `--hold` to open the printed localhost URL in Edge before the second submission. Open Activity and expand Tools and changes. Verify the command and cancellation. Close the temporary tab and press Enter in the terminal to finish.

## Evidence on December 15

* The original harness lacked the required private key file and then treated pretty-printed JSON as JSONL. Local approval-restart-1 and -2 retain both failures. The corrected harness passed in -3.
* In approval-restart-4 Edge showed the interrupted turn, the new restart explanation and cancelled operation `05fda1c49e18610834c0ba82abe981c8` after the new backend acquired the database. The tested chat.js SHA-256 was `20686b0fa620b813d62e8bc7d3a413c21c0358a11e5c0035991d499f71b447d1`.
* The expanded approval-restart-5 test killed its backend at sequence 4 and resumed over a new authenticated connection. The CLI returned operation.cancelled then run.failed. Replay preserved the same session, request, run and event sequences. The old token, review and decision were rejected. The next explicit request for identical arguments received new run, operation and review IDs. The previous approval digest could not authorize it. Denial returned run.cancelled. TCP probes received connection refused before interruption, after recovery and after denial.
* Before and after inventory SHA-256 matched at `5dcdb4a8ca719d0ea0b7237de09bf412c7400907983cab54e4f56b968ca4737e`. The executable SHA-256 was `fe3a1947424ca78ecc3640e7eab24278dc789e4fcc3e56e89416cd08ad6828b4`. The renderer and layout suites passed 189 tests with matching restart-render-1 inventories. These results include pending local source changes.

This covers loss while awaiting approval. An operation already executing can have uncertain effects and needs separate reconciliation tests. Linux and Windows remain unqualified. The existing primary server remained online with its cached UI assets during the test.

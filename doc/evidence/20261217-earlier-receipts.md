# Delayed results in Activity history

On macOS, the regression test initially left an archived make command at “Ran” after CTest reported one failure in two tests. Earlier rows now use the same operation checks as recent rows. Updating a visible row preserves its expanded state and keyboard focus.

## Reproduce in Edge

With XMIND_BROWSER_TEST_ASSETS pointing to the staged UI, run
`node views/browser/tests/reconnect-edge.mjs --long-activity --late-activity`.
Open the printed URL, choose Activity, expand Finished, then Earlier activity and make.
Press Enter in the fixture terminal to deliver event 257.

In Edge the 128-action stream showed 100 recent and 28 earlier entries. Both counts of failures changed from one to two. The focused make summary changed from Ran to Failed. The open details changed to failed and retained exit code 0 and elapsed time 230 ms. This simulated an operation failure after process exit. No model call or real build was involved.

## Automated coverage

`node --test views/browser/tests/layout.test.cjs` passed 42 tests including delayed CTest evidence, timeout reconciliation, mismatched operation and run IDs, duplicate completion, private output suppression and switching runs.
With the local native fixture configured, `node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs` passed 1,085 tests with zero skips. The live local server on port 52337 served layout.js with SHA-256 `41e8fe6ad5fb14a33406dd9efac01a6667d21b58f759c2b09fee8f7ea02c13ff`.

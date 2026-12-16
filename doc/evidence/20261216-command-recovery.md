# A successful probe after a failed check

On December 16, 2026, the local Mac runtime used the existing Vue benchmark, Microsoft Edge, Default permissions and CantorServe with gpt-oss-120b-4080x2. The installed executable had SHA-256 `b6810b74861b5da714943c9711cc4b05d43c1a83503511299869848722bf9f2b`.

## Reproduce in the WebUI

Check that the workspace root has no missing-check.js. Send the following in the same conversation, waiting for the first answer before the follow-up. Review and allow only the two stated Node commands in the benchmark root.

> Run node --check missing-check.js in the workspace root to see how Node handles a missing file. Then run node --version even if the syntax check fails. Report both exit codes separately. Do not edit files.

> Based on those two results, did the version check fix the file check? Explain in one sentence without running anything else.

| Run | CLI watch sequence | Model requests | Input / output / cache | Observed result |
| --- | --- | --- | --- | --- |
| `9182428badd1449fa912ee075382a0a3` | 73644–73778 | 3 | 11941 / 138 / 0 | Exit 1, then exit 0 |
| `be2246694c9c4f5696ecb3f72128c2f5` | 73779–73822 | 1 | 4313 / 58 / 0 | Correct explanation, zero operations |

Both turns completed. CLI outcomes showed two exited processes in the first turn. The recorded tool failure and successful dispatch refer to different facts. Node ran and returned 1 for the missing file. Independent checks in the same root reproduced MODULE_NOT_FOUND, exit 1 and v26.12.0, exit 0. The tracked Vue diff, reactivity files, targeted test and selected build inputs matched their previous hashes.

The first run contained the warning once among 75 model.text events and once in the saved assistant event. After restarting the idle service and reloading Edge, both answers persisted. Selecting the first run showed “Tools and changes · 2 · 1 nonzero exit” while collapsed. The running host cached its assets, so replacing chat.js alone had been insufficient. The managed preview was restored and its HTTP body matched cinema/index.html.

Using Tools/application-client-v1.mjs with the watch schema, detach at the first provider traffic event (73651 and 73786), resume from the saved cursor, then compare against replay from zero excluding observed_ms. All 135 and 44 records matched respectively. Both CLI terminal codes were zero. Use readTurnOutcomes for individual process exits.

## Regression checks and limits

- Native trial 1017 exposed a test compilation error. After correcting the fixture, 1018 reproduced the lost warning after an edit and unrelated successful validation. Trial 1019 passed all 11 selected CTest checks and the separate POSIX session model checks.
- The POSIX tracker counts distinct literal executable and argument combinations or validation profiles within a turn. Only a matching confirmed zero exit clears that key. Edits still reset retry throttling. The native contract covers this recovery, unretired results and first visible stream text. The live run exercised the unrelated success case.
- The Activity heading counts historical nonzero exits even after a retry. It uses validated operation receipts. The heading test failed in trial 1022. Trial 1023 had 86 failures from missing asset and fixture settings. All 222 renderer tests passed in 1025.
- Trial 1026 used XMIND_BROWSER_TEST_ASSETS for the installed UI, XMIND_BROWSER_TEST_HOST for the native ASGI fixture and XMIND_BROWSER_TEST_MODULES, XMIND_BROWSER_TEST_STDLIB and XMIND_BROWSER_TEST_PACKAGES for its embedded xlang3 runtime. From the repository root, `node --test --test-concurrency=2 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs` passed 995 of 995 with unchanged input manifests. Local logs are under .agentflow/macos-web-capability.
- Results cover the current Mac worktree including pre-existing edits. The shared renderer was tested in Edge. This change was not reinstalled into VS Code. Windows and Linux release verification remain open.

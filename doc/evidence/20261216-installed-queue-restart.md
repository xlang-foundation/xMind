# Installed sidebar restart with queued CLI work

## Scope and failed attempts

Use the [existing isolated Apple Silicon installation](20261216-vue-editor-handoff.md), Vue workspace, session 5be50cb0bab39c6f64bc9974b37dd05e and [earlier Vue command](20261216-edge-host-attach.md) c9a4781e6ce84452aa2a158eaa14bf05. The integrated development build includes local browser, renderer and native changes. Code executable SHA-256 was 81244953f2f66b4baabf8701231bb1b4cc11ddabf8566053648c78663a563f83. The local xMind executable remained b0551a34f89a5214125829feaf0691239ba31d789542add1694d8f303165e106.

- Trials 1466–1467 upgraded the test extension from 0.1.110 to 0.1.111. The sidebar showed the explicit permission denial, two 9,097-token turn request rows matching Edge and the 4,896 and 4,937 token follow-ups. Select the earlier Vue command. The observer recorded the selection. Closing the interactive test window returned 1 from the launcher.
- Trial 1468 opened the newest conversation instead. A VS Code extension test host uses temporary workspace state. No workspace state database existed. Closed this mismatched test host without selecting the expected conversation. The model calls remained intact.
- Trial 1469 used the same isolated profile with ordinary workspace storage and an in-memory credential store. Select the conversation and earlier Vue command, then quit. The workspace record persisted the expected session, run and inspection flag.
- Trial 1470 exposed a real startup race. The restored view requested authentication while the driver supplied the credential. Cancelling the stale prompt left the view disconnected. Open Workspace recovered it manually. The installed sidebar and Edge retained the Vue command during the handoff, but automatic bootstrap failed.
- Trial 1471 reproduced the missing cancellation in the host test. Trial 1472 cancelled the prompt but the test asserted storage after the fixture replaced it. Capture the actual credential passed to attach instead. Trial 1473 passed all 1,023 serial extension and browser tests in 49.65 seconds including ordinary user cancellation. Source and dependency hashes matched before and after.

## Reproduction

Package with node extensions/vscode/scripts/package-external.mjs darwin-arm64 OUTPUT VERSION. Use the isolated profile and extension directories from the earlier install procedure. Keep the old VSIX. Trial 1474 listed only agentflow-local.agentflow@0.1.112. Each package matched 25 installed payload files and the mapped .vsixmanifest after excluding package.json installer metadata.

| Version | VSIX SHA-256 |
| --- | --- |
| 0.1.111 | 854491e1a2a3b814a330caee2254fb7e24118012aa247e4f35e2df2c34c03155 |
| 0.1.112 | 3a340d2dc22f27c0709c13ec028562c51d1602ffe3fc113e0d858639d1039749 |

Use a separate driver extension as extensionDevelopmentPath in the isolated profile. Its activation calls the exported run function of [the selection observer](../../Tools/vscode-observe-selection.cjs). Omit extensionTestsPath to retain workspace state. Set --use-inmemory-secretstorage and --disable-workspace-trust in this test profile only. Use a private FIFO for XMIND_UI_TOKEN_PIPE, plus XMIND_UI_BACKEND_ORIGIN, XMIND_UI_INSTALLED_PATH, XMIND_UI_READY_FILE and XMIND_TEST_SESSION as in [the earlier handoff](20261216-installed-handoff.md). Supply the earlier run as XMIND_TEST_EXPECT_COMPLETED_RUN and the second queue ID as XMIND_TEST_EXPECT_QUEUE. No credential belongs in the driver, evidence or launch arguments.

Trial 1475 enqueued these two prompts once via CLI before reopening Code. The test delayed the private token writer by two seconds.

1. review_interval_1475 — From history, which Vue test file did we run most recently? Give just its workspace relative path. Do not use tools.
2. review_follow_1475 — From history, what exact output did the successful intervals_test print? Reply with the output only. Do not use tools.

The installed sidebar opened automatically with the correct workspace, earlier selected command and one queued prompt. Edge showed the same queue and selection. No manual reconnect or token entry was needed.

The observer saw the second queue ID move from queued to claimed after 48 seconds. The next completed root observation and another 6.5 seconds of observation showed the earlier command retained. Both clients showed Send after completion. Input hashes matched on exit. Runs 15e79f0a123b44f05b703767d1a44063 and d7f6bba55a950b0c0a138a1917fd8cc2 exposed two separate issues. The first saved the exact path but Markdown hid the underscores around tests. The second stored only PASS and whitespace instead of the full PASS 1006 interval checks. Both clients displayed PASS. This verifies reconnect and selection, not reliable historical recall, credential persistence, default workspace trust, signed packaging or other platforms.

## Corrected path rendering

Trial 1476 reproduced lost path characters in the streamed renderer, including Windows backslashes. Trial 1477 passed the focused tests with literal double-underscore components, ordinary bold and code spans. Trial 1478 passed all 1,024 serial client tests with unchanged input inventories. Trial 1480 upgraded the isolated installation to 0.1.113 (VSIX SHA-256 ac2ae4dd63ded9749322f5fecb83fa2dfd268f944e29595c0a7ef2b76002f4fb). Its 26 installed entries including the manifest matched. The restored sidebar showed packages/shared/__tests__/normalizeProp.spec.ts verbatim. After closing Code, trial 1479 verified POSIX session persistence, restarted the idle owner, restored the preview and verified served assets. Reloading external Edge showed the same literal path, 2,966 total tokens, Send enabled and c9a4781e6ce84452aa2a158eaa14bf05 selected. No new model submission or saved response edit was needed.

## Historical command output after a padded answer

The original run d7f6bba55a950b0c0a138a1917fd8cc2 recorded a normal stop after PASS, 27 U+00A0 spaces and four newlines. The receipt at message 3376 retained the complete stdout line. The text adapter now excludes previously padded answer fragments from its answer-only projection without modifying history. New fragments take the existing single repair path. The heuristic covers whitespace containing nonbreaking spaces and a single token of at most 32 bytes followed by at least 16 nonbreaking spaces in the trailing whitespace. It cannot detect arbitrary incorrect short answers.

Trial 1481 passed 13 serial native tests including the recorded pattern, whitespace-only content, literal text preservation, the repair limit and unchanged stored history. Trial 1482 passed all 1,024 serial client tests. Trial 1483 passed POSIX session checks, backed up the prior executable and deployed Mac SHA-256 d0e8c030a900174daa66aa8bff6cfc14c06a0f8c120f004f639b62314919837f. Source inventories and binary checks matched.

Trial 1484 repeated the exact second question from 1475 through Edge in the same session with CantorServe. The CLI attached read-only to dd2293dfcf444c2084e3893106631f10. The answer PASS 1006 interval checks at event 89439 matched the stored stdout after stripping line endings. Edge showed Send and completion at 55.58 seconds. One request used 3,047 input and 33 output tokens with zero reported cache. There was no tool action and no live retry. The forced repair path was verified in the contract test only. This replay does not isolate the effect of model variability.

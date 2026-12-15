# Recovering a submitted turn before queue routing

On macOS ARM64, a tracked Send could commit, lose its HTTP response, and still be active when the user tried again. The inbox guard rejected the duplicate but left the user unable to follow the saved ID while the session was busy. Both clients now check the existing receipt before choosing a queue, graph or new submission. The lookup only observes. When confirmed, the client acknowledges the draft and selects the saved run using session history.

## Controlled faults

From xMind, with installed dependencies and local browser assets, run

```sh
d=.agentflow/macos-web-capability
export XMIND_BROWSER_TEST_ASSETS="$PWD/$d/ui"
node --test extensions/vscode/tests/client.test.js extensions/vscode/tests/extension-host.test.js views/browser/tests/controller.test.cjs views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js views/browser/tests/classic-script.test.cjs views/browser/tests/connection.test.cjs
```

- The browser controller test loses a committed response, receives a temporary 404 and retries through a fresh client with a busy session and a different graph selected. It sees one POST, three status GETs, one accepted ticket and no extra local user message.
- The client tests cover connection loss on loopback, missing and foreign results, attachment checks, a changed workspace revision and an absent receipt. An unresolved receipt must keep the draft and block queue routing.
- The VS Code host harness starts on an older completed run. Recovering a saved receipt selects the running turn without creating an inbox item or another run.

## Live Edge reload

Use the existing Vue benchmark and Edge session 4359707cf1123cf6be73a58f3239e8af with CantorServe gpt-oss-120b-4080x2 and Default access. Stop 24d7d0d4f6f847a79b78efddf4db7617 ended the managed site before the idle runtime refresh. Approved restart 3ccad5541f1e40c997bae913c5d02ba1 restored 1,593 entries and the served stars.json matched disk.

> Search packages/reactivity/src for the literal text `toReadonly(`. Which file contains those calls and on what lines? Count matching lines, then explain why the counts of lines and calls differ. No edits or commands.

Submit once and reload Edge after Stop appears. On run 8526dd6b04294d28b275bf201cacf3e5 the restored Activity showed two matches in 13 files in 6 ms and elapsed time of 7 seconds. Events 30113–30114 recorded one search. A separate `rg -nF 'toReadonly(' packages/reactivity/src` showed arrayInstrumentations.ts lines 32 and 47. Line 47 contains two calls. The occurrence count from `rg -oF 'toReadonly(' packages/reactivity/src | wc -l` was three.

Edge correctly identified the file, both lines and the three calls. One request took 100.4 seconds with 4,227 input, 306 output, 0 cached and 4,533 total tokens. An authenticated CLI observer using `watch RUN_ID --after 0 --jsonl --stop-on-input --diagnostics` exited 0 at 30270. The session had 111 runs before completion and after. The [Vue fingerprint](20261215-native-source-search.md) stayed unchanged at `e9eec70172f286b83c2604a04818bd0f26138dd74bcb59193c3ab9a6f7551f9b`.

## Scope and inventories

The seven test files passed twice with 634 tests, no failures or skips, before and after updating the served assets. The local working tree includes earlier changes. Each inventory matched across its own run. The staged client, browser and extension scripts also passed Node syntax checks.

| SHA-256 input | Digest |
| --- | --- |
| send-observe1 client, dependencies and previous assets | 9a0047b73957bb2062fdf85ae494dd4503aad444d19864f7152ada71a96e0659 |
| send-observe2 client, dependencies and deployed assets | a39445a0c07191a57a12af91c31ee01802ad19f6afdd9116c1c176f3534cea2e |
| Deployed client.js | d0b174ba7550927a3a4b54b5409dfb4101b8fe1090c66ff2d8f8557a37d5f441 |
| Deployed browser.js | eade51bef6047eea5a0693691f28bc8988ef21b60267b76da50ea8fdc43e13bd |

The live Edge reload followed admission. The dropped admission response was exercised in controlled tests. The recovery lookup covers tracked direct turns with an existing local receipt. Browser session storage is tab-scoped. A new tab without the receipt, graph and command admissions, a packaged VS Code session, Linux and Windows remain outside this check.

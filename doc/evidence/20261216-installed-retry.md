# Saved receipts in the installed Mac extension

## Scope

The 0.1.100 external client was staged from the integrated checkout at 40b29ee9 on Apple Silicon, including local changes to the shared renderer and CSS. Installation used the existing isolated editor profile, extensions directory and Vue benchmark. The normal editor profile was not used. This is an unsigned local test package. The native server remained at SHA-256 `c760a56631046bbfa359d1d064aea3bab2eba32505a1dec68ce861183070c4f8`.

## Reproduction

1. Follow the [isolated install procedure](20261215-installed-queue-cancel.md) with 0.1.100 in place of 0.1.97. Retain 0.1.99 as the rollback package. Use the installed external extension, the private one-use pipe and the existing selection observer with session `b8d6a38da0763af4c6f0df71a9082fe1`. Only the extension test host uses temporary secret storage and disabled workspace trust.
2. Select the conversation beginning “In Vue packages/reactivity/src/ref.ts, refactor toValue”. Expand the [failed turn 30](20261216-retry-details.md) in the transcript and Session metrics. Refresh history. Both installed views showed Empty reply and JSON retry on the first request and Incomplete reply on the second. Counts remained 3,953 and 3,985 input tokens with 7,938 input, 79 output, zero cache and 8,017 total. The panel showed 14 failed turns and seven retries. The last selected run on opening this conversation was `be313fa27746454d9df55715d761b641`.
3. Select the completed run `4f575d3c6931466da5b8d9318e8eea92`. Its answer showed one failed command and 461 passed and one failed of 462. Review opened the original operation `84ee0fdadefbf9dbc85516da23fc1a6b` with exit 1, matching [Edge and the CLI](20261215-runner-counts.md). The installed client's status observer recorded both selections. The test host was closed. The private pipe and temporary driver manifest were absent afterward. The benchmark inventory matched all 14,967 earlier hashes. The selected session still ended at event 61712.
4. With the isolated host closed, use the same VS Code CLI paths for all commands below. Set CODE to the test profile's VS Code launcher and D to the existing capability directory. The rollback archive hash is in [the earlier check](20261215-installed-edit-replay.md).

```sh
test_code() {
  "$CODE" --user-data-dir "$D/editor-profile" --extensions-dir "$D/editor-extensions" "$@"
}
test_code --install-extension "$D/xmind-0.1.99-darwin-arm64.vsix" --force
test_code --list-extensions --show-versions
test_code --install-extension "$D/xmind-0.1.100-darwin-arm64.vsix" --force
test_code --list-extensions --show-versions
test_code --uninstall-extension agentflow-local.agentflow
test_code --list-extensions --show-versions
test_code --install-extension "$D/xmind-0.1.100-darwin-arm64.vsix" --force
```

The CLI list and isolated registry agreed after rollback, upgrade, uninstall and reinstall. Verify the 24 installed files against the archive after each install, excluding installer-added __metadata in package.json. After each install in step 4, use the installed client.js BackendClient with the same local server, then SessionHistoryPager with limit 1,000. Select the session, refresh, and hash JSON.stringify([snapshot.history,snapshot.turnMetrics]). All three reads gave 88 messages, 32 turns, seven retries and SHA-256 `5b7fbda401c09f14fdc589a982072490aac511a8073d95d11753689d2da5face`. These are installed module checks. Only the initial 0.1.100 sidebar was checked through accessibility. No new model request was needed.

## External client archive comparison

Build with `node extensions/vscode/scripts/package-external.mjs TARGET NEW_OUTPUT.vsix 0.1.100`. Check that the VSIX manifest names the target. Compute clientSha256 by sorting the extension/ filenames, then hashing each UTF-8 name, a zero byte and the 32-byte SHA-256 of its uncompressed contents into a single SHA-256. This excludes ZIP metadata and the platform manifest. Compare sha256 separately to identify the exact installed archive.

| Target | SHA-256 of original archive |
| --- | --- |
| darwin-arm64 | 2b83e973c37d87434afff092c5c16fd7417ee90a4a795117f15f6950c2beed1e |
| darwin-x64 | 38f5d067b3dc14ee28d12a427ca565274c0f89093ead9136c85d0fb54e848bec |
| linux-arm64 | 8e413db08136eaa87344f03496f82c928bbf9a9d749af90ceddbfdc5142483b1 |
| linux-x64 | 9793dfb6c34841692b9ca641a57d6c851225de9f2ffc5198d8620318eb4661e8 |

The original four archives shared clientSha256 `caee34f7cfd3a25645209d3146c549aafbcf7d4b71d5d3b9d736c33cce2edf61`. All 14,931 packaging inputs matched. The regression test initially failed because the packager did not report this digest. With the new field, the five external packaging tests passed and a fresh darwin-arm64 build reproduced this client digest. Its archive hash differed, and all 24 files still matched the installed version. The combined browser and editor source suites passed 983/983 in 50.94 seconds with 15,946 inputs unchanged, using the [previous fixture command](20261216-retry-details.md#test-scope).

This covers the external package on VS Code 1.151.0 arm64 and cross-packaging only. It does not verify runtime behavior on Intel Macs or Linux, the separate managed Windows package, a signed distribution or native runtime rollback.

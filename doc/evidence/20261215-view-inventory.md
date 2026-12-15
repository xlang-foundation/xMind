# Reproducing browser and editor checks from Git

On macOS arm64, the isolated workflow expected 73 view files, 546 extension tests and 189 browser controller tests. The staged source contained 75 files and 619 and 215 tests respectively. The [reviewed list](../../Tools/view-contract-inventory.mjs) now pins file names and suite sizes. The workflow requests TAP explicitly and checks a single complete summary for each suite. A missing, renamed or extra tracked input requires review.

## Failures preserved

The first Git archive run had two packaging failures because the temporary dependency symlink failed the canonical-path check. A local copy of the same installed dependencies resolved both. The browser queue test failed before sending because jsdom lacked Web Crypto. The updated fixture uses Node's Web Crypto, stores the workspace identity, drops the first saved acknowledgement and checks that the UI recovers from one write. Cancelling and sending the same text again requires a fresh ID. The follow-up must become claimed.

## Local reproduction

Use the root of a clean source snapshot with installed locked editor dependencies. Generate the assets with `node views/browser/build.mjs "$XMIND_BROWSER_TEST_ASSETS"`. Set the host and portable runtime as in the [native helper check](20261215-mac-asgi-fixture.md). Run the inventory tests from a Git checkout. The remaining commands also work against an exported tree in Bash or Zsh.

```sh
node --test Tools/view-contract-inventory.test.mjs
(cd extensions/vscode && node --test --test-reporter=tap tests/*.test.js)
node --test --test-reporter=tap views/browser/tests/{classic-script,connection,controller,launcher-build,layout,mcp-authorization-routes,responsive-layout,stream-deadline,terminal}.test.cjs
node --test --test-reporter=tap views/browser/tests/{planning-routes,server}.test.cjs
```

The final local run used the staged Git tree `1df382829c08566e44e3bd79c46b1539e7bbce21` before this evidence was added. It exported the view sources and workflow inputs into temporary build storage, copied installed dependencies, generated fresh assets and selected files using the same inventory function as CI. The aggregate SHA-256 of the staged files, assets and dependencies stayed `289aa374ab3614219a26027be0548bed0b0bed9d21d9b27f44ed43ad83662de0` before and after testing. Temporary inputs were removed. The original Git index entries, dependencies, Node, portable runtime and native helper inventory also matched before and after.

| Test group | Passed | Skipped | Failed |
| --- | ---: | ---: | ---: |
| Extension | 619 | 0 | 0 |
| Browser controllers | 215 | 0 | 0 |
| Embedded transport and planning | 39 | 0 | 0 |

Two separate inventory checks passed, including rejection of replaced files, reduced totals and duplicate summaries. The parser also rejected the original failed logs and accepted both corrected logs. The earlier 883-test working tree included ten more uncommitted cases. This snapshot used Node 26.12.0 and the existing local embedded xlang3 helper. No clean native rebuild, live inference or hosted execution is claimed.

The [workflow](../../.github/workflows/view-contracts.yml) schedules the isolated JS suites on Windows, Linux and macOS using Node 22. Windows retains its existing artifact name. Linux and macOS use separate suffixes. Native transport tests remain in the separate native workflow. The YAML parsed locally. Platform runs and remote artifact verification are outstanding.

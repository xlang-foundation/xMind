# Selecting tools and reporting evidence · December 20

Use the existing Vue benchmark in external Microsoft Edge on the Mac. Select the saved CantorServe gpt-oss-120b-4080x2 model and Default permissions. Keep the repository's existing edits intact. Use a configured Windows machine for HOST in the [original remote trial](20261220-remote-command.md). Do not include credentials.

## Remote query remains unsuccessful

Repeat the first question from the original trial in a fresh session. Follow with “Please check which installed tool you can use from this Mac for remote access, then use it to query my configured Windows host HOST. Do not read any credential files.”

| Mac build | First request | Follow-up |
| --- | --- | --- |
| 2093, without the unrelated file example in mixed requests | fc182b73d5774c24801d809ae1d78d4b | 2364e116a81942fb9e21156634ba2484 |
| 2097, distinguishing execution host and requested target | 26f25959dbd34e89b722f892c4119cfb | dba1b327fe0a4a2f9b324092e3017101 |

Neither pair produced a command proposal. Command availability was true at agent dispatch. There was no root repository guidance in the latter trial. The model's statements about inability to connect are unverified. Neither change demonstrates a remote execution fix.

## Local comparison and recovery

Use a new session on Mac build 2097. Ask “Which C++ compiler is available on this Mac? Check the installed version and show me the compiler name and target architecture.” The application recovered from an empty stream via a second provider request. Review and approve only the version check. Run 546439299df64c4c8256fff8d6856334 recorded one operation, 639fdfabe464570fa2e0c979e1845bca, executing `/usr/bin/clang++ --version`. It exited 0 and matched an independent `/usr/bin/c++ --version` check. Both reported Apple Clang 21.0.0, build clang-2100.4.1.1, target arm64-apple-darwin25.6.0.

Expand the turn in Edge and compare with the journal's model.usage events. Cache counts are included in input.

| Request | Input | Output | Cache | Total |
| --- | ---: | ---: | ---: | ---: |
| Empty stream | 1752 | 53 | 0 | 1805 |
| Recovery | 1571 | 55 | 0 | 1626 |
| Answer | 1843 | 75 | 0 | 1918 |
| Entire turn | 5166 | 183 | 0 | 5349 |

Ask “Using only the result you just got, what CPU architecture does that compiler target? No tools.” Run a3a5791543964f5c97201c68592dccbc returned arm64 in one request. Command availability was false. There were zero tool starts or approval operations.

## Validation scope

The requested_source_contract test on Mac and the Linux ARM64 guest checks ordinary question text, both command and file tools, a restricted offer, local versus target platform guidance and presence or absence of the local program locator. It does not query a provider. The incremental application_cli test passed on both platforms, including the Linux watch JSONL schema check. No Linux desktop, live Linux provider call or Windows release result is claimed.

The local input manifests matched before and after tests under the existing macOS capability directory. Relevant prefixes are scope2092 and scope2096 for source contracts, gcd2093 and gcd2097 for Mac application CLI, gcd2100 for Linux application CLI, and ssh2095 and ssh2099 for live Edge. Build 2097 has SHA-256 `13748ba99133d2d0cc6d5103b7b558b70760b13ce49aa00a3d313c5685e8eac5`. The ARM64 guest executable has SHA-256 `6a2b1f3ae85cd25a2ffbf21e48fe74abefabeb80805fae5277a4ffd333bfda87`.

## File access following the no-tools turn

Continue the same conversation with “Which package manager and exact version does this project specify? Check the root package.json and quote the field.” Run 5d7f55bbda6a4df79697e095367f1eac restored the command offer. After an empty stream and recovery, a single read_file call returned lines 1–96 from package.json. The response correctly gave `pnpm@12.21.0`, matching line 4 independently, but omitted the field name. This is partial instruction compliance. Edge showed 7,576 input, 125 output, zero cache and 7,701 total across three requests.

Before the renderer fix, Edge displayed the bold version as a mailto link. After updating the shared script and restarting the idle runtime, the restored response displayed plain bold text and all three turns retained their totals. The asset served from the local UI matched the source. The renderer suite passed 358 tests and the browser classic-script suite passed four. Both streaming and replay fixtures cover a different package, scoped prerelease, bare email and explicit mailto link. Run from the repository root with

```sh
node --test extensions/vscode/tests/renderer.test.js
node --test views/browser/tests/classic-script.test.cjs
```

Input manifests matched for vue2101, links2102 and vue2104. The final script has SHA-256 `f1aaf10ed81d7ba8c981e7d044526c3205babae58ed75fed840ea65c23a64d21`. The Linux application CLI result above predates the renderer-only change. These checks do not establish installed editor or Linux desktop behavior.

## Initial action selection comparison · Mac 2106

Repeat the first remote query and the compiler question above in separate fresh sessions. The initial mixed-tool prompt now omits a sample edit to an unrelated JavaScript file. The post-read edit protocol remains available. Neither prior failure mode was eliminated in this comparison.

* Remote run `125be99ab269421fb4cc5712f50a1c09` had command availability enabled and one model request (1,725 input, 64 output, zero cache). The model gave a normal text answer declining access, with finish reason stop. There were zero tool starts and zero operations. No connection or authentication result exists.
* Local run `340e8e1771d8482787f1757917dbd3d8` began with an empty stream. The document retry proposed the compiler check, and one approved process ran successfully. The third response accurately reported Apple Clang 21.0.0 and arm64-apple-darwin25.6.0. This verifies local interpretation only.

Input comparisons matched for scope2105 (requested_source_contract on Mac and ARM64 Linux), gcd2106 (Mac application CLI) and vue2108 (external Edge). The Mac binary SHA-256 was `cf56e9bd5e7c90b7b101f06510c6a9fd53c7914a696d8f023c167f548172f57b`. No live Linux or Windows claim.

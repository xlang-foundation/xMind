# Detaching a suspended CLI observer

The [Node host](../../Tools/application-client-v1.mjs) previously relied on
SIGTERM alone. The new [application test](../../Native/tests/application_cli_contract.mjs)
stops its own native watch process with SIGSTOP once a controlled HTTP
peer receives the GET after sequence 11. The caller aborts 100 ms later.
A separate four-second rescue kills a stranded child and fails the test.

Before the fix, Linux ARM64 required rescue and exited with “Host hung
waiting for a stopped observer”. The first Mac test incorrectly required
SIGKILL even though macOS had already terminated the process with SIGTERM.
The corrected test accepts either signal and rejects a rescue on both.

| ARM64 host | Observer exit after fix | Separate silent page test | CLI suite |
| --- | --- | --- | --- |
| Linux VM | SIGKILL after one-second grace | 15,280 ms | Passed |
| macOS | SIGTERM | 15,310 ms | Passed |

The peer accepts only GET requests. After detaching, the client resumed
from 11, committed 12, detached again and resumed from 12. The final
sequence list was 12, 13, 14, 16, 19 with one completion. Both suites
validated JSONL against watch-v1.schema.json. This tests the actual CLI
against controlled responses. It uses no live model. The time bound
covers the local observer process. The host still owns its transaction.

## Reproduction

Use Node 26.12.0, the existing Mac build, the Vue workspace and
the SDK bin path. From the repository root run

```zsh
root=$PWD
(cd "$d" && node "$root/Native/tests/application_cli_contract.mjs" \
  "$build/Native/xmind" "$sdk/modules" "$sdk/lib/python3.14" "" \
  "$d/vue-benchmark" "" "$root/extensions/vscode/node_modules/ajv")
```

The Mac binary SHA-256 was e78a012ddfaa383f806d73bc5bbf26df89ad0264da5c517b012fe8f330120c0b.
For Linux use the [web guest setup](20261219-linux-mac-edge.md) with the
application_cli scenario in Tools/check-linux-web.zsh. This run reused
edge-20261220T021450Z-46938.tests.cpio and journal-20261220T051251Z-82022.vm.
An appended newc archive updated /xmind, both application host modules,
the application CLI test and the watch and session usage schemas.
The resulting cli952.cpio SHA-256 was 6031c0301e4d1f16cfa467c8eced29f2c0d4a38333baab5c59d6619c5d73f29c.
Local logs are cli952before.log, cli952before.serial, cli952.log and cli952.serial.

## Editor checks

The [external package procedure](20261219-linux-x64-editor.md) used
test version 0.1.149. All 18 JavaScript and CSS entries in each package
matched the source or the output of review-asset.cjs. On macOS the
extension-host, provider-profile-controller and renderer Node suites
ran from source. In Linux they ran against the extracted VSIX.
Each passed 535 tests with zero failures or skips. These checks use
simulated editor APIs. They do not qualify a graphical editor install.

| VSIX | SHA-256 |
| --- | --- |
| darwin-arm64 | 3126465f794d7f1fedf820e33a79a44c016c9b826152c204e0c1db896eb6c267 |
| linux-arm64 | 8554140bd991362d0f0334b19f4236f6cf627cb43541ca8eeae29674f494ea63 |

# Relocated macOS arm64 runtime and application CLI

On December 15, 2026, the development package passed an isolated CLI contract and a session handoff to Microsoft Edge. R11 remains open. This run used a working tree based on 5d0f8b73 with pending changes. The input executable SHA-256 was `54077443adc7422c9b276b3e8380c5bd9b53a985c6ed2fc538155dc76a6193ff`.

## Reproduce on the build Mac

Use a matching xlang3 SDK, a built native executable, Node, AJV, Apple command line tools and the existing benchmark. The staging script reads license files from the adjacent xlang3 checkout. Choose two unused paths in the build directory for staging and relocation. Run from the xMind root.

```sh
set -eu
root="$PWD"
d="$root/.agentflow/macos-web-capability"
sdk="$(cd ../out/artifacts/cantorai-macos-arm64-fixed-20261125/bin && pwd)"
p="$d/Portable xMind"
test ! -e "$p"
node Tools/stage-macos-runtime.mjs stage "$d/Native/xmind" "$sdk" "$d/xMind Local" /opt/homebrew/opt/openssl@3/LICENSE.txt
mv "$d/xMind Local" "$p"
cd "$d"
node "$root/Tools/stage-macos-runtime.mjs" verify "$p"
env -i HOME="$HOME" PATH=/usr/bin:/bin TMPDIR="$d" LANG=en_US.UTF-8 \
  "$(command -v node)" "$root/Native/tests/application_cli_contract.mjs" \
  "$p/bin/xmind" "$p/modules" "$p/stdlib" "$p/assets" "$d/vue-benchmark" \
  "$p/packages" "$d/node_modules/ajv" "$p/web"
node "$root/Tools/stage-macos-runtime.mjs" verify "$p"
```

## Evidence

Local logs remain in the build directory.

* `portable-1.log` and `portable-2.log` record the first 974-file package and startup failure. The embedded interpreter imported a missing Darwin sysconfig data module. The corrected package includes the module with CI build prefixes replaced by an unusable path. Native extension compilation inside this runtime is outside the test.
* `portable-3.log` and `portable-4.log` record staging and the successful contract. Both `portable-4-*.sha` inventories matched. The manifest SHA-256 was `53a31cdb823ee2243d95e3bba17cf520b3640ff947d22e0be30dd506f7e947b3` for 975 files. Tests covered unauthorized access, cancellation, JSONL schema, cursor replay, lost acknowledgements, single dispatch and approval identity using local fixtures.
* For the separate Edge check, launch the packaged executable with the same serve arguments as the contract, a fresh database and random auth token. Set the web provider base to https://serve.cantorai.com/v1. Run `create-session "Mac CLI handoff 雪"` through the CLI with the API port. Interrupt the backend, restart against the same database with a new token and check `sessions --json` before opening the printed browser URL in Edge. Logs `portable-5.log` and `portable-6.log` show identical session ID `a21f00a013d189e7ac2936ba5c3d84a4` and loaded runtime, crypto and xlang3 modules inside the relocated directory. Edge displayed the title under vue-benchmark and opened the session. No provider key was supplied or model turn submitted.
* After shutdown the manifest still matched. Adding an unexpected file failed verification in `portable-7.log`. Removing the probe restored the same manifest result.

## Distribution limits

The executable uses an ad hoc signature. A local manifest detects changes only against a trusted baseline. Developer ID signing, notarization, third-party license review and dependency alignment remain open. The SDK supplied FastAPI 0.141.1 while the repository pins 0.143.0. Repeat from clean sources on a clean host, test offline, upgrade, rollback, uninstall and encrypted-state preservation, and verify a live turn across the CLI, browser and VS Code. This check covers only Apple silicon on the build Mac.

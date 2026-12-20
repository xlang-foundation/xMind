# File review during queue recovery

The Mac browser and editor sidebar use the same renderer. A queued file can
be inspected by path before cancellation. Multiple roots with identical
relative paths are distinguished by folder ID. The list stays open through
a hold. Confirmed cancellation after a failed dependency offers an explicit
text restore. File names remain visible for review until dismissal or a
session change. No file is staged and no prompt is sent by restoring text.

## December 20 UTC checks

* Mac passed 1,249 extension and browser tests. Run Node's test runner
  over extensions/vscode/tests/*.test.js and views/browser/tests/*.test.cjs
  with XMIND_BROWSER_TEST_ASSETS, HOST, MODULES, STDLIB and PACKAGES
  (each with the XMIND_BROWSER_TEST_ prefix) pointing to the served assets,
  embedded ASGI fixture and xlang3 runtime. The initial invocation omitted
  the fixture environment and failed.
* Install the external darwin-arm64 0.1.156 VSIX in the isolated editor
  profile. verify-installed-client checked 25 files. Point
  XMIND_TEST_RENDERER_ROOT at the verified installation and run
  extensions/vscode/tests/renderer.test.js. All 328 passed.
* Run Tools/check-linux-editor.zsh with the existing journal image,
  kernel, Linux package and digest. ARM64 passed 552 checks. The same 552 passed with
  the x64 archive under QEMU user emulation via `--emulate-x64`. These
  are editor contract checks, without a Linux desktop install. The
  intermediate 0.1.155 build failed on missing path metadata on both Mac
  and Linux. The final renderer displays “Path unavailable” in that case.
  The version overrides are local test versions.

| External package | SHA-256 |
| --- | --- |
| darwin-arm64 | fe78b8d2244e290c4cf4cc567101ec5b8771593231118467d07481a483f91101 |
| linux-arm64 | 3e5278bfd6ca5dd668ed6f49879a1aad7e2a22a690ec42310ddfa97c24fe0cfa |
| linux-x64 | f07189a6b5afbaf76ae6a5b9e8f8d73eb7526a1e7f0fe4644444bc08fb621250 |

## Live Edge

Run Tools/check-held-cancellation-edge.mjs from the benchmark parent with
absolute Vue workspace and database paths followed by `--attach`. This
is specifically an outage test. It expects an actual 503 from the provider.
Only the browser's receipt of the successful cancellation is interrupted.
An earlier headless run with normal transport checked the same recovery
in session `24eae7fb6b8058b7a2b02048d59be8df`. Its only run
`7fd87a2c8a8048a3a6bb75ec55e353cd` failed with provider HTTP 503.

The final visible Edge 159.0.4402.72 run passed the receipt-loss scenario.
Session `020862bc4e0d7c9ebb48f02672f29b82` had one run
`7caaf76b9d2247ebab0ee55b064e6576` and zero operations. CantorServe
returned 503. The queued attachment remained visible through the failed
turn. After reload, Edge lost the DELETE 204 receipt and reconciled via
one GET 200. The journal marked `inbox_dd9fe68372a6477293d94c01debf996d`
cancelled with no run ID. Editing restored the exact question and showed
tsconfig.json without staging it. The file remained byte-identical.
This proves recovery during an outage. Live model completion remains open.

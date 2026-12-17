# Installed renderer check on Apple Silicon

From the xMind root, the existing isolated VS Code profile listed
`agentflow-local.agentflow@0.1.122` before the upgrade. Its archive still
matched the [previous digest](20261217-interval-queue-revision.md#live-edge-clipboard-and-installed-payload-follow-up).
The external client built from ee718821 installed as 0.1.123. Only this
version appeared in the profile's extension list. The installer emitted
Node deprecation warning DEP0169 for url.parse().

## Recheck the installed build

Use the trusted local build receipt for the archive digest. For a fresh
build, choose a new version and output file and use its own digest.
A rebuilt ZIP can differ even when the payload matches.

```sh
set -e
d="$PWD/.agentflow/macos-web-capability"
archive="$d/xmind-0.1.123-darwin-arm64.vsix"
installed="$d/editor-extensions/agentflow-local.agentflow-0.1.123"
digest=b140501cfedc381bee32d7d66973ff8b260ee54249c93c42b3e0e4af7c537109
verify_client() {
  node extensions/vscode/scripts/verify-installed-client.mjs "$archive" "$digest" "$installed"
}
verify_client
XMIND_TEST_RENDERER_ROOT="$installed" node --test extensions/vscode/tests/renderer.test.js
verify_client
```

Both checks matched all 25 extension files and the installed .vsixmanifest.
The package.json comparison ignores the installer-added __metadata and
compares parsed values. The VSIX manifest identifies darwin-arm64. The
installer recorded the string "undefined" for __metadata.targetPlatform.
The builder's payload SHA-256 was
`05e244705d4391620ebcbd8bce33e9f22975651cb49d4f439b743b4fdb69ae08`.
The served Edge chat.js and installed chat.js matched the checkout exactly.

The 271 installed renderer tests passed, including the
[timeout summary and report](20261217-timeout-recovery-summary.md).
The source renderer and external packaging suites passed 276/276.
Negative checks rejected an incorrect archive digest, unexpected file,
changed manifest, altered renderer and missing renderer. Tests use jsdom
and host message fixtures. They load the installed HTML generator, script,
stylesheet, review assets and bundled Markdown dependencies.

## Remaining live check

The current runtime generates a fresh local credential at startup. This
shell lacked the credential for the isolated test host's private pipe.
The running server and normal Code profile were left alone. Opening the
actual connected sidebar, switching to the historical C++ timeout and
testing the host clipboard remain open. No Linux or Windows execution is
inferred from this check.

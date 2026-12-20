# Packaged editor checks during model discovery

Built from 8709a7f8 using the test version 0.1.148. The source version
and normal VS Code profile were unchanged. The external client requires
a separately running xMind backend.

| Target | VSIX SHA-256 |
| --- | --- |
| darwin-arm64 | ca9f79c2a0b812e6f7c3ab5e17ffc0ba4e7c3402dcbad6a93ea6ce889c23ac4d |
| darwin-x64 | 7c7f3b4d18fb23b0e7c9f41f95fd9340dc83f11c8730cde802fba3acd09f07cf |
| linux-arm64 | 0ebdb4cadb956ab1dcd609a6985c9fa7462b3c40d89b0e8f364c72c66685b2b2 |
| linux-x64 | acc9af552392556c33c8b19a94f5b3fd02698f608caefba477256d79912c4aab |

Each build verified 25 files. All four reported the same client digest
`34b10d645a9f0e4b834d7fa418bb89d0380977c62903da5cfa5bb8b31cfcd8be`.
Only archive checks ran for x64.

## Installed Apple Silicon sidebar

Follow the [external installation procedure](20261215-installed-external-vsix.md)
using the existing isolated editor profile, extension directory and Vue
benchmark root. Build with the explicit version argument and verify the
installed path against the digest above.

```sh
node extensions/vscode/scripts/package-external.mjs "$target" "$vsix" 0.1.148
node extensions/vscode/scripts/verify-installed-client.mjs "$vsix" "$sha" "$installed"
XMIND_TEST_RENDERER_ROOT="$installed" node --test extensions/vscode/tests/renderer.test.js
```

The isolated profile upgraded from 0.1.147. All 25 installed files matched
and all 323 renderer tests passed. For the interactive test, start a
disposable native web owner as in the first pass of
[posix_session_model.mjs](../../Native/tests/posix_session_model.mjs)
through creation of the first session. Use only the primary workspace,
an unused loopback provider endpoint, a random dummy credential, a
separate journal and a private test encryption key. Retain profile local,
revision 1, model original. No cloud account is needed.

Set XMIND_TEST_SESSION to that session ID. Use the existing isolated
test bootstrap with XMIND_UI_INSTALLED_PATH, XMIND_UI_BACKEND_ORIGIN
(the API origin), XMIND_UI_TOKEN_PIPE and XMIND_UI_READY_FILE. Choose
[vscode-pending-discovery.cjs](../../Tools/vscode-pending-discovery.cjs)
as extensionTestsPath. The observer holds the installed client's
catalogue lookup and checks the actual native POST and acknowledgement.
Use the inert development driver, in-memory test secrets and the trusted
benchmark only. Wait for the ready file and the catalogue held marker in
its .order file. Under Default permissions type `/server` and click Send.
Open the same runtime's web port in Edge. Send `/server status 5179`
with no server running. Check both clients before creating the ready
file's .finish sibling to release the hold.

On the Mac the lookup was held at 1797747424357 ms. The actual sidebar
dispatched dd1f8717c95e4b4db72e5ec81d46292d at 1797747451923 ms and
received acceptance at 1797747451933 ms. The 10 ms interval excludes
the time from clicking to dispatch. Edge showed the completed help text
and zero model calls. Its follow-up 01b41f56ec5342dd8fe561bca797a8a3
failed as expected with no_server_in_session. The sidebar picked up
that run and explained ownership without a manual refresh. The isolated
journal contained exactly those two runs, zero operations and zero
model starts. The hold ended at 1797747477587 ms. The test host exited
successfully. The temporary key and pipe were removed.

## Linux ARM64 package contracts

Use a verified [journal image](../../Tools/check-linux-journal.zsh)
in the existing validation directory with the locked editor dependencies.
Pass the newly built Linux ARM64 archive and its own SHA-256.

```sh
zsh Tools/check-linux-editor.zsh "$d" "$journal_stem" "$kernel" "$vsix" "$sha"
```

The driver loads the package payload from the pinned archive into a
diskless Linux guest. It adds the host fixtures, usage schema and jsdom
test dependencies separately. It checks the VM exit, guest receipts,
test totals and specific regressions. This exercises the Linux package
under Node with simulated VS Code APIs and a DOM renderer. A graphical
Linux editor and live model generation remain unverified.

The 768 MiB guest failed during image unpack. The 1,280 MiB guest
exhausted Node's default heap after 376 passes. With 4,096 MiB guest
memory and a 2,688 MiB old-space budget the guest passed but the first
host receipt parser had a shell syntax error. After replacing the parser,
the complete rerun passed all 533 tests on Linux 6.12.115-0-virt aarch64
with zero skipped or cancelled.

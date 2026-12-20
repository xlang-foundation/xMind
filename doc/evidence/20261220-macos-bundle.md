# Mac ARM64 desktop helper, Edge and snapshot rollback

The [development package builder](../../Tools/stage-macos-runtime.mjs)
previously omitted xmind_desktop_mcp. New packages include the helper
beside xmind. Staging checks its digest against the binary, checks
executable permissions and verifies the code signature. Package
verification also checks the inventory, manifest and linked libraries.
Legacy packages without a declared or installed helper can still be
verified for rollback. Finder metadata is ignored only for ordinary
non-executable .DS_Store files.

## Reproduction

Use the pinned wheels and SDK from the [previous package procedure](20261215-macos-package.md).
The Mac application build must have its original xmind_desktop_mcp sibling.
Use an unused package output path and the existing private benchmark state
directory. Retain the expected manifest digest from the trusted build log.
The bundled CLI and Edge tests use disposable keys and databases.

```sh
node "$root/Tools/stage-macos-runtime.mjs" stage "$binary" "$sdk" "$package" "$license" "$wheels"
cd "$state"
node "$root/Native/tests/desktop_mcp_contract.mjs" "$package/bin/xmind_desktop_mcp"
node "$root/Native/tests/application_cli_contract.mjs" "$package/bin/xmind" --bundled "$state/vue-benchmark"
node "$root/Tools/check-macos-bundle-edge.mjs" "$package" "$digest"
cd "$private_build"
node "$root/Tools/check-macos-upgrade.mjs" "$old" "$package" "$state/vue-benchmark" "$old_digest" "$digest"
```

Trial mac1507 staged 1,014 files with no pinned web version differences.
The bundled CLI and direct peer contract passed in mac1508. Accessibility
was off. The inactive session refused inspection safely. No OS permission
was requested. The application CLI served HTTP and passed its JSONL checks.

| Artifact | SHA-256 |
| --- | --- |
| Manifest | `62e720ebd12154205f7d097eed47268be4bbd6042e5cc00f0eb1f7ecdcc0114e` |
| Packaged xmind | `ba17d91da562d9ca2286e4e9bce67f2f5ccc903d99d1f075a4006ca1e452e4ef` |
| Desktop helper | `3bf4c5400e16a2ff906971bdf58f13473d2942683a7eb92a92b43c8f88cdabeb` |

## Edge

Trial mac1509 timed out looking for a model-generated denial. The journal
showed the local status action was denied. Trial mac1510 checked its
recorded MCP action instead. Trial mac1514 also matched the approved
answer to the peer receipt in session `bf097289598ab97df1c202f0925161bb`.
Edge 159.0.4402.72 denied run `9182920c4287479b9629e13baba1a8f0`
with no dispatch and approved `b1807c804fde454f9e7302a17df16162`
with one dispatch. Reload preserved both results. Accessibility, document
binding and input were false. No model request was made. The test used
a private local profile with an unreachable loopback endpoint. The package
verified before and after. Live inference and enabled desktop editing
remain unverified.

## Upgrade and rollback

Trial mac1511 rejected the [old package](20261215-macos-upgrade.md)
after Finder added a .DS_Store file. All tracked files still matched.
Trial mac1512 upgraded but failed to restart the older binary. Trial
mac1513 confirmed a migration from schema 35 to 36 and required the old
binary to refuse a disposable copy of schema 36. The old binary reopened
the separate pre-upgrade SQLite backup and matching key. The migrated
database hash was unchanged by that rollback. Reinstalling the newer
launcher preserved the later message, credentials and updated permissions.
Removing the launcher preserved database integrity. These checks used
synthetic credentials and an isolated launcher. They did not replace
the user's running service. The package is ad hoc signed for development.
Clean-host installation, distribution signing and notarization remain open.

# Linux offline package lifecycle and Mac launcher regression

On December 20, 2026 two Linux ARM64 development builds ran in the same
diskless guest on this Mac. The first build predates Linux desktop integration.
The second includes the matching read-only desktop peer. They share the
database implementation and web assets. This is a compatible upgrade test.
The [Mac regression](20261220-macos-bundle.md) covers a schema change.

## Reproduce on the validation Mac

Prepare the [X11 and AT-SPI base](20261220-linux-atspi.md), stopping before
the guest test overlay. Concatenate the web image, Chromium dependencies,
X11, AT-SPI dependencies and BusyBox in that order. Supply the signed
graphical VM driver, kernel, static init, executable pair, previous runtime,
Vue package.json, Playwright Core and the [current UI](20261220-desktop-agent.md).
The runner accepts filenames relative to the private validation directory.
These commands show the exact local inputs.

```sh
zsh Tools/check-linux-desktop-ui.zsh "$state" ax1591.base Image685 gui1578.vm bundle1502.init linux-xmindax1608 ax1608.bin linux-xmind1531
zsh Tools/check-linux-desktop-ui.zsh "$state" ax1591.base Image685 gui1578.vm bundle1502.init linux-xmindax1608 ax1608.bin
```

The first command invokes the [upgrade test](../../Tools/linux-runtime-upgrade.mjs).
The second checks the same executable and peer with explicit development
paths. Both tests compare input inventories and require the VM guest success
marker, zero web exit status and rendered browser receipts.

| Input or output | SHA-256 |
| --- | --- |
| Previous executable | 3a8de52d79b61a54fd0df0ec9c950cff5f0ce6a786aa37cc552bff66ddd53903 |
| Current executable | 8074bb0a5bd2f6234515f4da84116889af013331388c5b49c55de063b32b5112 |
| Desktop peer | ad1b89155e0674391fc8f410a83461adbaf811fdb801e427af678f0a0e86c51d |
| Previous manifest | ec31aa2bc09a01c0606ac3506dfac24e6489af7f20970317b176684b7bc2c9e2 |
| Current manifest | 827b12e91784e55194b292b833781ccbb11f8e571b579901012de270bde0f1e8 |

## Observed behavior

The installed run desktop-20261220T155552Z-34994 used UID 1000, no external
network, no host mounts, no LD_LIBRARY_PATH and no system copy of the
xlang3 runtime. The launcher selected a package under a path with spaces
and Chinese characters. The first CLI created a conversation and appended
a Unicode note. The test configured a local profile with a random secret.

Before switching, staging rejected an omitted desktop peer. Activation
rejected the wrong manifest digest and a writable, modified or symlinked
peer. The prior link still selected the old build. A subsequent uninstall
request specifying the wrong package also failed safely.

After upgrading, Chromium 150.0.7871.100 used the installed web UI.
The denial (932c88dc19d24acb9525381a65d82494) left the accessibility
bus inactive. Approval (72d3f7c214734a0996b8e12ea4033c6d) reported AT-SPI
available and input disabled. Both results persisted across reload.
The unbundled control run desktop-20261220T155612Z-35058 also passed.

Upgrade, rollback and reinstall each started a new backend. Every restart
rejected the previous bearer token and returned the saved note through
the CLI, the selected profile through HTTP and a successful UI response.
Removing the launcher preserved both package inventories, the two runs,
the original key bytes, the stored protection and ciphertext and the Vue
package.json. SQLite integrity and foreign key checks passed. The test
secret was absent as plaintext from the database and journal files.

Mac trial mac1613 reran the existing package upgrade test after extracting
the common POSIX launcher. The two pinned packages migrated schema 35 to
36, rolled back via a snapshot, reinstalled and preserved database integrity
and credentials after launcher removal.

## Limits

The Linux manager takes trusted prebuilt components. The fixture relies on
guest system dependencies. It does not qualify a redistributable archive,
dependency installation, release signing, x64, Wayland, a Linux schema
migration or live provider authentication. The launcher operation leaves
version directories and user data in place. R11 remains open.

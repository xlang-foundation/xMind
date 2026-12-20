# Managed and attached browser interaction on Linux and Mac

Microsoft Edge 159.0.4402.72 on the Mac drove the xMind web UI. The
agent used native MCP and CDP to control a separate browser. The Linux
ARM64 guest ran Debian Chromium Headless Shell 150.0.7871.100-1~deb12u1.
The Mac agent controlled a separate instance of Microsoft Edge. Each
runtime used the existing Vue benchmark or its diskless guest copy.
The model was a controlled TLS peer. The target page was a local fixture.

## Reproduction

For macOS, use the [browser handoff launcher](20261220-browser-navigation.md#repeat-on-mac)
with browser-managed and browser-existing. For Linux, build the journal
VM with the current [Swift launcher](../../Tools/linux-contract-vm.swift).
Set `XMIND_TEST_CHROMIUM=1` when running
[check-linux-web.zsh](../../Tools/check-linux-web.zsh) with its normal
six arguments and `--contracts`. The browser cases are
`handoff-browser-managed` and `handoff-browser-existing`. The focused
verification ran these two cases in sequence using the existing guest
base and the rebuilt binary. It did not rerun the entire journal suite.

The [pack script](../../Tools/linux-browser-pack.zsh) verifies 75 Debian
packages against the [pinned manifest](../../Tools/linux-browser-packages.txt)
and stages only a guest archive. No packages are installed on the host.
The archive reproduced byte for byte with SHA-256
`7261e2bfb42dfa4373631de2a4024fd201e14329dd439a237761c316da6c6c5a`.
Linux xMind SHA-256 was
`4bc1940444423d14709f1ce7ec8b850f301ac7a7a1817b468a40ec90bede3a0b`.
The guest has 4 GiB RAM, loopback, a serial connection to the test UI
and no network device or host mounts. The guest drops to UID 1000
before launching the runtime or browser. No sandbox disable flag is used.
The test image maps the headless executable to the Chromium fallback path.
This does not qualify a stock distribution install or a graphical desktop.

## Checks

1. Start the managed browser or explicitly select the preview tab in
   an existing test browser with a second unselected tab. Read the
   pending build status. Reload the xMind UI.
2. Type Cedar 27, observe the field match, take another snapshot, click
   Reveal once, then read the new heading. The fixture only navigates
   to the result for the correct input. The model must receive the
   exact per-run marker from the page. Edge verifies the answer again
   after reload. The driver checks the literal proposal before each
   approval. The journal checks the operation, turn and result.
3. Disconnect through Settings. Ask for a browser-only read. Require
   `browser_tab_unavailable` after reload, zero additional model calls
   and no further operations. For existing browsers, check both tab
   identities and URLs on Linux and both headings on Mac. No sibling
   marker may reach the model and no sibling button may be activated.

## Results

| Runtime | Browser mode | Session | Requests by turn |
| --- | --- | --- | --- |
| Mac 1374 | Existing Edge | 365c15957fdc9db5b5fdf6d633b1b016 | 2, 6, 0 |
| Mac 1375 | Managed Edge | b1bf92e5ca99601a561194f360b1aa6f | 3, 6, 0 |
| Linux 1376 | Managed Chromium | 4728c03df4b344ca920e2b2ac2861606 | 3, 6, 0 |
| Linux 1376 | Existing Chromium | 456f70b42aa8375c741a801d5390b4ed | 2, 6, 0 |

All four recorded BROWSER ACCESS REVOKED and matching BROWSER EDGE
PASS and BROWSER JOURNAL PASS session IDs. Both Linux guests exited
with XMIND GUEST PASS. The attached guest also recorded EXISTING TABS
PASS. The third turn is an expected denial. The checks cover these
operations and do not establish resistance to hostile page instructions,
all browser capabilities, live CantorServe tool selection or public
search. The UI bug repair scenario remains open.

Initial boot 1364 hit an initramfs write failure and timed out. With
more RAM, 1365 reached the guest but could not execute Chromium as the
test user because of a private loader overlay. Using the Debian loader
succeeded in 1366. The guest logged D-Bus and CPU diagnostics in this
minimal environment. The first managed and existing cases 1367 and
1368 verified clicks. The intermediate 1369 and 1371–1373 runs added
form entry. The final table includes post-disconnect verification.

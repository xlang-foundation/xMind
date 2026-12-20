# Linux ARM64 graphical VS Code

The [Mac editor check](20261220-editor-retry.md) now shares its sidebar
interaction with a real Linux installation. The guest ran VS Code
1.151.1 for ARM64 under Xvfb on a 1440 × 900 X11 display. The
extension, renderer, native xMind process, SQLite database and UI
driver all ran inside the same Linux 6.12.115 ARM64 virtual machine.
The guest had loopback only. There was no host filesystem mount or
personal editor profile. Xvfb disabled TCP listening. The editor and
backend ran as UID 1000. The test host used in-memory secrets, a private
FIFO and disabled workspace trust inside the disposable guest.

## Reproduce

Use the private Linux web validation area, the verified web image and
the Chromium dependency overlay from the [browser
check](20261220-linux-chromium.md). The guest workspace uses the existing
Vue benchmark's package.json. Supply a separately built external Linux
ARM64 VSIX and its build digest. The driver uses the installed Mac
toolchain for Swift, Playwright Core 1.66.0 from the validation area,
and the VSIX verifier's dependencies under extensions/vscode.
The [launcher](../../Tools/check-linux-editor-x11.zsh) fetches missing
packages on the host and checks pinned digests. Its extra 96 Debian
packages came from the cached Bookworm ARM64 Packages index with SHA-256
`2ddb1737692e8c45c53e8d57c0ce4cd21c78c5703b830c3226b1423566a06c00`.

```sh
export OPENSSL=/opt/homebrew/opt/openssl@3/bin/openssl
zsh Tools/check-linux-editor-x11.zsh "$d" cli1106 Image685 bundle1502.init linux-xmind1531 \
  0.1.169 c6fa41a181afc6a0c8b79a01d04f33fc8861c3b76a95edb9259f2480b6ea4884
```

The private base image cli1106.cpio has SHA-256
`0a50b1f7eb6b7d36eeafa2fb3801f0f7fb294fdddd7310ab6756cfb47263f331`.
The handoff binary has SHA-256
`3a8de52d79b61a54fd0df0ec9c950cff5f0ce6a786aa37cc552bff66ddd53903`.
The guest boots from RAM and the launcher records input checksums, UI
output, guest serial output and the final verification list.

## Clean installation

Trial gui1581 reached both answers in the installed sidebar. Trial
sidebar-20261220T152537Z-27198 added an independent file comparison.
VS Code installed 0.1.169 via its CLI into an empty extension directory.
The verifier matched all 25 files and checked the target and version.
The installed client connected to the local native runtime. During the
startup catalogue stall, the first prompt created a conversation and
received a reply. After timeout, Retry model list preserved the follow-up
draft. The peer withheld the second list until the follow-up answer
was visible. The alternate model appeared and the original selection
remained active. The journal recorded session
`cb8e46175d0c8a5607a241f93e46ee05` with exactly two completed runs,
two matching pairs of messages, no queued prompts and no operations.
The editor and guest exited successfully.

## Earlier attempts and limits

The first archive command misplaced a tar substitution flag. The
4 GiB guest exhausted its RAM filesystem during unpacking (gui1577).
The graphical test alone now uses 6 GiB. The first overlay omitted
the node_modules parent entry (gui1579). A manually staged extension
could not write the extensions registry (gui1580). The current launcher
uses the real VS Code installer and a writable guest-owned profile.
The offline guest logged missing system D-Bus, Git and VS Code
marketplace policy services. The two-turn test uses a local scripted
TLS peer. It does not qualify live inference, Git integration, Wayland,
physical desktop interaction or AT-SPI permissions.

## Offline upgrade, rollback and uninstall

Append the previous version and archive digest to the same command.

```sh
zsh Tools/check-linux-editor-x11.zsh "$d" cli1106 Image685 bundle1502.init linux-xmind1531 \
  0.1.169 c6fa41a181afc6a0c8b79a01d04f33fc8861c3b76a95edb9259f2480b6ea4884 \
  0.1.168 f6fe6d2d41e63101c71d9ba3b9106e440ed88152b9812b1f9fdb5a2d7a75b75d
```

The first lifecycle test (sidebar-20261220T152716Z-27818) could not
read the previous version metadata after dropping privileges. The guest
setup now gives the same test user access to the metadata and VSIX.

Trial sidebar-20261220T152745Z-28310 started with an empty extension
list. The offline CLI installed 0.1.168, upgraded to 0.1.169, and
after a successful graphical session rolled back to 0.1.168. Every
step checked the active version and 25 installed files. The CLI then
uninstalled the extension. No active xMind extension was listed.
The test compared package.json with its original bytes and independently
checked SQLite session `e50625e400707754528948578da7c79f` after uninstall.
Runs `b5920c7a804f4694b7982ae7284c18f2` and
`cd95b18e53aa4a5fb19c501d46797d53` were complete with the two expected
questions and answers. All 26 recorded inputs matched. This verifies
extension registration and files at rollback. The older version was
not launched after rollback. The backend remained running and was
not itself upgraded or uninstalled.

## Mac regression

The same extracted sidebar driver passed again on macOS in the isolated
0.1.169 installation (switch1585). The journal matched two turns in
session `9c8b1af44210a57e4c3a08ab78fefcf1`. All 36 frozen inputs and
the benchmark Git snapshots matched.

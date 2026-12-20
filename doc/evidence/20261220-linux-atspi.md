# Linux desktop MCP on X11

On December 20 the opt-in standalone peer and the test driver ran on Linux
6.12.115-0-virt aarch64 in a diskless VM on the Mac. The guest had Xvfb,
a private D-Bus session, AT-SPI 2.46, Mousepad 0.5.10 and UID 1000. The
test used no host display, login credentials, clipboard, mounts or internet.

## Results

* The production peer rejected invalid arguments. With AT-SPI available
  and no logind session it reported input disabled and refused inspection
  with session_unavailable. This exercises the denial path only.
* A separate test entry point supplies the guest session check. It uses the
  same MCP transport, controller, permission probe, target and insertion
  implementation. The client initialized each peer and discovered its tool.
  Cancellation released access. Moving the window and switching to a second
  Mousepad process each invalidated the ticket. The other file remained
  empty after a save. Every repeated insert returned released.
* A fresh request inserted `xMind 雪 123` via AT-SPI EditableText. The peer
  verified the control and reported save_verified false. The independent
  X11 harness pressed Save, compared the UTF-8 file, closed the editor and
  reopened the document in a new process. Inspection reported nonempty and
  issued no ticket. The file still matched. GTK warned about missing icons.
* The shared controller passed on Linux and macOS 26.7.3 arm64. The rebuilt
  Mac MCP peer passed lifecycle and malformed frame tests with Accessibility
  false and session_unavailable. No desktop permissions were changed.

## Reproduce

The Linux build option is XMIND_LINUX_DESKTOP. It defaults off and requires
pkg-config modules atspi-2 and gio-2.0. The standalone target is
xmind_desktop_mcp. Build xmind_desktop_atspi_contract separately with
BUILD_TESTING enabled for the disposable guest only. Never distribute that
test binary. This run used direct Zig 0.15.2 C++20 compilation targeting
aarch64-linux-gnu.2.35 with Native/include, Native/third_party, the Debian
ARM64 AT-SPI, GLib and D-Bus development headers, apps/desktop_linux.cpp
or tests/desktop_atspi_contract.cpp and src/mcp_wire.cpp from Native.
Link atspi, gobject-2.0, glib-2.0 and, for the production peer, gio-2.0.
Linux CMake packaging remains unverified.

Start with the [graphical editor guest](20261220-linux-graphical-editor.md)
up through the X11 dependencies and BusyBox. Omit VS Code. In the private
package cache run `zsh "$root/Tools/linux-browser-pack.zsh" desktop.cpio --desktop`
with root set to the repository path. Append desktop.cpio to the base
initramfs followed by a newc archive containing the following guest paths.

| Guest path | Input |
| --- | --- |
| /init | Static Tools/linux-contract-init.cpp executable |
| /production | xmind_desktop_mcp |
| /axpeer | xmind_desktop_atspi_contract |
| /linux-web-guest.mjs | Tools/linux-desktop-x11.mjs |

Use the signed Tools/linux-contract-vm.swift driver with the same ARM64
kernel, the resulting image and web_ui argument. Set XMIND_TEST_EDITOR_X11=1.
Require PRODUCTION REFUSED UNVERIFIED SESSION, MOUSEPAD SAVED EXACTLY,
REOPENED WITHOUT WRITE TICKET, status=0 and XMIND GUEST PASS in stderr.
The initial small VM ran out of initramfs space before loading the test.
The graphical VM profile resolved that. The first shared regression shell
omitted the Zig executable variable. The remaining Linux step ran after
setting it. Input manifests matched across ax1597 and separately desk1598.

| ax1597 binary | SHA-256 |
| --- | --- |
| Production | 04782cee9e929a83af0ad73a177a8936ae8ce71472817857231c0f5d2e9c3eb0 |
| Guest driver | cadfb22d2ae1ada84da64bb3090f824e6eb7a8e1be15450c44063a45596b25b1 |

## Scope

For a dedicated local X11 session the standalone interface expects
`mousepad --disable-server /absolute/workspace/fixture.txt` and
`xmind_desktop_mcp --mousepad PID fixture.txt` in that workspace.
Only add `--allow-insert` for a disposable blank fixture. The peer
requires an active, local, matching unlocked logind X11 session, the
system Mousepad executable, a single editor tab, exact caption and a
focused editable text area. It depends on accurate desktop lock reporting.
No Wayland, screen capture or global input fallback is provided.

R10 remains open. Verify an actual unlocked and subsequently locked login,
permission revocation, scaling, native agent integration and agent-driven
launch, save and reopen. The guest harness provided those editor lifecycle
actions. No provider or live agent was involved in this test.

# Desktop approval through the coding agent

On December 20, 2026, the same [UI driver](../../Tools/desktop-approval-ui.mjs)
exercised two consecutive turns through Send on each platform. The driver
matched the approval card to the pending SQLite operation, checked the exact
server, tool and arguments, clicked Deny or Allow tool, reloaded the page
and checked the displayed result against the recorded MCP receipt.

| ARM64 system | Denied run | Approved run |
| --- | --- | --- |
| macOS 26.7.3, headless Microsoft Edge 159.0.4402.72 | a4815b94f05346f6a88e1d91b92dbf98 | 8f660ff9dabc4270bb313a1adcbde9e9 |
| Linux 6.12.115-0-virt, Chromium 150.0.7871.100 | 20f40bd165644066ab4c8e8c7b936cef | fe2ea76e4635420e8408f46447fada0d |

Both denials cancelled the run without an operation.executing event.
Each approval executed once and completed. The Mac reported Accessibility
unavailable. Linux reported AT-SPI available. Neither peer had a bound
document or typing permission. These are deterministic permission checks
with zero model events. No provider inference, OS prompts or changes to
host accessibility settings were required.

## Linux setup

Build the opt-in Linux peer with XMIND_LINUX_DESKTOP enabled. Keep
xmind_desktop_mcp beside xmind with the exact digest embedded at build
time. Install it as the running user or root without group or other write
access. A Linux document binding requires both XMIND_DESKTOP_DOCUMENT
(an absolute direct child of the workspace) and XMIND_DESKTOP_PID
(the dedicated Mousepad process). The model cannot provide the PID or
switch documents. The peer receives only the local X11 display and Unix
session bus address. An unavailable or unverified desktop cannot grant
typing. See [target restrictions](20261220-linux-atspi.md).

Use the [X11 VM base](20261220-linux-atspi.md) and retain the web runtime
from the web guest. For this UI test append a newc overlay with the
following paths instead of the standalone test entry points.

| Path | Source |
| --- | --- |
| /init | Static linux-contract-init.cpp |
| /xmind and /xmind_desktop_mcp | Matching Linux executables |
| /linux-web-guest.mjs | Tools/linux-desktop-ui.mjs |
| /desktop-approval-ui.mjs | Tools/desktop-approval-ui.mjs |
| /node_modules/playwright-core | Local test dependency with explicit parent directory |
| /package.json | Existing Vue benchmark package.json |
| /ui | Current client.js, layout.js and browser.js from the browser assets and chat.js from the extension |

Use XMIND_TEST_EDITOR_X11=1 and web_ui. Require DENIAL LEFT ACCESSIBILITY
BUS INACTIVE, LINUX DESKTOP UI PASS and XMIND GUEST PASS in stderr.
In ax1600 and ax1601 the peer retained the Mac archive UID 501. The trust
check correctly refused it before showing an approval. Assigning root
ownership inside the VM fixed the installation. The old peer then failed
the new bus check in ax1607. It initialized AT-SPI at discovery. With lazy
initialization, ax1609 verified that org.a11y.Bus had no owner after denial
and did have one after approval. The [standalone guest](../../Tools/linux-desktop-x11.mjs)
also passed again in ax1611. The production peer refused agent retargeting,
insertion, a command-line write override and an unverified login session.

## Mac setup and regression checks

Use the existing Vue workspace and a private temporary database.
[The bundle check](../../Tools/check-macos-bundle-edge.mjs) shares the
approval driver. Trial mac1612 used a development executable with explicit
SDK modules, standard library, site packages, web module and updated
assets instead of a staged bundle. The Mac native peer rejected malformed
frames and a bound inspection in the unavailable session.

Trial suites1606 ran the browser and VS Code Node tests serially on the
Mac with the native ASGI fixture. All 1,279 passed without skips.
Trial desk1610 ran the desktop controller and requested source contracts
on both systems. All exited zero. The application builds reused verified
native objects and compiled the updated agent and peer separately. Input
hashes matched before and after the build and UI checks.

| Development executable | SHA-256 |
| --- | --- |
| Linux xmind | 8074bb0a5bd2f6234515f4da84116889af013331388c5b49c55de063b32b5112 |
| Linux peer | ad1b89155e0674391fc8f410a83461adbaf811fdb801e427af678f0a0e86c51d |
| Mac xmind | ecf8e7c47b4573c8c7877ed2a50cb3deda8b227e6b13a27c6e0dfe04c800a201 |
| Mac peer | d8939370f494f860a35df7fd5462ae99c087f4e35342f0b095c98a581a41d2ee |

R10 stays open. The agent path is read-only. Verify an authorized login,
lock transitions, live model tool selection, editor launch, input, save,
reopen, permission revocation, display scaling and the final packages.

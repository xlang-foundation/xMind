# Provider delay during model discovery

A saved profile could issue up to three additional model list requests
after a quick HTTP 503 even when the provider asked the caller to wait.
The transport parsed Retry-After, but the model discovery endpoint lost
the timestamp when wrapping the upstream error in HTTP 502. The first
controller regression (retry1617) failed when it retried after 250 ms.

The endpoint now returns a validated absolute retry_at_ms for HTTP 429
and 503, excluding insufficient_quota. The shared browser and editor
controller suppresses early automatic and manual saved-profile refreshes.
The POSIX launcher shares the deadline across its workspaces, including
after a page reload. A profile revision change or explicit replacement
credential is independent. Chat never waits on this catalogue deadline.
Deadlines live in memory and expire without triggering another request.
They are not retained across a backend restart.

## Observed results

On December 20 the live Mac Edge check availability1616 opened the
existing Vue benchmark in xMind. Its saved CantorServe model list
returned local HTTP 504 after 30.492 seconds. The selection survived
and Send was enabled. No chat or automatic retry followed. This is a
local timeout, so it does not demonstrate a provider Retry-After value.

The [controlled TLS check](../../Tools/check-catalogue-delay.mjs) used
an isolated database and a random test key. The server declined the
first catalogue read with HTTP 503 and a five-second Retry-After header.
The web client received a 502 with the absolute time and no provider
message. Reloading produced the same deadline without an upstream read.
The browser submitted a short question through Send and received the
controlled answer before the deadline. The retry button became available
without an automatic call. Clicking it fetched the alternate model and
preserved the current model and the unsent draft. The journal had one
completed run and zero effect operations.

| Trial | Client | Catalogue GETs | Chat calls |
| --- | --- | --- | --- |
| hint1624 | macOS ARM64, Microsoft Edge 159.0.4402.72 | 2 | 1 |
| hint1625 | Linux ARM64 guest, Chromium 150.0.7871.100 | 2 | 1 |

Build and test input manifests matched. The Mac test-only executable
used the loopback CA adapter and had SHA-256
a04cee54e6d3f2bee2d950eab2e6b6daeb43ca572d583e76261c62637815e388.
The Linux executable had SHA-256
c7bf786edca64fbaff3f593ffe63a6bf5c7c130e1fdabeffcc7d125a1afa6f79.
These are incremental development builds. This test does not establish
live provider availability or qualify installed editor packages.

## Reproduction

Use the private validation area with current browser assets, Playwright
Core and the existing Vue checkout. Generate a throwaway self-signed
TLS certificate with IP subject alternative name 127.0.0.1. Keep its
key private. In the Mac test directory use the test-only executable
from [build-mac-stall.zsh](../../Tools/build-mac-stall.zsh) in --handoff
mode under the name xmind-handoff-only. Run the following from that
directory with absolute paths.

```sh
node "$root/Tools/check-catalogue-delay.mjs" "$sdk" "$root/views/browser" "$cert" "$key"
```

For the Linux check start with the [diskless graphical base](20261220-linux-atspi.md)
through BusyBox, using the same web runtime. Add the static guest init
as /init, executable as /xmind, guest-only certificate and key as
/outage.crt and /outage.key, Vue package.json as /package.json, the
updated ui files and node_modules/playwright-core with its parent.
Include Tools/linux-browser-guest.mjs at the root and
Tools/check-catalogue-delay.mjs as /linux-web-guest.mjs. Run the
graphical VM with XMIND_TEST_EDITOR_X11=1 and web_ui. Require
CATALOGUE DELAY PASS with two catalogue calls and one chat, zero
web_ui status and XMIND GUEST PASS.

The Mac suites1626 regression ran the browser and VS Code Node test
inventories serially against the native ASGI fixture. All 1,283 passed
with zero skips. Controller tests included both 429 and 503, a changed
revision, a replacement credential, malformed hints and permanent quota
refusal. The live personal backend was left running on its prior build.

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

## Overlapping requests before the first response

The original runtime (cat1660) sent three upstream requests for one
saved profile before the first response. The POSIX launcher now shares
the pending result between two callers with the same saved profile ID
and expected settings revision. One extra caller can wait on the owner.
Further simultaneous requests for that binding receive HTTP 409 so
the four HTTP workers cannot all wait for the same result. A new key
bypasses sharing. No credential enters the shared result, and completion
retains no cached model list. Both clients check the current settings
revision before returning models. Chat runs independently.

Repeat the controlled TLS check above. The test holds each of two
upstream requests while two more clients request the saved model list.
One receives 409 and the other gets the original result, first a wrapped
503 with a shared deadline and then a successful model list. A separate
unsaved key receives only its own list. The UI reload during the wait
produces no new upstream request. Browser chat completes once during
the deadline and again while two callers await the successful lookup.
The second request must include the first reply. An unsent draft and
the selected model survive, and the journal must contain two completed
turns in one session without effect operations.

| Trial | Runtime | Browser | Saved lookups | Chat turns |
| --- | --- | --- | ---: | ---: |
| cat1665 | Mac ARM64 | Edge 159.0.4402.72 | 2 | 2 |
| cat1666 | Linux ARM64 guest | Chromium 150.0.7871.100 | 2 | 2 |

The earlier one-turn variants cat1662 and cat1664 also passed. Input
hashes matched. Mac TLS test executable SHA-256 was
`542f0a96149cbdc353a5457fbc644c5761ef12e64d6ce2361300a51547ba10fc`.
Linux SHA-256 was
`17cb766d45f6c03c9917bf388b7740b4d2f6b7a15e6d5210917d45587c46ef9e`.
The [Linux package check](20261220-linux-runtime-upgrade.md) passed
with linux-xmindcat1663 and peer ax1608.bin in
desktop-20261220T163420Z-58404.

The normal Mac build mac1667 (SHA-256
`aef85ba132e2bece17b155245e6fbcd607fce216101264cadb0c3d8951f091b1`)
passed the Edge approval test mac1668 and application CLI test mac1669.
Both backups passed quick_check and all seven table counts matched
before and after the idle service restart. The prior executable and
launcher remain available.

Live trial live1672 opened the Vue benchmark in two separate Edge
contexts. Model-list requests began 3,950 ms apart. Both returned
local HTTP 504 within 2 ms of each other, 30,040 ms after the first
request began. Send and Retry remained available in both pages and
the model selection was unchanged. Only the controlled peer counts
upstream requests directly. This trial sent no chat. The previous
[live inference failure](20261220-context-retry.md#deployment-and-package-checks)
remains unresolved.

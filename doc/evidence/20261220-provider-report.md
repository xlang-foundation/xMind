# Provider failure reports in Edge

The shared browser and editor renderer now prepares a copyable report
from validated provider fields, independent of surrounding page content.
The renderer test changes the preview after rendering and verifies that
the original report is copied. It checks detached buttons and invalid,
stale and mismatched provider IDs.

## Mac

External Edge 159.0.4402.72 sent the Vue tsconfig question to CantorServe
in session `75644eeb0a56501f56592f9b2e4f86d9`. A reload about nine
seconds into the request preserved the running clock and request limits.
Run `805379151bcd42d0b79e56a3982e3d59` received HTTP 503 after 30,205 ms
(live1515). The follow-up depended on an answer and was skipped.

After restarting the idle Mac service with the updated renderer, Edge
opened the failed turn and expanded Recorded provider diagnostics.
Trial diag1523 compared the preview and clipboard payload with the one
HTTP response and the start and finish events from SQLite. Both matched
before and after reload. No events changed and no second run appeared.
The existing development package is unchanged. The running service
serves chat.js SHA-256
`2868e81e013d9452b5827cf4bfbc99301a4c1d272a8652bbc3dbbc64db72bf40`.

## Linux ARM64

The retry-time case in the [Linux web launcher](../../Tools/check-linux-web.zsh)
uses a controlled TLS response with a two-minute Retry-After value. In
switch1520, [Edge](../../Tools/check-discovery-edge.mjs) copied the
validated details before and after reload at desktop and mobile widths.
Session `ef9d9259355f93e4585fe4d5d36c3a78` recorded one inference call.
Both platform checks captured the browser clipboard write in an isolated
page to keep the system clipboard intact. They do not prove OS clipboard
permission or successful live generation.

## Regression suite

The initial renderer test failed because the button was missing (diag1516).
The next failure was a single-line expectation in the 429 test (diag1517).
The first broader runs lacked the browser assets (diag1518) and native
ASGI fixture settings (diag1519). Trial diag1522 passed all 1,274 tests
with zero skips using the existing build and SDK. From the repository
root, set the following paths to the matching built components.

```sh
export XMIND_BROWSER_TEST_ASSETS="$state/ui"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_MODULES="$sdk/modules"
export XMIND_BROWSER_TEST_STDLIB="$sdk/lib/python3.14"
export XMIND_BROWSER_TEST_PACKAGES="$sdk/lib/worldsense-site-packages"
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

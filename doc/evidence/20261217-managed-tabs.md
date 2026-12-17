# Managed Edge tab changes on macOS

## What changed

The POSIX browser-only turn checked every subsequent step against its
initial tab permission. Managed tab creation, switching and closing each
rotate that permission. The native controller now captures the replacement
under its connection lock. The caller accepts it only after successful MCP
delivery and a live selection check. No page content or model output can
supply this value. A direct new-tab read stops before navigation if tab
creation fails. Each operation still requires its own permission check.

## Reproduction

Build and run xmind_browser_edge_contract from the build's Native directory
with Edge installed. Check each managed tab change for a fresh permission,
old permission refusal, and absence of the new permission in the returned
observation. The existing-tab visitor must refuse tab management and return
no replacement. Also run the following from the configured build directory.

```sh
ctest -R '^native_(application_cli|chat_provider|requested_source|browser_session|posix_mcp|posix_commands)_contract$' --output-on-failure
```

The real Edge executable and all six suites passed in the local
.agentflow/macos-web-capability/tabs41first.log. The tested binary had
SHA-256 b56c24f1550c189d5cd341df31631b5cceadc9d232058e29a7691326d2ffe4c8.
After restart, comparison against the backup found no prior rows missing
or changed in runs, events, operations or session_inbox.

## External Edge and CantorServe

In vue-benchmark, restart the cinema server through the web UI on loopback
port 5173. Start managed Edge with Remember logins unchecked. Send

> Use the browser only. Open http://127.0.0.1:5173/ in a new tab and report the page heading and first two actors listed.

Run 69d9e9e89f854ec1a2604fe4b4ea87bf recorded separately approved new_tab,
navigate and snapshot actions before the first model request. Settings
showed the original about:blank tab and the selected cinema tab. The
independent external Edge page showed “Film Actors & Actresses”, Amguulan
and Batdorj-in Baasanjab in that order.
CantorServe returned the same heading and names, substituting a nonbreaking
hyphen in Batdorj‑in. The UI showed 3,688 input tokens, 81 output, zero
cached and 1m 29.3s for one request.

## Manual selection during approval

Send “Use the browser only. Open http://127.0.0.1:5173/ in a new tab and
report the total actor count.” Approve new_tab. While navigate is pending,
select the cinema tab through Settings → Browser use → Use selected tab.
Run 978aaf2fea2441908cd2867ddb9f2b22 kept the successful new_tab, cancelled
operation ca2147b0bdb8468a5f68252c3ccc8cd4 before execution, and ended with
browser_binding_changed. The approval disappeared and Send was available.
No model request started in that run.

## Missing control after recovery

Send “Use the browser only. Open http://127.0.0.1:5173/ and report whether
an Export CSV button appears among the form controls at the top and what
is visible there.” Independently inspect the benchmark in external Edge.
The page had zero buttons with that accessible name. Its input had a
Search name... placeholder and its select had All, Male and Female options.

Run 761eaeca0f4746daa4165578a754b0da completed with fresh navigation and
snapshot approvals, then one request (3,814 input, 151 output, zero cached,
1m 41.1s). It correctly reported no Export CSV button and identified the
search field and gender dropdown. It loosely called the placeholder and
options “labels”. The actual accessible names in Edge are “Search name:”
and “Gender:”. This tests visual absence in the top controls only. It does
not test recovery from a failed click. Settings confirmed disconnection
after closing the temporary managed browser.

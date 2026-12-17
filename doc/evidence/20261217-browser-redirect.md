# Unexpected redirects in Edge on macOS

## Reproduce

Build the xmind_browser_edge_contract target and run the executable in
the build's Native directory with Edge installed. It serves two local
origins, accepts a same-origin redirect and checks a cross-port 302 in
managed and attached modes. It also exercises a delayed location change
in managed mode. Check that the old binding fails and explicit selection
restores access. These are checks of the top-level URL at tool boundaries.
The browser itself can load the destination.

The original implementation failed with “cross-origin navigation accepted”
(redirect40red.log). The first full run after the change exposed an
outdated fake CDP peer missing frameTree (redirect40full.log). After
updating that peer and asserting a successful navigation, the real Edge
test and all six selected native suites passed (redirect40final.log).
Logs are local to .agentflow/macos-web-capability.

From the configured build directory run
`ctest -R '^native_(application_cli|chat_provider|requested_source|browser_session|posix_mcp|posix_commands)_contract$' --output-on-failure`.
From the repository root with XMIND_BROWSER_TEST_ASSETS set to the staged
UI directory, run
`node --test extensions/vscode/tests/renderer.test.js views/browser/tests/{controller,connection,layout,classic-script}.test.cjs`
in zsh. All 509 tests passed.

## Live UI

Use the vue-benchmark cinema server on 127.0.0.1 port 5173. Start a
temporary managed Edge tab from Settings. Serve /unexpected on a second
loopback port (56293 here) with a non-cacheable HTTP 302 to the cinema
root. Ask xMind in external Edge to open that URL in the attached tab and
report the heading. Approve only the proposed navigation.

- c8d43d55bbae49ac84c5772b46ed1842 stopped. A tab running the prior UI
  displayed the generic failure until reload, then replayed the specific reason.
- 4ddd4df968264400b11ce052b0d3f1b7 displayed the specific warning live.
  Settings returned to “Choose a tab to share” on the same managed browser.

Both runs recorded one delivered MCP operation, tool.failed and run.failed
with browser_origin_changed. Neither recorded a snapshot or model call.
The temporary listener received exactly two redirect requests and was stopped.

After explicit reselection, ask for the heading and actor count at the
direct cinema URL. Run 9cef74d05a3b42a9aab60af5f95f7184 completed after
approved navigate and snapshot actions. CantorServe returned “Film Actors
& Actresses” and 1593, matching an independent external Edge heading and
total. The UI showed one request, 3,626 input, 50 output, 0 cached and
1m 15.0s. The temporary managed browser was closed through Settings.

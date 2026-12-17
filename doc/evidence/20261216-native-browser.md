# Native browser controller on macOS

Trial br1492 on macOS arm64 used the staged source based on b99561d7 and the [existing build setup](20261216-staged-agent-build.md). The source mirror matched all 2,919 selected Git blobs. The input manifest SHA-256 was 13136b5130dc5a15caccd260d8183ba3f21a1d1bdbb3844ddf2984fefb0e67d3 before and after the run. The executable hashes including Microsoft Edge matched after testing.

Build the previous native targets plus xmind_browser_session_contract and xmind_browser_edge_contract with CMake and one job. Run the previous 13 CTest cases plus native_browser_session_contract serially. All 14 passed in 47.27 seconds. The loopback CDP fixture injected unscoped and foreign console events and foreign replies with matching request IDs. Only the selected session's diagnostic metadata survived. A superseded binding could no longer navigate. Detaching left the external browser open.

Run the following from the configured build directory with Edge installed on macOS.

```sh
XMIND_TEST_VISIBLE_EDGE=1 ./Native/xmind_browser_edge_contract
```

The visible managed Edge test passed using a local HTTP fixture and two isolated browser sessions. It covered accessibility, input, frames, shadow DOM, drag, file transfer, dialogs, viewport, screenshot, navigation, tabs and PDF extraction. The fixture's fetch status and console severity were available while its URL path and console argument were absent from diagnostics.

This is component evidence only. The installed runtime stayed unchanged. WebUI requests through CantorServe, real existing-tab authorization and revocation, public search and other operating systems still require separate evidence.

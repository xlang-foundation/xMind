# Native browser controller on macOS

Trial br1492 on macOS arm64 used the staged source based on b99561d7 and the [existing build setup](20261216-staged-agent-build.md). The source mirror matched all 2,919 selected Git blobs. The input manifest SHA-256 was 13136b5130dc5a15caccd260d8183ba3f21a1d1bdbb3844ddf2984fefb0e67d3 before and after the run. The executable hashes including Microsoft Edge matched after testing.

Build the previous native targets plus xmind_browser_session_contract and xmind_browser_edge_contract with CMake and one job. Run the previous 13 CTest cases plus native_browser_session_contract serially. All 14 passed in 47.27 seconds. The loopback CDP fixture injected unscoped and foreign console events and foreign replies with matching request IDs. Only the selected session's diagnostic metadata survived. A superseded binding could no longer navigate. Detaching left the external browser open.

Run the following from the configured build directory with Edge installed on macOS.

```sh
XMIND_TEST_VISIBLE_EDGE=1 ./Native/xmind_browser_edge_contract
```

The visible managed Edge test passed using a local HTTP fixture and two isolated browser sessions. It covered accessibility, input, frames, shadow DOM, drag, file transfer, dialogs, viewport, screenshot, navigation, tabs and PDF extraction. The fixture's fetch status and console severity were available while its URL path and console argument were absent from diagnostics.

This is component evidence only. The installed runtime stayed unchanged. WebUI requests through CantorServe, real existing-tab authorization and revocation, public search and other operating systems still require separate evidence.

## Dropdowns and staged files

Based on fcd94008, rebuild the two browser targets. Run native_browser_session_contract and the visible Edge command above. Trial br1494 passed the new dropdown checks. Trial br1495 failed to compile a new test comparing a JSON binding directly to a C++ string. After extracting the string explicitly, br1496 passed both tests. The input manifest SHA-256 was ecf8adec7eaa615042cbfeca5ff1cb18a37b8b47e5efc25a8a2ca4c6cd455203 before and after the run. Both executable digests and Edge matched.

- Edge selected Female by its visible label and the fixture observed input followed by change. The next snapshot confirmed the selected label. Missing, hidden, disabled, ambiguous and silently replaced options were rejected.
- The loopback fixture rejected malformed padding and 524,289 decoded bytes, preserving the previous binding. Staging 524,288 bytes rotated the binding. Both sizes had the same encoded length.

These checks ran against the rebuilt controller. The separate live WebUI service was left running on its previous binary.

## Recheck controls after focus and pointer movement

On macOS arm64 start from d3754194 with the changes in this commit. Use the staged source mirror and compile xmind_browser_session_contract, xmind_browser_edge_contract and xmind serially. Run native_browser_session_contract via CTest followed by the visible Edge command above. The HTTP fixture uses only local controls and an isolated profile. No provider requests are involved.

- Trial br1564 used the original controller with two new cases. A focus handler queued a microtask that transferred focus to another input. A mouseenter handler replaced a button with an identically labelled button. The fixture recorded both unexpected events, printing `diverted input=1 replaced click=1`. The visible test failed.
- Trial br1565 rechecked the active element and pointer target before dispatch. Both counters became zero. The session and visible Edge tests passed.
- Trial br1566 extended the check to redirected Enter, an explicit key and a field renamed on focus. It required errors for all five invalid actions and no unexpected page events. It also typed into a same-origin iframe and an open shadow tree, checking retained input. Both tests passed. The visible controller exercise continued through drag, upload, download, dialog, mobile viewport, navigation, tabs and PDF. Input manifest d8c4a2c32ab744c51e8defe3001e3c71bad975fafc14f8f799170aa0f9e49d20 and the binary hashes including Edge remained unchanged during validation.

Upgrade1567 installed Mac xmind SHA-256 74e54741863cb77ba71418b1ac7d31037edfe305666cece4b1eed1a687affaf2. The pre-upgrade runs, operations, events and inbox rows matched after restart. External Edge restored the existing server conversation and the approved local cinema preview displayed 1,593 records.

The native controller now checks the focus chain and the same DOM node and coordinates after preparatory events. This reduces exposure to page changes. CDP verification and dispatch are separate commands, so a later race is still possible. These are component tests and a live upgrade check. Attached-tab takeover, changes mid-drag, provider-driven interaction on this build and other OS releases still require evidence.

# Local server admission in Edge and the CLI on macOS

Use the existing managed development server session on port 5173, Default access and external Edge. Send each request separately. The local runtime still uses the configured provider profile for admission. These turns do not generate a model request.

| Input | Run | Observed result |
| --- | --- | --- |
| `/server status 65536 /` | `70f37562b3e84d1daa9ef61a636b51e3` | Failed with server_invalid_command. Edge showed the valid port range and Edit prompt. |
| `/server status 5173 /. No tools.` | `ebc1acc997e24832902acbac31604cd0` | Failed with server_command_restricted. Edge identified the conflict before argument validation. |
| `/server` | `aaca86eab8c3413197944451b29bcdb6` | Help with quoted argument instructions. |
| `/server status 5173 /` | `48f69efe70bc4337b446e80d758b5ef7` | Completed with one tool start, HTTP 200 and the correct preview URL. |

The journal recorded zero tool starts for the first three inputs, zero model starts for all four and no new operation records. Replay both failed runs with `watch RUN_ID --after 0 --jsonl --stop-on-input --diagnostics`. Each exited 1 and returned the corresponding fixed reason and failed state. The managed preview response matched cinema/index.html. The workspace inventory and separate C++ source and binary checks passed.

The initial grouped-1261 build failed due to a test variable name collision. After the rename, grouped-1262 passed 21 selected native tests, including malformed quotes, extra arguments, unavailable browser checks, valid quoted input, denial before launch and the CLI schema. Session-views-1263 passed 1,014 browser and extension tests. The session model checks passed. The Mac build includes the workspace's existing browser integration. Windows, Linux and an installed VS Code client remain unverified for this change.

| Item | SHA-256 |
| --- | --- |
| Native input manifest before and after | c205b89df826b2bb071ad74ccc541a62ab0bb921e5c1fdd97968a275129f8b99 |
| Renderer input manifest before and after | 7163c1c2586f298c9d456cc27e0fd76108bc8c2690f82c173d39697289c3600e |
| Installed xmind | f96599ce59df6a28db724987e53b8643495f914c73f433eff81b7e99610da239 |
| Served chat.js | e8d761a0e7170f51219e0470cce5ce57ea352aa98d9969b2e252a5917a905883 |

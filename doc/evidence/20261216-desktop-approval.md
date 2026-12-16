# Desktop access checks through the Mac coding agent

On December 16, 2026, the existing Vue benchmark was served at the local Edge UI using Default access and CantorServe gpt-oss-120b-4080x2. The integrated backend SHA-256 was `608a7130822478f021760553d1b00ec544ac53001c8a15712fd58b8c76296b74`. The matching peer SHA-256 was `cc7d202713a815bf48d528f2434aaf36c7026c9fa89f64f3948a9ad5db23078d`. The owner supplied no desktop document and did not change OS permissions. Use [the read-only peer setup](../desktop-mcp.md) to reproduce.

## Real Edge conversation

> Check your desktop access on this Mac using the desktop_use status action. Tell me whether Accessibility is granted, a document is selected, and typing is enabled. Do not change permissions or run shell commands.

Deny the proposed permission check. Run `e84c4384e9b447ec8b4e4ec7a3c9ab08` recorded one operation.denied, no operation.executing and run.cancelled at 74206. The CLI reported one denied mcp_tool operation. The model request used 3,931 input and 29 output tokens with zero cached. The peer can start to negotiate its schema before approval. This denial prevented invocation.

> Please retry the desktop_use status check on this Mac and report the three settings from the actual tool result. Do not change anything.

Confirm the new approval describes the macOS Accessibility status check, then allow only that action. Run `4768af7da38a4693b0df41fd6080eadf` recorded one admission, one ready, one executing and one successful operation. Operation `6d738c3c443016ed2561f7d53bbe7520` returned false for accessibility, bound and input_enabled. The answer accurately reported all three. Two requests used 7,955 input and 69 output tokens, 0 cached, 8,024 total over 141.4 seconds.

Using the application client with the watch schema, detach at provider traffic 74214 and resume through 74274. Replay from zero matched all 68 events excluding observation times. The CLI outcomes command returned one succeeded mcp_tool operation. The two run IDs and operations stayed distinct.

The first build showed a generic successful MCP dispatch in Activity. After adding a receipt view, restart the idle service and reload Edge. Open Review on the retry. The result was “Accessibility not granted · No document bound · Typing disabled”. The [isolated editor procedure](20261216-installed-handoff.md) with the local unsigned Apple Silicon 0.1.103 VSIX restored the same run, answer, metrics and saved permission line. The archive hash was `3d340d4aadec5192965bfda4d7e586ea303f49f881f5f69c96d61d0608afdf6e`. All 25 entries matched after excluding installation metadata. After manual Quit the launcher returned 1, the extension host logged exit 0, and the temporary pipe and development manifest were absent.

## Regression checks

- The existing integrated Mac checkout included earlier browser changes. Trial 1051 passed 16 selected native checks, including the independent stdio driver, native MCP discovery, argument validation, unavailable target and rejected input. Session model isolation and persistence passed separately. The selected Vue inputs remained unchanged and the restored managed preview matched its HTML.
- Trial 1055 substituted staged versions of modified tracked Native files in the existing build mirror, then restored the integrated sources. Eight checks passed for the desktop, POSIX MCP client, source, CLI, command and edit replay targets. Trial 1063 passed all 16 selected checks after restoration. Both rebuilt executables matched the installed binaries byte for byte. This was not a clean clone or a platform release test.
- Trials 1049 and 1057 reproduced missing desktop labels and missing result presentation. Trial 1058 passed the three focused tests. Trial 1059 passed 998 of 998 browser and extension tests with [the embedded runtime](20261216-command-recovery.md). The renderer rejects mismatched operations, requests, configuration revisions and malformed or unexpected result fields. Test inputs matched before and after execution.
- Logs are under the existing .agentflow/macos-web-capability directory. The peer status result concerns this environment. A different user or signed package can have different OS permissions.

No real editor input, screenshot, save or reopen was performed. Document inspection was tested with controlled fixtures and denied access. Windows and Linux desktop integration and the complete R10 workflow are still open.

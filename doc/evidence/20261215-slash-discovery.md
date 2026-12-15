# Slash discovery · macOS arm64 · 2026-12-15

Partial evidence for R2 and R11. This covers the working copy on top of 2481415b. It includes earlier uncommitted runtime and frontend changes. A clean source checkout and other platforms remain unqualified.

## Reproduction in external Edge

1. Open the authenticated local xMind UI with the existing vue-benchmark workspace. Inspect the selected run. Type a slash at the beginning of the empty composer. The deployed Mac build offered Activity, Metrics, Files, Changes and Server.
2. Filter with `/ser`. Enter filled `/server ` and offered start, status, restart and stop. The managed browser check and input commands were absent because their peer was not enabled. Clicking start filled the draft without starting a run.
3. Supply the benchmark server arguments and submit explicitly. Run 0c5e5f093070ed9fb2810667ada53bac started the server. Arrow Down and Tab selected status. Adding 5173 and submitting returned HTTP 200 in 82681d17222aaaf92ba8b38e099be521. Escape preserved the slash and dismissed the list. These two runs preceded the panel shortcuts.
4. After deploying the panel shortcuts the managed server was restored by 4d2eab70291f017d0796782f928943c2. Filter to each of `/metrics`, `/files`, `/changes` and `/activity`. Enter only filled the composer. Open selected the corresponding tab. Activity still showed the same completed run. The journal showed no additional run and zero model calls in that server run. Served stars.json matched the workspace file byte for byte.

## Controlled checks

The native application CLI and chat provider contracts passed. Node's test runner passed 514 cases across the VS Code client, renderer and extension-host suites and browser controller, layout and classic-script suites. The host harness exercises a simulated VS Code API. It does not qualify the installed IDE. The first wider run exposed a Windows-specific attachment fixture and client membership check. The corrected test uses the host path convention and checks the original queued file path, identity and membership revision. Negative membership cases reject cross-platform identities, relative paths and traversal.

The POSIX direct agent still rejects prompt file attachments. A passing client fixture does not demonstrate backend attachment support. Workspace catalogue routes still require Windows. Public skill and MCP prompt completion, CLI parity and multi-platform real-host verification remain open.

## Deployed SHA-256

| Artifact | Digest |
| --- | --- |
| Native/xmind | 0c9c09eba8b8d1718eaab76cd2d5772313276a144fdc35150332ec4e899ee0c5 |
| chat.js | 812da9a8a65b5abdba119fe1d8aecb4a264e675efbd192cecbd57a53646b6b48 |
| chat.css | 35a7342ac4b5f3566035033811bf5ec16c04874a2783cf745f070a578efc511a |
| browser.js | c3b1d5691562bc2d1b2c3fa5f05ad408480ca0c3905ea4631b8afb8e3138de7a |
| client.js | aa33139bafd37d9bb644b9dbdf859e0f00f39277d0f5146ca56df153a80e553e |

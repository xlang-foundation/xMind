# Checking the SDK in the staged Windows package

The local incremental staging command updated the runtime DLL and checked
the modules but left the previous helper in `build/Release`. The package
at `0cfd0f88` passed its 1,730-entry manifest check. The helper matched the
value in that manifest. A separate comparison against the runtime directory
in the build's CMake cache found the following mismatch.

| File | SHA-256 |
| --- | --- |
| Previous packaged xlang3.exe | `ea15706c01d66697af945230724594fcb3d20e9384b4aa36c63429ddbfa8a725` |
| Configured SDK xlang3.exe | `63d6fc67ae9fd12bea3fae5a5133991de266be944548f88763ece0252a157e2a` |
| Runtime DLL at both locations | `fef9636965be05f5a5e504e18de65969fb80d86c6f2ad1064ec12e17ee4b4c7d` |

The helper is the paired process tool offered to workspaces that allow
shell commands. The xMind owner uses the embedded runtime DLL. The
mismatch alone does not establish that a model request or command failed.
The existing repository staging script copies both files when given an
SDK directory. The error was in the separate local Windows staging step.

The [read-only verifier](../../Tools/verify-windows-sdk.ps1) rejected that
original package with `Package differs from the configured xlang3 SDK:
xlang3.exe`. It takes the SDK path directly from CMake, checks the helper,
DLL and SDK module hashes and checks for unexpected native modules.

## Corrected package

For `9397284e`, the local staging step copied the configured SDK helper
alongside the DLL and updated the provenance and manifest. Only
`xlang3.exe` and `provenance.json` changed inside the 1,730-entry file
list. The new manifest passed in full and all 31 SDK files matched.
The x64 Release xMind executable kept its ten embedded PNG frames and
SHA-256 `00d57fc2e0665f7b35f2cbade481edf811d508f47bef67ebe000a30b0ae52049`.
The new package manifest SHA-256 was
`dd6b242fdfb08596b0ce64d7ea365433929ed95a719c5d817c7d93ee42245803`.

The incremental build and validation inventory now includes the selected
SDK helper and verifier. All 96 native Windows tests passed serially in
160.52 seconds. The 101 Node registrations remained excluded by request.
All 7,738 validation paths and hashes matched before and after. Inventory
SHA-256 was `945249690750f98c443d016437c19b2c8d857fe825cfc3db637bfb270e6a2416`.

The corrected `build/Release/xlang3.exe` ran the staged web adapter with
`views/browser/tests/workspace_scope.py`. All 18 workspace header and
7 storage review cases passed. The adapter inventory matched before and
after with SHA-256
`3a3ac7a2abb1a887bddf6a4a7f211bd947fccd9d68538ad0cd938b760586d72f`.
This test used a recording transport. It did not open a browser, start
xMind Server or perform a model request. No xMind process or service
registration was present after validation.

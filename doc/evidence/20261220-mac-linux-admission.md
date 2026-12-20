# Mac and Linux application admission and editor handoff

## Mac, December 20 UTC

Installed the external darwin-arm64 VSIX 0.1.153 into the isolated
benchmark profile using the [extension procedure](20261215-installed-external-vsix.md).
The archive SHA-256 was
`a5c169a762f6db3813d96aaecd32cd11fcf7482bb941fd61ee15e94b4a7eb7ea`.
All 25 packaged files verified. The real VS Code extension test host used
mock keychain storage and a private pipe. The main service stayed online.
A newly generated token was correctly denied by the existing service.
A fresh isolated service then reported uncertain submission on an empty
provider list. See the regression below.

For the handoff, use a private snapshot of the idle benchmark database,
the existing Vue workspace, Default permissions, approved web commands
and an unused loopback port. This test used the pre-fix native host.
The session ID was `d7d1e4607cd4209f0707a9d492cc6fff`.

1. Submit request `bridge992` through protocol 1 exec with the prompt
   `/server start 5189 /package.json node node_modules/serve/build/main.js --no-clipboard --no-port-switching -l tcp://127.0.0.1:5189 packages/shared`.
   CLI exited 4 at cursor 137879. Headless Microsoft Edge 159.0.4402.72
   showed the matching operation `c6b3d7be4e0b076fc58d0edf6e947beb`.
   Review the literal arguments and allow only that command.
   The HTTP response matched packages/shared/package.json byte for byte.
2. In the installed xMind sidebar check the selected session and send
   `/server status 5189` followed by `/server stop 5189`. Status returned
   HTTP 200 and the listener disappeared. All three turns completed locally.
3. Ask from the same sidebar for compilerOptions.target and module from
   the root tsconfig.json without edits or commands. Run
   `3aeb20a7eaed4d958dc88ce4db95b87a` failed. Both clients displayed
   HTTP 503 for CantorServe gpt-oss-120b-4080x2. CLI usage recorded four
   turns, one failure, one request, 30,079 ms model time, 49,832 ms total
   and unknown input, output and cache counts. No live answer was verified.
   The isolated runtime and editor were stopped.

## Regression checks

The first fix still returned exit 7 because the POSIX availability check
also requires a model. Check health first, then configuration, then
availability. Preserve receipt replay and existing key diagnostics.
Run Native/tests/posix_session_model.mjs against the rebuilt binary
using the arguments at the top of that file. On Mac both single and
dual workspace runs passed after supplying the mandatory workspace header
on event reconnects. The missing header previously caused HTTP 409.
The fresh provider case requires exit 1, no stdout and a specific error.
Run Native/tests/application_cli_contract.mjs with the binary, modules
and standard library to check the caller and redaction.

Linux used the existing diskless ARM64 6.12.115-0-virt VM and an incremental
relink of the CLI and HTTP objects. Use the session_model and application_cli
scenarios in Tools/check-linux-web.zsh with --contracts. The first two
partial application images lacked a client module and a test dependency.
The final image includes the contract files and validator dependencies.

| Artifact | SHA-256 |
| --- | --- |
| Mac executable | 5edf7d04ead734062bc6233a6fa2b6a2cf9aa95066f71d6c9a11dd413fa632b9 |
| Linux executable | c2167f8f98af5a218b63a4eff0b86ae5b50c9490c6eb9a72d462c1c58ae31d08 |
| Linux session image | 2e698d3fe093a9d9a210e9dd91f853dbebb28eb8dccff742b4df1f6241d366c8 |
| Linux application image | 24a409e1bd9f2016f4dade54c1a8735b82f19ef52d597950941c7d6c3c035d65 |

Both Linux scenarios returned status 0 and XMIND GUEST PASS. The Mac
application contract passed via CTest and directly with the repository
client. These checks do not establish live inference or release readiness.

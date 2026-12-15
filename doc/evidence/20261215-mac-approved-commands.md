# Approved commands and an Edge follow-up on macOS arm64

## Reproduce the isolated checks

Use the embedded xlang3 build, matching runtime package and UI assets, Node,
AJV and the existing Vue benchmark. Set P to the absolute binary path,
PKG to the runtime package root, UI to the staged assets, W to the benchmark
and AJV to its installed validator module. Run from the checkout root.

```sh
set -e
ctest --test-dir "$BUILD" --output-on-failure -R '^(native_requested_source_contract|native_posix_commands_contract|native_posix_owner_loss_contract|model_request_contract|native_secret_protection_contract|xlang_repository_contract|native_session_inbox_contract)$'
node Tools/check-approval-restart.mjs "$P" "$PKG" "$UI" "$W"
for mode in --disabled --executing --completed --model
do
  node Tools/check-approval-restart.mjs "$P" "$PKG" "$UI" "$W" "$mode"
done
node Tools/check-default-provider.mjs "$P" "$PKG" "$UI" "$W"
node Native/tests/application_cli_contract.mjs "$P" "$PKG/modules" "$PKG/stdlib" "$UI" "$W" "$PKG/packages" "$AJV" "$PKG/web"
node --test extensions/vscode/tests/renderer.test.js
```

The staged code tree before documentation was
`881dd383fe9658acfd4fdc626ebdb4f29f9c2891`. All seven selected native tests,
five restart cases, default-provider and application CLI checks passed.
The renderer passed 172 of 172 tests. The isolated binary SHA-256 was
`753fe2a17984b21c232ecea270bf078997bc79cfc3bc5b0da33d8b5a9a778f16`.

The restart checks use disposable databases and synthetic credentials.
Disabled commands stayed local. Restart invalidated stale approvals and a
fresh denial prevented execution. Interruptions during execution and after
completion recorded uncertainty without replay. A surviving test listener
can occupy its port until its ten-second lifetime expires. The model
interruption case uses a local provider fixture.

## Installed development build

The Mac service also needed the pending browser and MCP changes. The first
overlay retained stale build objects, so that result was discarded. A forced
147-step rebuild produced a signature-verified executable with SHA-256
`b1855e5772189d04fbb1f2e1125ad01ce957b950e8a6df6098bf143a2cda3ffb`.
The linker warned about duplicate libraries. The integrated suite passed
the checks above plus native_browser_session_contract and
native_posix_mcp_contract, with 180 of 180 renderer tests passing. This
build includes local changes outside the staged tree. Keep its results
separate from release evidence for a clean checkout.

## Live checks in the existing Vue benchmark

1. Confirm the service is idle and the preview belongs to this session.
   Stop the preview through the CLI, retain the previous executable and UI,
   update the service, then review and approve the original launch in the
   same session. The launch prompt was
   `/server start 5173 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5173`.
2. Open the same conversation in external Edge and send
   `/server status 5173 /`. Expect HTTP 200 and verify independently with
   `curl -fsS http://127.0.0.1:5173/ | cmp - "$W/cinema/index.html"`.
   The comparison passed. Stop, start and status each completed with one
   tool and zero model calls. The status run was
   `ba6de42ea3d244118bc59f21a4b2e036`.
3. In the existing C++ conversation, select CantorServe Chat
   `gpt-oss-120b-4080x2` and send the following once in Edge.

> Please read intervals.mk and intervals.hpp. What is the name of the unit test executable and which function does the header define? No edits or commands.

Follow the accepted run with
`xmind --port "$PORT" watch "$RUN_ID" --after 0 --jsonl` from a parent
process. Run `6fac2a70ff70451e86ae2d8f8363e6aa` emitted two completed
`read_file` events and completed at sequence 36967. The persisted tool
arguments identified both requested paths. Both file hashes stayed unchanged.
The answer matched the Makefile output name `intervals_test` and the header
function `covered`. Edge and the CLI reported one request with 1,762 input,
118 output, zero cached and 1,880 total tokens. Edge showed 44.91 seconds.
The provider explicitly reported zero cached tokens.

This check covers read-only inference and a separately approved preview.
It does not establish cross-platform release or installed extension parity.

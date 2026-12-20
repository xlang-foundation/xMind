# macOS and Linux provider protocol checks

The Linux guest now runs the existing Anthropic and Gemini stream tests
and the Responses request and stream tests alongside the six checks in
[the earlier run](20261219-linux-x64-editor.md). These use synthetic
input to exercise the native decoders, including malformed or incomplete
tool calls. They require no provider credentials.

| Target | Native contracts | Edge on the Mac |
| --- | --- | --- |
| macOS ARM64 | 9 passed | Passed |
| Linux ARM64 VM | 9 passed | Passed |
| Linux x64 under QEMU user mode in the ARM64 VM | 9 passed | Backend untested |

Both Linux runs produced nine zero exit statuses in order and a final
guest pass marker. Two preliminary x64 builds failed at link time.
The stream tests needed model_stream.cpp for protocol diagnostics and
Responses needed model_request.cpp for request serialization.
The runner now links these dependencies on both architectures.

## Reproduce

Use the [same guest prerequisites](20261219-linux-x64-editor.md) and an
existing Mac build. Run from the repository root.

```zsh
set -e
zsh Tools/check-linux-arm64.zsh "$d" "$zig" "$kernel"
zsh Tools/check-linux-arm64.zsh "$d" "$zig" "$kernel" --emulate-x64
ctest --test-dir "$build" -R '^(native_(requested_source|json_schema|cli_plan_review|mcp_wire|anthropic_stream|gemini_stream|responses_protocol)|model_stream_protocol)_contract$' --output-on-failure
clang++ -std=c++20 -O1 -I Native/include -I Native/third_party Native/tests/foreground_guard_contract.cpp -o "$d/foreground948"
"$d/foreground948"
```

For Edge use the [web test setup](20261219-linux-mac-edge.md) with
the current Linux executable and UI assets. Edge 159.0.4402.72 on
macOS checked both ARM64 servers for session establishment, workspace
selection, draft entry, Activity and Metrics. The test leaves the draft
unsent. The Mac served the same chat.js as the repository.

| Local archive | SHA-256 |
| --- | --- |
| guest-20261220T063045Z-3551.cpio (x64) | c615d8470b59d02b137596eb20b8b2f908a6139ce1f97dab10e9ef3f56395105 |
| guest-20261220T063046Z-3567.cpio (ARM64) | 6e90ffe9a669780d1c931d87146e65304753fd3097d565565e5eac3b221b122d |
| ui949.cpio (ARM64 web) | 1e2c1df0bb598db848175819fdebce7e1cd7af833cb76e6ed1a1f374349a970b |

CantorServe's portal reported a broker call failure on sign-in after
the earlier Vue request returned HTTP 503. This does not establish
the cause of the inference failure. Live multi-turn recovery remains open.

The macOS editor and browser suite passed 1,230 tests with no skips
or failures (browser949.log). Use the existing staged assets, portable
runtime and native ASGI fixture.

```zsh
export XMIND_BROWSER_TEST_RUNTIME="$d/Portable xMind"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

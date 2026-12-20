# Provider stream failures in request metrics

The [mixed restart trial](20261219-mixed-restart.md) recorded two
different failures in the same Mac session. External Edge on this Mac
originally labeled turn 30 “Invalid provider response” despite a specific
stream error in Activity. Turn 31 already showed HTTP 503. The repository
omitted the known stream code when projecting the last attempt. The
scoped CLI and editor renderer tests also failed before the fix.

## Saved session verification

The rebuilt runtime uses the public watch allowlist on the terminal
failure and binds the code only to the adjacent failed attempt. The CLI
independently filters the diagnostic from its backend and requires
matching turn and request failures. Unknown codes and provider messages
stay out of the report. The CLI's default JSON shape is unchanged.

Restart the idle local service with its original workspace and profile.
In Edge reopen the session in [the receipts](20261219-stream-metrics.receipts),
select Metrics, expand turns 30 and 31, and open Incomplete token counts.
The stream error and HTTP failure appear separately in the request rows
and links. Both requests show unavailable counts and first-token time.
The partial totals, five requests and 31 turns matched the pre-upgrade
display. Ordered database snapshots matched for both workspaces. No
provider request or workspace action was replayed.

On Mac, an isolated service loaded a private temporary copy of the
pre-upgrade journal, with fresh local authentication and no provider key
access required. The CLI checked scoped capabilities, then queried usage
with and without diagnostics. Both JSON reports validated against
[the schema](../session-usage-v1.schema.json). Only diagnostic mode
identified chat_stream_error and HTTP 503 on the two separate requests.
The temporary copy, test key and SQLite sidecars were removed.

## Repeatable tests

Use the configured xLang3 build and browser fixture from
[the Mac setup](20261217-editor-auth.md). Point the browser assets at
the current build including the shared renderer.

```sh
cmake --build "$build" --parallel 2
XMIND_TEST_CMAKE="$(command -v cmake)" XMIND_TEST_NINJA="$(command -v ninja)" \
  ctest --test-dir "$build" -j3 --output-on-failure
export XMIND_BROWSER_TEST_RUNTIME="$d/Portable xMind"
export XMIND_BROWSER_TEST_HOST="$build/Native/xmind_browser_asgi_fixture"
export XMIND_BROWSER_TEST_ASSETS="$d/ui"
node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

An initial browser invocation omitted the fixture settings and asset
directory. Both configured runs passed. On Linux ARM64 use the
[journal guest](20261219-linux-arm64-journal.md) for repository and
the contracts mode of [check-linux-web.zsh](../../Tools/check-linux-web.zsh)
for the other eleven scenarios. This run overlaid the rebuilt binaries,
CLI test and schema on verified archives. The repository test exhausted
disk space in the larger archive. The same executable passed in the
smaller journal image. The application CLI validated diagnostics on both
platforms, including private and mismatched codes, a preceding request,
and invalid schema combinations. Editor coverage used the renderer and
extension tests. Installed editor and packaged release qualification
remain separate. The live broker continued reporting errors.

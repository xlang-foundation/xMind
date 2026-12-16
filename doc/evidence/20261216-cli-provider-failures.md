# Human CLI provider failures and unavailable Send — 2026-12-16

On macOS arm64 the console now derives HTTP guidance from the filtered watch payload. A provider's absolute retry time, when present and valid for 429 or 503, remains fixed across replay. No inference, submission or automatic retry is initiated by observing a failed run.

## Reproduction

Use the native build configured with the paired xlang3 runtime and Node. Run serially.

```sh
cmake --build "$B" --target xmind_server xmind_cli xmind agentflow_chat_provider_contract -j1
ctest --test-dir "$B" -j1 --output-on-failure -R '^native_(application_cli|cli_output|http_cli|chat_provider)_contract$'
```

The real console reads synthetic failure events from a loopback peer. Twelve HTTP cases cover reported quota vs rate limiting, unclassified 429, model or service unavailability, authentication and permission failures, context overflow, absent model, unsupported capability and a generic error. The fixture checks UTC times at the epoch, leap day and upper bound. It rejects invalid times, mismatched codes, arbitrary backend reasons, terminal escapes and provider body text in the diagnostic. Human failure exits 1 with empty stdout. This tests rendering of supplied fields. Individual provider adapters can supply fewer fields.

The standalone server test starts without a workspace or model. HTTP and CLI must agree on process profiles. Windows retains bounded shell and paired xlang3 checks. The POSIX inspection server must expose no executable profiles. POST /v1/runs without authorization returns 401. The authenticated request returns 503 with the executor unavailable detail. Lookup returns 404 for that run and the session's run list stays empty. Restart and shared history assertions continue in the same test.

## Attempts in the existing Mac benchmark area

- 1370 passed on a previous standalone CLI binary. Rebuilding from the current sources in 1371 exposed a stale assertion requiring untrusted failure text. The replacement requires a visible failure and verifies redaction. 1372 passed the focused renderer fixture.
- 1373 passed three of four checks. The HTTP test expected a Windows shell on macOS. After platform-specific catalog assertions, 1374 passed three of four and exposed a missing admission route when the executor was absent (404 instead of 503).
- 1375 passed the focused HTTP test after adding guarded unavailable admission. The server still creates no execution capability.
- 1376 passed all four selected tests in 34.11 seconds. The 21,901-entry inventory spanning working and staged build inputs, tools and paired runtime compared equal before and after, as did all four executable hashes.

The tested binaries include existing integrated worktree changes. These controlled checks cover the local Mac build. Live CantorServe fault reproduction, Edge interaction, Windows and Linux execution and release installation remain separate checks.

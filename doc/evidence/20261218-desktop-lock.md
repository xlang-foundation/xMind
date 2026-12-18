# Desktop MCP while the Mac is locked

macOS 26.7.3 arm64, Node 26.12.0. The console was already locked.
CoreGraphics reported the session on console, login complete and the screen
locked. The desktop peer lacked Accessibility permission. No OS permission
change, editor launch, clipboard use, capture or text insertion was attempted.

## Reproduction

Use the existing Mac build area and run the test from its Native directory.
The test owns a temporary empty file and removes it on completion.

```sh
node "$XMIND_SOURCE/Native/tests/desktop_mcp_contract.mjs" "$PWD/xmind_desktop_mcp" --expect-inactive
```

Peer cc7d202713a815bf48d528f2434aaf36c7026c9fa89f64f3948a9ad5db23078d
returned accessibility_denied and failed the locked-session assertion.
This showed a missing distinction. It did not demonstrate unauthorized input.

Candidate hashes (SHA-256)

- xmind_desktop_mcp 3bf4c5400e16a2ff906971bdf58f13473d2942683a7eb92a92b43c8f88cdabeb
- xmind 2a277348e86212d00be87b8c0b2d2530b636c261ffd0b2da023b3e673495c942
- chat.js 62dbbc0af6233b30a7d95c021921c69756c8cf6a8439b092bfa344a07bc4f431

The candidate passed the locked-session assertion. The read-only agent
returned available false with reason session_unavailable. Standalone
inspection returned the same error, including when insertion was configured.
Status in that mode reported input_enabled false. No ticket was returned.
The fixture remained empty. The separate native control test simulates
an active session, loss during inspection, lock after ticket issue,
observed lock or permission loss followed by recovery, and loss after
dispatch. Only the simulated post-dispatch case attempted input. It
returned input_outcome_uncertain and could not repeat the effect.

## Integration checks

The existing Mac build mirror passed eight CTest contracts covering desktop
control, desktop MCP, discovery, requested source, CLI, POSIX MCP negotiation,
dispatch and the chat provider. The desktop subset passed again after adding
the explicit positive-session test option. Compiler warnings remain.
These tests used the existing build mirror and are not a clean build of
all uncommitted worktree changes.

```sh
ctest --test-dir "$BUILD" -R '^native_(desktop_.*|posix_mcp.*|chat_provider|requested_source|application_cli)_contract$' --output-on-failure
node Native/tests/mcp_access_cli_contract.mjs "$BUILD/Native/xmind" "$SDK" "$ASSETS" "$VUE" "$SCRATCH"
node Native/tests/mcp_recovery_cli_contract.mjs "$BUILD/Native" "$SDK"
node --test extensions/vscode/tests/renderer.test.js
XMIND_BROWSER_TEST_ASSETS="$ASSETS" node --test views/browser/tests/classic-script.test.cjs views/browser/tests/connection.test.cjs
```

The MCP access and recovery checks passed across the command line,
interactive chat and editor client. Revocation superseded delayed discovery.
A disconnected peer remained quarantined. The 298 renderer and 90 browser
tests passed. The renderer accepts the new reason only for a matching receipt.

The candidate served the exact chat.js bytes over a separate loopback
port using a private SQLite backup. The [usage and outcome checks](20261218-host-ledger-recovery.md)
again matched the seven-turn session, including the expired edit and both
94-test runs. The 1,175-turn session retained 110 reported totals out of
113 requests. The existing runtime and preview were left running.

## Open checks

Run the same native peer test with --expect-active after unlocking.
The lock indicator is an optional session dictionary entry. Missing session
metadata, a different user, an incomplete login or being off console stop
inspection. An otherwise valid session with no lock entry is treated as active.
Polling cannot detect a lock and unlock entirely between observations.
Verify a real focus change, takeover, save and reopen separately with
authorized Accessibility access. The candidate has not replaced the
live binary pair. The new message has not been observed live in Edge.
Windows and Linux desktop adapters remain open.

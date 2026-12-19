# CLI access to registered workspaces

The POSIX host ran one loopback API listener for its primary Vue project.
Secondary projects used embedded handlers for browser requests. CLI
verification compared xlang3 with the primary workspace metadata and
could not reach the existing xlang3 session.

The launcher now mounts registered secondary backends on that same
authenticated API socket. No browser selection, extra port, directory
registration, new database or permission grant is required to reconnect.
Only the initial metadata check can select a route. The client derives
the workspace ID from the directory and pins the route and authority.
The mounted path stays outside the browser's in-process route table.
The secondary server still performs its own admission checks.

## Two-workspace fixture

Use the existing private build directory for the temporary databases
and the same two project roots as the [browser workspace test](20261218-posix-workspaces.md).
The fixture uses a local dummy provider and creates no project files.

```sh
node "$root/Native/tests/posix_session_model.mjs" "$build/Native/xmind" "$sdk/modules" "$sdk/lib/python3.14" "$d/ui" "$w" "$sdk/lib/worldsense-site-packages" "$root/views/browser" "$w/xlang3"
```

The first attempt passed on startup but wrongly expected one primary
session after restart. The existing independent conversation had also
been created. The assertion now compares both exact IDs on restart.
The final test checked workspace discovery, CLI creation and deletion of
a disposable session, access from the browser, refusal of an unregistered
directory, persistence of the second project's selection, and no change
to the first project's sessions. Missing authentication returned 401.
An Origin on the socket with a valid local credential returned 403. The
browser adapter could not reach the mounted route and returned 404.

## Existing CantorServe session after Mac restart

The isolated incremental build passed all 60 tests on macOS arm64 in
35.87 s. The idle listener restarted with executable SHA-256
`805991b7459fd4fc99f5495698941737fcbd56a316b82de5845a85e2226bed90`.
A one-time child inherited the fresh loopback credential and used the
API port. The verification did not read or change the provider key, grant
access, submit a prompt or rerun a command in the live session.

```sh
node Tools/check-session-usage.mjs "$build/Native/xmind" "$port" "$w/xlang3" 7dc7455be8a9659eeed4fce14d94a429 --outcomes
```

The application client and CLI matched all 67 terminal turns and 27
operations with no denied outcomes. The primary Vue workspace refused
the secondary run lookup. External headless Edge reopened the xlang3
session on Default and loaded the same last run. The independent browser
usage check and CLI agreed on 176 requests, 23 retries, 20 failed turns
and three cancellations. Both reported 13,730,613 ms of model time and
15,375,698 ms of turn time. Reported lower bounds were 614,884 input,
25,335 output, 640,219 total and zero cached input. Only 173 requests
had a reported total. The lower bound does not prove no cache use.

For [the earlier Edge turn](20261219-final-verification.md)
`83ef22e162a04b99ba571d037e847855`, readTurnOutcomes matched operation
`e9a648dfad68aa16db0a8e5dde8a0b85`. The completed turn and successful
process dispatch contained a failed CTest command. The process exited
8 after 13,723 ms with 52 passed, 10 failed and zero skipped out of 62.

## Portability

The first Windows GNU x64 compile found an existing missing capture of
the server instance in the bound operation list and a multi-character
literal in the A2A credential clearing code. The handler now explicitly
captures the instance and the buffer uses a null character. Zig 0.15.2
compiled the HTTP server and console transport for Windows GNU x64,
Linux GNU 2.35 x64 and Linux GNU 2.35 arm64. Both Linux targets also
compiled posix_web. Object formats and hashes were checked. No linking
or execution on those targets was verified. Windows uses its own
workspace registry. VS Code attachment and live cross-client submission
remain unverified by this test.

After the Windows fixes, the rebuilt Mac executable had the same SHA-256
as the deployed binary. The two-workspace fixture passed both startups
again and the full Mac suite passed 60/60 in 35.26 s.

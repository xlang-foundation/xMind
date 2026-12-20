# Preview ownership, restart and shutdown

Microsoft Edge 159.0.4402.72 on the Mac exercised the native Mac and
Linux ARM64 guest runtimes. A controlled TLS model requested real
`dev_server` operations. The Node preview was a temporary test fixture
in the Vue benchmark. It returned a per-test marker and its process ID
at /preview. The fixture did not serve workspace files.

| Runtime and log stem | Owner | Other chat | First PID | Replacement PID |
| --- | --- | --- | --- | --- |
| macOS switch1330 | d50c59ab2941fe64f3075b7bbbdf4664 | 4cd626775d5273ae72fbd0decb01fc89 | 87465 | 87468 |
| Linux switch1331.handoff-server | 3becd3384ae135c2140658c9b65d6299 | d4ef060570d4d99cf026c50363b4e921 | 455 | 656 |

1. Edge reviewed the Node executable, literal arguments, loopback URL
   and action before allowing start and restart. It checked the answer
   after every reload and the preview link during the running turns.
2. A second conversation submitted `/server stop 45628`. Edge displayed
   an ownership error and the journal recorded `no_server_in_session`.
   No process operation was created for the second conversation.
3. The owner asked for status, restart and stop. Independent HTTP GETs
   verified the marker, retained PID after the other session's request
   and new PID after restart. The first PID no longer existed after
   restart. After stop, the replacement PID was gone and the TCP
   connection was refused. Both process receipts recorded retirement.
4. CLI diagnostics recorded two requests in each of four owner turns.
   The two approved process operations matched the HTTP PIDs. The Mac
   fixture was removed and the before/after Git checks matched.

## Repeat

In the private benchmark state directory, with port 45628 free, use
`node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" server`
with the controlled handoff executable, SDK bin and browser sources.
For the guest use `handoff-server` in
[the Linux launcher](../../Tools/check-linux-web.zsh). Require matching
SERVER EDGE PASS and SERVER JOURNAL PASS IDs and a distinct SERVER
ISOLATION ID. [Scenario source](../../Tools/server-handoff.mjs).

Mac 1328 passed the single-session case. Mac 1329 recorded the correct
denial but timed out selecting the hidden session dropdown. The final
tests use the visible sidebar. The combined input manifest verified
3,114 entries. Mac executable SHA-256 was
`3eccad8268fbb28769603036aa3236c748c77ee1719453329838839c6fd9639b`
and Linux was
`ba6c1ba1c2a4f7475c757f281cc61a1b50d5951a6beebd9d515c0861306d0176`.

This verifies normal ownership and shutdown with controlled tool
choices. It does not establish crash recovery or live model behavior.
The separate Edge discovery probe 1327 returned HTTP 504 in 30,464 ms.
Send remained enabled and the selected model stayed unchanged.

## Runtime crash after the preview turn completes

Run the same Mac launcher with `server-crash` or the Linux contracts
launcher with `handoff-server-crash`. The disposable backend receives
SIGKILL only after SQLite shows a completed turn with an executing
server operation and an independent HTTP read matches the preview
marker and PID. Check SERVER RETIRED, SERVER CRASH EDGE PASS and
SERVER CRASH JOURNAL PASS.

| Runtime | Session | Operation | PID |
| --- | --- | --- | --- |
| Mac 1336 | 0b6c3d0b2d047cd53877bf055ccbca88 | 39bf6c29a76f26193ce4459ef68355bf | 88071 |
| Linux ARM64 1337 | 18a32b43ba70c042c9914c43602fc908 | 684c36016cb42546f116daf605a14934 | 459 |

Both processes disappeared and the port refused new connections before
backend restart and again after the follow-up. The original completed
turn remained intact. Its operation became uncertain with reason
`server_restart`. The external observer could verify process exit.
The restarted service could not independently establish the outcome.

Edge checked the warning after two reloads, then clicked **Draft status
check** with existing text and verified the draft survived. With the
composer clear it produced exactly `/server status 45628`. Explicit
Send returned `no_server_in_session`. Only the original two model
requests and one process operation were recorded. No restart or second
launch occurred. The historical path was omitted from the check.

Mac 1332 originally looked for a collapsed action list. Single actions
use an expanded section. Mac 1333 and Linux 1334 passed with the corrected
selector before adding the status draft control.

The ordinary two-chat lifecycle passed again with the new renderer on
Mac 1338 and Linux 1337. All 1,273 browser and editor tests passed with
zero skips (suites1339.log). The Mac development service returned the
tested scripts byte for byte after restart. Edge 159.0.4402.72 verified
the workspace, composer, session, Activity and Metrics (mac1340.result).
These cases use the controlled peer. They cover the foreground Node
preview process and do not establish recovery of detached daemons.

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

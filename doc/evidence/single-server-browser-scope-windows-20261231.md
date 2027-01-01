# Windows browser and desktop isolation

The x64 Release build at `67701d41` checks Windows desktop availability
before managing a browser, sharing a tab or sending a DevTools command.
An unavailable desktop prevents browser dispatch. The Browser panel
returns reconnection guidance. A browser action already in progress
can still require review if the connection is lost after dispatch.

## Scope of the checks

* The policy rejects Session 0, an invisible window station, an inactive
  session, different Windows session IDs and different logon identities.
  The negative cases used supplied policy inputs. Windows reports station
  visibility through [USEROBJECTFLAGS](https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-userobjectflags),
  connection state through [WTSConnectState](https://learn.microsoft.com/en-us/windows/win32/api/wtsapi32/ne-wtsapi32-wts_connectstate_class)
  and logon identity through [TOKEN_STATISTICS](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-token_statistics).
* The browser test opened a loopback WebSocket to its own simulated
  DevTools server. It read the real listener and connected server process
  from the [Windows TCP owner table](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getextendedtcptable).
  The test accepted the current process, rejected altered PID and creation
  time expectations at both checks, and rejected an invalid socket.
* The same fixture exercised discovery, tab selection, browsing, revocation
  and endpoint loss. No external browser, website or live model was used.
  The test did not switch Windows users, disconnect the desktop or start an
  installed service. Windows reported no registered xMind service and the
  current login had no elevated administrator token. The service policy
  contract does not establish live Session 0 recovery.

## Build and inventory

The focused browser, service policy and tray contracts passed in 4.77
seconds. All 96 native Windows commands matched the generated inventory
and passed serially in 154.86 seconds. The 101 Node-based registrations
were omitted by request. The names and hashes of all 7,727 validation
inputs and binaries matched before and after execution. The inventory
SHA-256 was
`106b22aa60b0566559460cf0b6a4fc86f5930084a59fe7d310f1a815b3af8929`.

All 1,730 release manifest entries and ten panda icon frames matched.
The packaged executable SHA-256 was
`6e2497b91081584e7985c3b212de3b1cc4a2ddf03f58e8489ba14bb6ad6efe65`.
The desktop application stayed closed. Windows reported no xMind process,
tray window or listener on the prior UI port.

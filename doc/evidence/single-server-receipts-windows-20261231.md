# Windows one-shot admission recovery

The x64 Release build at `43cac8d0` uses a read-only receipt lookup when
the CLI loses the reply to a one-shot submission. The Windows contract
ran the production submission helper, ConsoleTransport, embedded request
dispatcher and xlang3 SQLite repository. A recording executor completed
the run without a provider or tools. The test interrupted the return path
after the handler produced a successful reply.

* A new-session request resulted in one submission and one lookup. The
  returned IDs matched the event page, including the final completion.
* After a database reopen, the test dropped the outgoing request before
  dispatch. Lookup returned the same completed root. Both generated and
  explicitly supplied sessions retained exactly one run.
* Different prompt bytes, a different session selection, an unknown ID
  and a changed workspace revision failed reconciliation. A request with
  a browser view origin could not read the private binding.
* A normal success, an ID conflict and a capacity rejection each returned
  directly. A reservation without a committed run returned no receipt.

The first compile rejected default construction of an authenticated test
connection. The fixture now initializes its test credential at construction.
The final request-session and inbox tests passed in 10.29 seconds. All 96
native tests matched the generated Windows inventory and passed serially
in 158.50 seconds. The 101 Node-dependent registrations were excluded by
request. The same 7,725 input and binary paths and hashes were verified
before and after the suite. The inventory SHA-256 was
`be21b97e460b1b11a5b5a33b69fb31a32314e022c4c6e4d4c585f9259496733b`.
MSVC emitted code-page warnings.

The packaged executable SHA-256 was
`4f3c549179f338e2d30f0492b093369829056dea4692e5a99a4952fe39bd8130`.
All 1,730 manifest entries and all ten PNG icon frames matched. Windows
reported no running xMind process, tray window or listener on the prior
UI port. The desktop application stayed closed.

The receipt test injected a disconnect in the bound request channel.
The separate request-session test exercised SDK observation recovery.
Neither test killed an installed service during an actual prompt, exercised
a live model, or established cross-account or non-Windows behavior.

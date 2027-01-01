# Live CLI and Edge observations on Windows

The test used the x64 Release package, xlang3 IPC on `lrpc:17642` and an
origin-bound REST browser view on loopback. Only a disposable local
workspace and sample files were used. No model or Node process was involved.
The pre-existing desktop installation remained open.

## Live detach and resume

With `3806dd16`, Edge showed the empty session
`05a2d7ff9b790dc1aaf13b5649134a49` before the CLI submitted the first
graph. An interactive client attached with `/graph-watch shared22` and
detached with `/exit` at checkpoint 6. The server still reported the
same paused root. Without refreshing, Edge showed the goal, the two
finished file reads, the pending review and the selected run `shared22`.

The reviewer supplied a JSON answer through Edge. Activity and the
transcript converged on the completed graph with all three nodes. A new
CLI reader observed the same run ID, state, file contents and exact
decision text. The graph had completed, but the goal still needed review.
The UI did not distinguish those outcomes.

## Review and updates

The first panel build (`1bcbf617`) had a browser route but omitted the
native server's view permission, so neither test session showed controls.
Revision `603e0931` authorizes only the summary GET and acceptance POST
for a valid view origin. The native test checks the summary omits task
outputs, rejects another origin and denies the wrong methods, full goal
read and objective change to the view.

After upgrading the isolated owner, Edge displayed **Needs review**.
Selecting evidence for only one of two criteria kept **Accept goal**
disabled. The review node recorded the joint decision after both reads.
The same node supported both criteria. Edge saved the review and the
native CLI read back `["review","review"]` for `shared22`.

With Edge still open, the CLI revised the goal. Edge showed revision 2
as active before any new work started. Revision 1 retained its evidence.
The CLI started `shared24`, a pair of file reads and a dependent join.
The CLI already saw completion on its first check after 600 ms. Edge
automatically selected the second run, retained the first and showed
**Needs review**. The CLI saved `["right","join"]`. Edge changed to
**Accepted** and showed the matching task under each criterion without
reloading. No settled graph was restarted.

The CLI's graph and goal responses agreed on all seven common graph
fields. A whole-object comparison initially failed because the standalone
graph endpoint also includes execution context. The goal response omits
that field. The browser summary separately omits full graph data.

## Final validation

All 96 applicable native tests passed in 155.35 seconds. The other
101 CTest entries require Node and were excluded. The 7,698-entry
native input and output inventory matched before and after the run,
SHA-256 `cb30420e420b234dafe8d57580793711957ff219217aa167ea543dd46583ac31`.
The build and packaged executable were identical, SHA-256
`1d87464f5adb7409c98abe491640bb5d60a36fb6dd5c3e6351fbdc7dbda7e8d2`.
All 1,730 files in both the development package and managed runtime
matched their manifests. After an isolated portable owner restart,
the current and historical goal responses were byte-identical to the
saved responses before shutdown.

This covers a live human wait and a short completed graph. It does not
establish recovery after lost effect acknowledgements, installed service
restart, other OS accounts, automatic model planning or non-Windows behavior.

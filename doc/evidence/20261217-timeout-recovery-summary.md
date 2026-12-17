# Reviewing earlier work after a model timeout

## Edge on macOS

The local service on port 52337 refreshed its asset cache when loading
`/ui/`. A direct request for chat.js before that refresh returned the
previous version. After refresh, the served SHA-256 matched the shared
renderer at `1913a467ae886134df0907a94c419249858088cf9d32e1155d12cc332edd241c`.

In the existing C++17 session `cab586fbfd4ef8603ea9c2f77d8b7bbd`, open
Activity and select failed run `cacb9ff873fc461ba3655cac4965a7b0`.
Edge showed the 37.27s final request limit, response body phase and absence
of model output. Review links identified the duration_test.cpp edit and
command exits 1, 0 and 0 in order. The summary counted one file change,
two zero exits and one nonzero exit. Restored the previous selection and
returned to the interval session. The database remained at 102,019 events.
Both directions of SQL EXCEPT against the pre-upgrade backup returned zero
differences for this run's events and operations.

## Controlled coverage

The new renderer regression failed initially because the recovery summary
omitted a failed test reported by a command that exited zero. Its fixtures
cover failing tests, skipped tests and an interrupted command. The test
checks both the displayed summary and the copy message, including the
timeout phase, idle duration, partial output and omission of unrecognized
fields. Replacing the receipts removes obsolete warnings. The test captures
the host copy request without changing the system clipboard.

The real historical run covers restoration only. It did not report these
synthetic test counts. No new inference or execution was requested in Edge.

The renderer and layout suites passed 309/309. The [configured extension
and browser command](20261217-interval-queue-revision.md#copying-recorded-changes)
passed 1,080/1,080 in 20.67s with no skips or cancellations. Tracked
extension and browser file hashes, staged UI assets and the fixture binary
matched before and after. The log is recovery-full-76.log in the Mac build
directory. Installed VS Code and other operating systems remain unverified
for this change.

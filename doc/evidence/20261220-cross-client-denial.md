# CLI denial during Edge approval recovery

The first Mac run (1048) recorded a denied file creation in SQLite. Edge
showed the denial twice, but diagnostic watch ended at exit 130 without
the reason. Diagnostic usage also lost the reason. Apps can now identify
this cancellation from the authoritative status event. The operation
remains denied and the run remains cancelled.

## Edge and CLI checks

[macOS ARM64](20261220-mac-denial1049.receipts) and
[Linux ARM64 guest](20261220-linux-denial1049.receipts) ran the same
workflow under Default permissions. Headless Microsoft Edge 159.0.4402.72
ran on the Mac for both. A loopback model supplied a deterministic file
proposal. Each native runtime handled review, persistence and replay.

1. Abort the browser's Allow request before delivery. Fail the first
   lookup, keep Allow disabled and hold the next lookup.
2. Review the exact proposed path and bytes through the CLI. Deny that
   review, then release the browser lookup.
3. Check that Edge shows the denial live and after reload in the same
   session and run. Expect no active approval button.
4. Confirm one model call, one denied operation, one cancelled run and
   no created file. Match CLI watch, diagnostic usage and host outcomes
   to the database. Basic usage omits the reason.

Run the [Mac fixture](../../Tools/check-mac-handoff.mjs) with the
loopback-only executable, SDK, browser source and final argument
`cli-deny` from the private benchmark state directory. The
[Linux web suite](../../Tools/check-linux-web.zsh) includes
`handoff-cli-deny`. Recheck the saved identities from the repository root.

```sh
for receipt in doc/evidence/20261220-*-denial1049.receipts; do
  node Tools/handoff-edge.mjs --verify-external "$receipt" "$receipt" || exit 1
done
```

Both runtimes also passed three turns with ten model requests, six tests,
undo and redo, then separate deletion and recreation conflict trials.
The application CLI suite (1051) covered Stop, unknown reason redaction,
schema validation and offline replay. Linux used an ARM64 VM on the Mac.
Live provider qualification remains open. Edge model discovery on the Mac
returned HTTP 504 after 10.093 seconds (1049).

After deployment (1052), Edge opened the Mac session, workspace, composer,
Activity and Metrics on port 56384. Discovery returned 504 in 10.063 seconds.
The benchmark Git diff and status digests matched their initial values.

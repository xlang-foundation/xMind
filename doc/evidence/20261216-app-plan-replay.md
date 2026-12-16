# Application work plan replay on macOS, 2026-12-16

After installing native binary `b925a08c8cc9a36f900b92166f308522064ce1310c0d1f586db52770aee1c820`, the application CLI replayed the [Edge Vue run](20261216-plan-progress.md) against the restarted local owner. The managed cinema server restarted and its served index matched the workspace file.

Run from the repository root with an authenticated CLI environment and editor test dependencies installed.

```sh
node Tools/check-work-plan.mjs "$XMIND_PROGRAM" "$XMIND_PORT" "$VUE_WORKSPACE" 73d93a2783534f8f9b13567828b71e00
```

The check validated every record against the watch schema. Diagnostic watch reported revision 1 at cursor 78136 and revision 2 at 78139. Basic watch returned empty progress at both cursors. Resuming after 78136 replayed the same remaining records except for the observation timestamp. The check left counts unchanged at 78,374 events, 1,112 runs and 558 operations.

The initial contract test compared the new observation time on replay and failed. The corrected test omits only that field. Local logs grouped-1205 and grouped-1206 preserve both attempts. The second run passed all 16 selected native checks. All 1,012 browser and editor tests and the POSIX session model check passed.

This verifies replay of a completed read-only run. It leaves live edit and test progression, concurrent clients and other operating systems to be verified separately.

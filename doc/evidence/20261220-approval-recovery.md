# Recovery after a dropped approval

If a decision cannot be confirmed, choose **Check approval** on the
operation in Activity. The browser and VS Code read the saved operation.
An unchanged pending proposal with a valid expiry allows a fresh choice.
A failed lookup keeps the decision controls disabled and offers another
check. A lookup never sends Allow, Deny or a permission grant. A stale
response cannot reopen a replaced row. If the action has already run,
inspect its outcome before requesting further changes.

## Edge replay 1047

[Mac](20261220-mac-approval1047.receipts) and
[Linux ARM64 guest](20261220-linux-approval1047.receipts) used external
headless Edge 159.0.4402.72 on Mac under Default permissions. The
[repair workflow](20261220-file-lifecycle.md) used scripted model responses.
The native operations, file changes, process output and SQLite journal
were real.

1. Abort the first file creation decision before delivery. The two
   decision buttons stay disabled. Abort the first operation lookup.
   The second lookup returns the same proposal, including its exact
   contents. Only an explicit second click forwards a decision.
2. Allow the first test command. Discard its HTTP 200 response at the
   browser. The journal confirms one test invocation. Edge continues
   with no repeat decision.
3. Match every approved operation, session and run with the journal.
   Confirm that both the focused and full suites pass after repair.
   Rerun the independent six tests and 303 numerical checks.

The Mac baseline 1041 left the controls disabled for an unchanged pending
proposal. Attempt 1042 used a separate HTTP client and did not establish a
delivered decision. The final test intercepts the original Edge request
and response using CDP. Attempts 1044 and 1045 counted a later restore
POST as a decision. The corrected counter matches the decision endpoint.

Repeat the [Mac or Linux setup](20261220-repair-handoff.md#mac-and-linux-replay-1023)
with current browser.js, chat.js and client.js. Check the saved records with

```sh
for os in mac linux; do
  rec="doc/evidence/20261220-$os-approval1047.receipts"
  node Tools/handoff-edge.mjs --verify "$rec" "$rec" --decisions --cycle --decision-loss
done
```

The verifier rejected missing recovery evidence, a missing lookup, a
duplicate forwarded decision and a substituted HTTP failure in each record.
The Vue checkout's Git diff and status hashes matched before and after.

## Client checks

On Mac, 1,139 tests passed across 31 browser and extension suites.
Suites that create separate temporary projects or require their own
native host were outside this run. The installed Mac web runtime
served all three updated assets byte for byte. Edge opened the
workspace, composer, Activity and Metrics. The live CantorServe
catalogue request returned HTTP 504 after 10,043 ms.

The packaged Linux ARM64 and Linux x64 extensions each passed 555 tests
with zero skipped. Both runs included the dropped-decision renderer test
and the graph child approval check. Sources for the extension host, client
and renderer matched all three archives byte for byte.

The VS Code checks use a test extension host and renderer. The Mac
extension archive was built without replacing the user's editor install.
The Linux x64 extension runs through QEMU user emulation in a Linux
ARM64 VM. This does not qualify a native x64 server or a Linux desktop.

| Local VSIX 0.1.158 | SHA-256 |
| --- | --- |
| darwin-arm64 | ee4e4209851189dad9093c638f7829fb6096c795ce7076633611a06044865795 |
| linux-arm64 | 88a3416dc36190a8368a66c638571455bc65bb0bf1ff60c03f7d49c023c6bbc6 |
| linux-x64 | 0425f5ee327f3be974815c0ed5aee6348d4bc98a83f6476d08a487f8059e174e |

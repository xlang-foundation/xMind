# Live output beyond the preview limit on macOS

The [earlier command check](20261217-xlang3-suite.md) verified a
28-byte result. This test exercises continued progress past the
32,768-byte foreground preview, including a reload during execution.
External Edge, CantorServe gpt-oss-120b-4080x2, Default permissions,
existing vue-benchmark workspace. No extra benchmark directory.

## Runtime and checks

Isolated incremental Mac build based on 03985b49 with this change.
Executable SHA-256
`47603b705e478e51ddfdd140e45f2971443763864fe3b3bff18c68e648356e5a`.
The restart preserved all prior runs, operations, events and inbox rows
against a SQLite backup. CLI outcomes verified 4 passes and 6 failures
for the prior CTest selection. CLI usage verified all three requests
and two turns. Restored the managed cinema website with 1,593 entries.

- CTest in the existing isolated build passed native_application_cli_contract,
  native_posix_commands_contract, native_posix_owner_loss_contract,
  native_operation_repository_contract and xlang_repository_contract in 48.70 s.
- `node --test extensions/vscode/tests/{renderer,client}.test.js views/browser/tests/layout.test.cjs`
  passed 443 tests, including stale and unmatched progress samples, preview
  integrity, observed time and operation identity.

The POSIX runner emits process.progress with operation ID, profile ID
and cumulative stdout plus stderr bytes after writing the log. Samples
begin when the preview falls behind after hitting a limit. Ordinary
samples are spaced at least a second apart with at most 512 samples
and a final flush. This is a measured byte count, never a percentage.
These checks do not qualify a Windows producer, a Linux installation
or an interactive VS Code session.

## Recovery and reload

Session `ce00bfe1b7b0a51ce05ade4c4c932180`, run
`9b253ff9d5034a1a9ea3afb3fe06f105`. Ask in Edge

> Test a long command's progress. Run this once with node -e and report only the exit code and number of stdout bytes, without copying the output or editing files. JavaScript: const write=n=>process.stdout.write('A'.repeat(n)); write(40000); setTimeout(()=>write(20000),7000); setTimeout(()=>write(30000),20000);

The first stream had empty content despite reporting 83 output tokens.
Event 100745 recorded a JSON retry without a process launch. Only the
complete proposal reached approval. Operation
`7f39ac548bc40758cb21c745180e3b34` executed once. Edge showed 40,000
bytes, then 60,000 at 8 s. Reload restored the same running card at 9 s
with 60,000 bytes. Events 100767–100771 reported 40,000, 48,192,
60,000, 68,192 and 90,000. The recorded result showed exit 0 after
20,119 ms, 90,000 bytes and 32,768 retained. Reassembled 12 stdout
chunks ordered by byte offset and compared all bytes to 90,000 ASCII
A characters. SHA-256
`f8b4372462987eab24ee39235fd24852fddc24615d70ee21832de3620055173e`.
The answer correctly reported exit 0 and 90,000 bytes. Edge showed
three requests, 5,670 input, 252 output, 0 cached, 154.9 s overall.

## Stop and inspect

Follow-up in the same Edge session, run
`1ed6cc05062440dfbb9a3ba4ae46de08`

> Now test Stop. Start a single Node command that prints its own PID, then emits 5000 dots every second for 90 seconds and exits. No files, child processes or servers. I'll stop it from the UI.

One approved Node command printed PID 16713. At 15 s the expanded
running row showed 75,011 bytes. The Edge accessibility snapshot
still named the focused summary “Waiting for approval” while its
visible state read Running. The focused stdout summary likewise had
an older accessible name. Live accessibility needs further verification.

Stop cancelled the turn after 20,654 ms of process time. Operation
`8a5c3c8a9c40624b075db380d2ab160e` initially showed uncertain effects
with a cancelled exit 137, process tree retired and complete output.
The process table showed neither PID nor group 16713. The ordered log
matched `PID: 16713\n` and 100,000 dots byte for byte. No recently
modified workspace files appeared in the two-minute check. The xlang3
diff SHA-256 remained
`f82c97f8b7efad17dea4692f57a721199d138d399ffadcecd92fc30bdf125348`.

After entering the inspection note and acknowledging possible effects
for this operation in Edge, the receipt showed failed with reconciliation
recorded. The turn stayed cancelled with exit 137 in static history.
No earlier uncertain operations were reconciled. This checks one direct
foreground process. Cancellation of descendants and external effects
requires separate evidence.

## Focus and quiet commands in Edge

The follow-up isolated the stale-name observation to the automation
snapshot in this run. The page and the native macOS accessibility tree
both updated. The baseline UI did lose keyboard focus when the command
left the live list.

Same Mac, Default permissions, CantorServe gpt-oss-120b-4080x2,
session `289705bcbd3441f61a19bc134e6e81cf`. The first turn used d9c29c88.
The browser assets were updated before the second turn without restarting
the runtime.

1. “Check the live console using a single node -e command. Print 'alpha',
   wait 19 seconds, print 'beta', then wait 9 more seconds and print 'gamma'.
   Report the actual lines after exit. Do not change files.”

   Run `2bb7e5e86e0d4109a7085f5decb30723`, operation
   `e28b7c9d16c978da7eb2d88872112fc3`. The expanded summary's aria-label
   and native accessibility description showed Running with a 120 s
   limit at 22 s while the browser snapshot still showed Waiting for
   approval. The native stdout control reported 17 bytes at completion
   while the snapshot still named the initial 6. All three lines matched.
   The command summary lost focus and collapsed at exit.

2. “Now run one Node command that writes 36000 dots to stdout, waits
   25 seconds, then prints 'done' with a newline and exits with code 7.
   This is a deliberate failure test. Report only the actual exit code
   and byte count. Do not retry or edit files.”

   Run `ab5424d217e24a9ab02397bf370862a0`, operation
   `36ed5ad7d96fbe98448b3f914d8b6e15`. After approval, Enter opened
   the command row. With 36,000 bytes observed, the summary had no
   horizontal overflow. Its SVG cursor animated. At 15 s the row still
   had focus, displayed “No update for 15s” and had no animation. On
   exit the expanded, focused control moved to Finished. The native
   accessibility tree identified it as failed with exit 7 and 25,104 ms
   process time. Its cursor stayed static. Ordered stdout matched
   36,000 periods followed by `done` and a newline byte for byte.

Both new test expectations failed against the previous UI. The updated
browser layout, shared renderer and client passed 444 tests with the
command above. They include focus on a collapsed row and preservation
of composer focus on unrelated completion. This checks macOS accessibility
properties, without testing spoken output from a screen reader.

After the model replied, the same row was still focused and expanded.
Edge recorded one action, two requests, 3,811 input, 90 output and zero
cached tokens. The answer gave exit 7 and 36,005 bytes, matching the log.

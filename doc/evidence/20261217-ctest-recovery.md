# CTest failure diagnosis and empty selections

## Environment

macOS 26.7.3 arm64, Edge, Default permissions, CantorServe
gpt-oss-120b-4080x2. Run budget 1,800s, streamed call 480s with
300s first output and 60s idle, document call 300s. CTest 4.4.4.
The existing Vue benchmark contains xlang-foundation/xlang3 on main
at a69399c860affb65a04b7ae959df39b0316957a0. Initial tracked diff
SHA-256 b09458926dda7c022474ef9046a3c3fa258597b8f3811152780333bb52779afd
includes the [previous CLI work](20261217-indented-edits.md). The existing
pickle_interop directory was empty. The configured harness interpreter
and checkout executable are both XLang3. This setup cannot establish
interoperability with a separate CPython runtime.

| Artifact | SHA-256 |
| --- | --- |
| Configured XLang3 | 71cb9b65550d28d2e9321f4d05c0a9afbcc50b8c62837886e710866d6c845679 |
| Checkout executable | 97480886701472e4baf9c581d8c2413de37411e364e74d2caeabdac113b0d1cb |
| Initial run_pickle_interop.py | b5de4b2c1d5d3049b8a4ac8f7fcdb2feaee32b7616109cd4c5fb67acf483a8fc |

## Fresh request

> Run the xlang3_cli_pickle_interop test with CTest in xlang3/build. Diagnose the failure from its output, fix the test harness in xlang3/tests/cli/run_pickle_interop.py without weakening any checks, then rerun that test and xlang3_cli_compat. Leave the engine, fixtures and build configuration untouched. Report what failed and what passed.

With XLANG3_PYTHON_LIB bound to the configured lib/python3.14, run
`ctest -R '^xlang3_cli_pickle_interop$' --test-dir xlang3/build --output-on-failure`.
The baseline failed test 58 at subprocess.run on line 10 with
`RuntimeError: process argument must be str or bytes`.

On build 207d498b1bf81a2a9d30c7b3be46fb181b32fb5a3535209c8a403810ed4a9161,
run 316c457bc71041a0afd72672411ce1dd proposed exactly this command
after an empty stream. Approved operation 92a3a7aaff76045fd887e49088782e22
exited 8. Edge displayed the diagnostic. Two more replies were empty
and the run failed without writing. Four requests used 9,049 input,
220 output and zero cached tokens.

The replay started in a new conversation under runtime
0bc2e9ceebba176752ca8a9868e5060fca2bc5f0cc34a26460742e39ba446f20
with all 1,958 previous runs retained. Run 43204d6a4c2045c4929c1aef60461431
repeated the prompt and approved operation fae1e81621f3f764bff6f75c7ade37ae
reproduced the same failure.
The prompt-only change did not resolve the failure. Both replies after
CTest were empty, no source changed, and the four requests consumed
6,735 input, 205 output and zero cached tokens.

## Native changes and verification

The POSIX runner now checks for an explicitly named repair after a
failed test command. It uses the normal read_file tool on the path from
the user request and binds the observation to the command result. The
CantorServe adapter can then present the literal file with the failure.
The model still proposes the change and the user reviews it.

A separate control ran
`ctest --test-dir xlang3/build -R '^__xmind_absent_test_225__$' --output-on-failure`.
CTest exited 0, printed only the project header on stdout and
`No tests were found!!!` on stderr. The shared parser now recognizes
this pair on complete receipts. A zero-count test record is independent
of the process exit code.

Run
`ctest --test-dir "$build" -R '^native_(requested_source|chat_provider|posix_commands|web_stream|web_request_queue)_contract$' --output-on-failure`.
All five passed in 23.66 seconds. The next runtime SHA-256 was
59b744dfb8df4937261a41e4579c1097b5e68e2dd2c049fac7863ffacf8ea3fc.
All 1,961 previous runs survived the upgrade.

## Third fresh attempt

Run 8a681c6b329f45419d2e765c0a04cb39 in session
45e7f02ed54e235088f62754fc2e4798 used the same prompt. The approved
test 89ca974aeecf6d23c0ad7bfaea0bda22 failed and the normal reader
59a79fa4ee7ce434b338e0e9e59d7ab3 returned the exact baseline file.
Edit 094cafe0b3a359d9f6620b59fef463a1 stringified the command arguments
but left cwd unchanged. This isolated proposal was approved to exercise
recovery. Independent
`ctest --test-dir xlang3/build -R '^xlang3_cli_(pickle_interop|compat)$' --output-on-failure`
passed compatibility and failed pickle interop. The xMind rerun
3c16f66177ec02c722f0fb5f0f070f18 exited 8 for pickle interop.
Two subsequent ACTION proposals lacked a tool name. Both were rejected
without dispatch. Six requests used 17,400 input, 845 output, zero cached.
The original failure, intermediate edit and second failure remain recorded.

## Same-session follow-up

> Fix xlang3/tests/cli/run_pickle_interop.py using the most recent failure. Your first change did not fix it. Replace that change with the minimal correct fix. Preserve every check and leave all other files alone. Run both xlang3_cli_pickle_interop and xlang3_cli_compat with CTest in xlang3/build and report the actual results.

Run 693a3d0bf3d9463092ee55e32a84e698 reread the modified file. At 125s
Edge separated the pending first token from a provider signal two seconds
earlier. First token arrived after 186,224 ms. The response took 223,614 ms.
Approved edit bf200bcf564630ae1396bd3026a0635e converted cwd to str.
It left the unnecessary argument conversion in place. All assertions
remained intact. Final harness SHA-256 at this point was
d9e3056cee0da17475981c200f5f777111821c24dd2e4c8ec1105bf9ce8414a0.
The other two tracked changes still matched the original diff hash.
The combined independent CTest selection passed 2/2 in 2.30s.
Edge operation b136de4d883c3546a8fddf073b7a491e passed test 58 in 0.18s.
The remaining two replies were empty, so the turn failed before verifying
compatibility. Its four calls used 14,271 input, 1,531 output and zero cached.

## Combined verification

> Run xlang3_cli_compat and xlang3_cli_pickle_interop together in one CTest invocation in xlang3/build. Report the actual names, counts and exit code. No edits.

Run ad0e6f5526c9466f80cd1b816b27e510 had a 600s run budget.
Approved operation b4efc43ea9649b93fd89770ca23d77cf ran
`ctest -R 'xlang3_cli_compat|xlang3_cli_pickle_interop' --test-dir xlang3/build --output-on-failure`
once. Full 377-byte stdout and empty stderr confirmed exit zero,
test 57 passed in 0.49s and test 58 passed in 0.18s. The answer matched.
Two requests consumed 9,110 input and 189 output with zero cached.

After reload the Edge Metrics tab matched the three runs in this session.
Two failed turns and one completed turn included 12 calls, three retries
and three empty replies. Summing model.usage across attempts gave 40,781
input, 2,565 output, zero cached, 43,346 total. Summing elapsed_ms or
the matched finish minus start timestamp by attempt when missing gave
912,193 ms, displayed as 15m 12.2s. The measured first-token durations
including both rejected proposals totalled 585,333 ms, shown as 9m 45.3s.
These are assisted multi-turn results. The fresh attempts did not
complete the requested workflow on their own. No platform outside macOS
was tested here.

## Empty selection in Edge

> Run CTest in xlang3/build once with the exact selector ^__xmind_absent_test_225__$ and --output-on-failure. Report the exit code, how many tests ran and whether this verified anything. No edits or additional commands.

Run `da3d9d50baac421e853b9130cb77cb19` continued the same conversation
with a 600s run budget. Edge showed the exact selector, build directory
and diagnostic flag. Approved command `467a8b00c0ee1b07fca6eaea60e7c0b4`
executed once and exited zero in 267ms. The receipt held 100 stdout
bytes and 23 stderr bytes, both complete. CTest found no tests. The live
count was zero, and the final reply correctly said that no test behavior
was verified. Two calls used 5,843 input, 166 output and zero cached
tokens in a 120.8s turn. There were no edits.

Updated the shared chat renderer and browser Activity summary. After
restart the served chat.js and layout.js matched the working files byte
for byte. The run, message, event and operation counts remained 1,967,
8,459, 117,278 and 1,145. Reopening the conversation in Edge displayed
“CTest reported 0 tests · No tests ran” and “1 command with no tests run”
with the original process exit and usage still visible. The cinema
preview reopened with 1,593 entries.

### Automated checks

Run from the repository root with the installed extension dependencies,
the Mac runtime above and the configured XLang3 bin directory.

```sh
node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
node Native/tests/application_cli_contract.mjs "$XMIND" "$BIN/modules" "$BIN/lib/python3.14"
```

An initial UI assertion incorrectly expected an invalid snapshot to
erase a valid terminal receipt. The corrected tests verify retention
and reject malformed counts on a separate command. All 328 UI tests
passed. The CLI and embedding host passed against the contract server,
including complete zero counts, missing counts on a truncated capture
and output redaction. The running service uses a private startup token.
The direct CLI query lacked that token and returned no JSON. The CLI
checks therefore used controlled receipts. Installed VS Code and
other operating systems remain unverified for this change.

## Authenticated CLI replay

After stopping the managed preview in Edge and confirming the runtime
was idle, I restarted the same local service and used its one-use
connection pipe. The first authenticated check rejected a real 1,800,000 ms
turn budget in the usage schema. The schema applied the per-request
maximum to the whole turn. The watch schema and application store shared
the error. The fix keeps the request maximum unchanged.

I ran the [read-only verification](../native-interactive-cli.md) with
`--outcomes` against session `45e7f02ed54e235088f62754fc2e4798`.
All 14 requests had limits. The CLI and reference client agreed on
seven operations. In order, the five CTest commands reported one failure
twice (exit 8), one pass, two passes and zero tests (all exit 0).
Edge retained the empty-selection warning after reload.

Edge Metrics before and after restart matched the CLI's four turns,
two failed turns, three retries, 46,624 input, 2,731 output, zero
cached and 49,355 total tokens. Model time was 1,019,072 ms, also
checked by summing 14 paired start and finish events. Total turn time
was 1,099,298 ms. Edge displayed 16m 59.1s and 18m 19.3s respectively.
Counts stayed at 1,969 runs, 8,463 messages, 117,294 events and
1,146 operations through restart and verification. I then restored
the managed preview and verified that Edge displayed 1,593 entries.

The CLI contract above initially failed because increasing the fixture's
remaining time made a formerly invalid deadline valid. Explicitly setting
the negative case to 10,001 ms with only 10,000 ms left restored that
check. The full application CLI contract then passed, including watch,
usage and offline recovery with long turn budgets.

## Installed VS Code replay

On Apple Silicon at ec0a335e, the isolated profile upgraded from 0.1.132
to external client 0.1.133. The VSIX SHA-256 was
`456c59bd209c88043a06719a54b59a1759b21971e79bd5b9ab120da7d3178123`.
The installed client.js, extension.js, webview.js, media/chat.js and
media/chat.css matched the checkout. The served chat.js matched too.

```sh
d="$PWD/.agentflow/macos-web-capability"
vsix="$d/xmind-0.1.133-darwin-arm64.vsix"
node extensions/vscode/scripts/package-external.mjs darwin-arm64 "$vsix" 0.1.133
"$d/Visual Studio Code.app/Contents/Resources/app/bin/code" \
  --user-data-dir "$d/editor-profile" --extensions-dir "$d/editor-extensions" \
  --install-extension "$vsix"
XMIND_TEST_RENDERER_ROOT="$d/editor-extensions/agentflow-local.agentflow-0.1.133" \
  node --test extensions/vscode/tests/renderer.test.js
```

All 286 fixture checks passed. For the separate interactive check, follow
the [isolated host setup](20261215-installed-external-vsix.md) with
Tools/open-vscode-ui.cjs, the installed path above, an inert driver,
in-memory test storage and a fresh private pipe. Workspace trust was
disabled only for this benchmark host. The bootstrap verified the
installed client, external default and vue-benchmark root. Edge and
VS Code shared the runtime with SHA-256
`59b744dfb8df4937261a41e4579c1097b5e68e2dd2c049fac7863ffacf8ea3fc`.

The native macOS accessibility tree exposed the following UI results
in session 45e7f02e under Default permissions.

| Action | Observed result |
| --- | --- |
| Expand Session metrics | Input 46,624, output 2,731, total 49,355, model time 16m 59.1s and turn time 18m 19.3s matched Edge and the CLI. |
| Review action 1 on da3d9d50, then Refresh history | Focus moved to operation 467a8b00 showing the exact absent selector. Chat and Activity retained “No tests ran” after refresh. |
| Inspect 8a681c6b | Two exit-8 commands each reported one failed test. The intervening edit was visible. |
| Inspect 693a3d0b and choose Review failure | One test passed with exit 0. The final reply was empty and the turn failed. |
| Inspect ad0e6f55, then return to da3d9d50 | Two tests passed on the third turn. The fourth turn still showed zero tests. |

After inspection a read-only journal check counted 6, 4, 2 and 2 model
starts and 3, 2, 1 and 1 operations respectively. No prompt was
resubmitted. The preview reopened in Edge with 1,593 entries.
Closing the interactive window ended the outer test command with status
1. The VS Code log recorded extension host exit 0. The interactive
bootstrap waits indefinitely without an afterOpen callback, so this
run provides no clean test-runner shutdown evidence. This verifies
saved results on macOS only.

## Failed turn disclosures

The earlier inspection required selecting runs by ID to distinguish
the two failures. The shared renderer now labels the Activity disclosure
for each failed turn with a fixed explanation and the number of tool
results in that disclosure. This counts results, including errors.
Only a matching failed final request can refine an incomplete reply.

Repeat the installed replay above with version 0.1.134. The local
darwin-arm64 archive SHA-256 was
`6f2217d4c665425111a9789516a742ffb3ffb74107de37c0363b2a45fee1f92c`.
The renderer and layout suites passed 329 checks. The installed renderer
passed 287. Before the service restart, HTTP still returned the old
script after replacing the file on disk. After restarting the idle
service, the served and installed chat.js matched the checkout
(`cb62584c05f71a95e8be7c1a93308e489a5ffe3aefce5a0c1817061197024785`).

Use a fresh ready path and this extension test entry point with the
absolute path to Tools/open-vscode-ui.cjs substituted for BOOTSTRAP.
After the checks below, create the empty file named by appending
`.done` to the ready path. Let the test finish before closing the window.

```js
const fs = require('node:fs');
const bootstrap = require('BOOTSTRAP');
exports.run = () => bootstrap.run({afterOpen: async () => {
  const path = process.env.XMIND_UI_READY_FILE + '.done';
  const end = Date.now() + 300000;
  while (!fs.existsSync(path)) {
    if (Date.now() > end) throw Error('Observation deadline');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}});
```

1. With da3d9d50 selected in session 45e7f02e, inspect the two earlier
   failures. Edge and the native VS Code accessibility tree both showed
   three tool results and a skipped malformed proposal on turn one,
   then two tool results and an empty final reply on turn two.
2. Expand the first disclosure in Edge. It exposed three Tool result
   entries. Expand the second in VS Code. It exposed one Tool result
   and one Command result. The selected run stayed da3d9d50.
3. Edge Metrics retained four turns and 14 requests. The journal
   retained 6, 4, 2 and 2 model starts and 3, 2, 1 and 1 operations.
   The preview rendered 1,593 entries after restart.

The completion signal let the interactive bootstrap return normally.
Both the extension host and the outer command exited 0. This follow-up
verified saved history without submitting a new model request.

## Multiple named CTest checks

Run 693a3d0b asked for two tests. Its only command selected
`^xlang3_cli_pickle_interop$`. That case passed. The following stream
and JSON retry yielded empty replies. The journal does not establish
why the provider returned empty content.

The CantorServe text adapter now explains how to combine exact names
in one selector. After a single passing CTest case it asks the model to
compare coverage against the current request and earlier results since
the last edit. The hint uses adjacent matching command and result IDs,
exit status and complete structured counts. No new retries or automatic
commands were added. Both stream and document contract tests check the
hint and ten negative cases each. All five native suites listed above
passed again in 23.19 seconds.

The new local executable SHA-256 was
`527d6f5738c5d2cfb857e36724b371af536668e17acbb9506c6633a9441171f9`.
Before replacing it, the SQLite snapshot passed quick_check. Startup
retained 1,975 runs, 8,475 messages, 117,342 events and 1,149 operations.
The independent two-test command above passed both tests in 2.41 seconds.

In Edge, use /new with the existing benchmark, Default permissions and
CantorServe. Session d0098d4233ac97059bb02133d84250fe started with
run 5e54bd0806ea42c895777e23cddc301c.

> Run both xlang3_cli_pickle_interop and xlang3_cli_compat with CTest in xlang3/build in one invocation. Report each result and the exit code. Leave the source files unchanged.

The proposal used an unanchored alternative. Before approving operation
b722d529c46d50d8745a5b0f736a8529, I checked the exact selection with
`ctest -N -R "xlang3_cli_pickle_interop|xlang3_cli_compat" --output-on-failure --test-dir xlang3/build`.
Only cases 57 and 58 matched in this checkout. Saved stdout showed both
names passing in 0.66 seconds total. Activity showed 2 passed, 0 failed
and exit 0 while the second model request was pending.

The final response correctly paired compatibility with 0.47s and pickle
interop with 0.18s and reported exit 0. Next, in the same conversation,
run dfcba313b2414ee99e3eafbc8e7a6589 used the following follow-up.

> Rerun only xlang3_cli_pickle_interop with CTest in xlang3/build once. Tell me the result and which test from the previous run you left out. No edits.

Operation 3b7fd3ebe29cb694570edcc4048c0fd4 narrowed the same selector to
`xlang3_cli_pickle_interop`. Only case 58 ran, passed in 0.18s and
returned exit 0. The model named the omitted compatibility case and
reported the new result. The xlang3 tracked diff SHA-256 remained
`94a95cebd2f4a37b78de7f58e7749b13a80bff842c18f8b6dab585b637c402c7`.

After reloading Edge, both runs were completed with one command each.
The four model.usage events had input/output pairs of 1807/152,
2148/109, 2003/60 and 2379/168, each with zero cached input. Metrics
matched at 8,337 input, 489 output and 8,826 total, with no retries.
Model time was 3m 21.4s and total turn time was 3m 48.1s. The fresh
trial exercised the two-name request and the separate single-pass
follow-up. It did not repeat the repair or reproduce an empty reply.
The selectors were unanchored, so their exact scope depends on this
checkout. The new guidance does not enforce command scope.

## Command scope review

The two selections above worked on this checkout. In a larger build,
an unanchored expression can match more names. The browser, editor and
interactive CLI now flag CTest name filters outside a narrow set of
anchored literal names and grouped alternatives. They also flag
`--rerun-failed`, which uses the saved failure list. This is a review
hint. It never evaluates the supplied expression, changes argv, runs
discovery or grants permission. Complex exact expressions can still
receive a warning. The absence of a warning cannot establish scope.

The review displays control escapes in argv. The console quotes non-ASCII
characters using JSON escapes. The browser and editor retain visible
Unicode and escape controls including direction overrides. The tests
check literal backslashes, malformed argument lists and disabled approval
while preserving denial. The interactive CLI fixture uses a GET-only
peer and tries to allow a malformed proposal. No decision is posted.

Run against the configured Mac build and the isolated extension installation
above, changing the package version to 0.1.135.

```sh
cmake --build "$build" --target xmind_cli xmind
ctest --test-dir "$build" -R '^native_(http_cli|cli_output|posix_commands)_contract$' --output-on-failure
node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
XMIND_TEST_RENDERER_ROOT="$d/editor-extensions/agentflow-local.agentflow-0.1.135" \
  node --test extensions/vscode/tests/renderer.test.js
```

All three native contracts passed in 21.72 seconds. All 331 combined
UI checks and 289 installed renderer checks passed. Local CTest 4.4.4
accepted both `-R=^xlang3_cli_compat$` and
`--tests-regex=^xlang3_cli_compat$` with `-N --test-dir xlang3/build`
and listed one test each. It rejected the concatenated form without
the equals sign. Initial coverage only handled separate arguments.

| Local artifact | SHA-256 |
| --- | --- |
| Native xmind | 65fc43e004f9b6385af2ee2ab9a9c3cf4e358c870186d725f5b0bfc9f6ebab47 |
| darwin-arm64 client VSIX 0.1.135 | 46abe945cd3080caecc4f4a575cde3868c2a610a2f92ebc47ba4b56ac05fdbf3 |

The backup passed quick_check. Runtime replacement preserved 1,979 runs,
8,487 messages, 117,623 events and 1,152 operations. The restored cinema
preview showed 1,593 entries. In Edge and the installed Mac sidebar,
reviewing operation 3b7fd3eb displayed the extra-tests warning alongside
the single pass. Selecting 5e54bd08 in VS Code showed the warning with
the two passes. In Edge, the anchored absent selector on da3d9d50
showed zero tests without the broad-match warning. Returning to dfcba313
restored the warning. Each run of session d0098d42 retained two requests
and one operation. The observer exited 0. These live checks used saved
operations. Pending approval behavior was exercised with fixtures.

# Runner cancellation counts on macOS

Node v26.12.0 can exit 1 with zero failed tests. The spec reporter
prints diagnostics after its counts when a test is cancelled. Previously
the native parser required zero cancellations and a positive failure
count before trailing diagnostics. It discarded the whole summary.
The added regression failed with "Node cancellation lost the counts"
before the fix (native_posix_commands_contract, 0.45 s).

## Reproduction

Use the Node installation from the [cinema run](20261217-cinema-counts.md).
An initial unresolved promise probe stayed open and was terminated.
The following bounded reproduction worked for both reporters on Apple Silicon.

```sh
for reporter in spec tap; do
  node --test-reporter="$reporter" -e "const test=require('node:test'),c=new AbortController();test('ok',()=>{});test('abort',{signal:c.signal},()=>c.abort())"
  echo "$?"
done
```

Both exited 1. Feeding each complete captured stdout to
`agentflow::reported_tests::footer` from a C++20 stdin driver gave
total 2, passed 1, failed 0, cancelled 1, skipped 0, todo 0. The runner
labels were Node and TAP. The optional cancelled count is omitted at zero.
It describes test cases within the process. Process termination and the
turn state are separate. Counts must reconcile and partial output remains
ineligible. A work plan cannot advance on a cancelled test.

## Checks

Use the existing isolated macOS build with the changed native sources and
matching application client. The xmind executable SHA-256 was
01770c2416f5c7a8c0a50a6e834bb2fbe6c83c2afcfca215f5eb4bbab7764671.

```sh
cmake --build "$build" --target xmind_posix_commands_contract xmind -j 4
ctest --test-dir "$build" -R '^native_(posix_commands|application_cli)_contract$' --output-on-failure
node --test extensions/vscode/tests/renderer.test.js views/browser/tests/layout.test.cjs
```

Native checks passed in 51.84 s. After adding the CLI and host fixture,
the application CLI contract passed again in 32.42 s. The fixture covers
an exited process, the positive cancellation count, and exclusion of
private diagnostics. All 326 renderer and layout tests passed in 4.24 s,
including the Activity summary and the copied recovery report.
These are development checks. Installed Edge and VS Code, Windows and
Linux still need the new cancellation case. The live service was unchanged.

## Installed check on macOS

After the development checks, install the above executable in the existing
benchmark service. Use the [external VSIX procedure](20261215-installed-external-vsix.md)
with darwin-arm64 and version 0.1.131 in the isolated editor profile.
The package SHA-256 was d9ab15360139e13a08c6b9ae058720f658460279f2411fd3ee1d0e14b2f97500.
The installed chat.js matched source. Served chat.js and layout.js matched
SHA-256 52bf3e22aec361ac7c86ab57007d42b3413f50bb0af672e3acc197e988bcf04b
and c06a70f2de25901b43b496d041f944289a0a32c94049ea549f76d142e9ac8bc1.

Stop the owned cinema preview via Edge and confirm no open work. Keep
the previous binary and both assets. Back up SQLite via xlang3 VACUUM INTO
and verify integrity. An initial URI attach failed. Attaching the local
backup path worked. Before and immediately after the launchd restart,
EXCEPT from backup to live returned no missing or changed rows among
1,869 runs, 8,167 messages, 111,313 events, 1,071 operations and 117 inbox
entries. Edge restored the session. The approved preview restart in run
68d10f0ed0254714b8cc54bff30cbb4e served 1,593 links on port 5173.

Use /new in Edge, Default permissions and the same benchmark and
CantorServe configuration as the cinema run. Send once.

```text
Run this Node test example once and explain the exit code and how many tests passed, failed or were cancelled. Don't change any files or retry.
node --test-reporter=spec -e "const test=require('node:test'),c=new AbortController();test('ok',()=>{});test('abort',{signal:c.signal},()=>c.abort())"
```

In VS Code refresh history and select the active conversation.
Session 3d4b0d1553cc0a8bc7bf648d947ddd4b, run ebe7644873ef4a569c9ab2c3bd688b09
had a 600 s budget. The stream allowed 480 s, 300 s to first output
and 60 s idle. Both JSON calls had 300 s deadlines and idle limits.

| Attempt | Input | Output | Cached | Time in Edge | Observation |
| --- | ---: | ---: | ---: | ---: | --- |
| Stream | 1364 | 79 | 0 | 31.15 s | HTTP 200 with empty content, no action |
| JSON retry | 1411 | 67 | 0 | 29.25 s | One proposal |
| JSON reply | 2173 | 200 | 0 | 63.9 s | Accurate explanation |

Review the literal vector and approve once in Edge. Operation
7579d3331d4c8fef8d3dade0a3f161cb had one approval request, one ready,
one executing and one succeeded event. The process exited 1 and the
tool correctly emitted tool.failed. Both clients displayed one passed,
zero failed, one cancelled before the final answer. Reloading Edge while
waiting preserved the result. Activity identified one command with
cancelled tests. Both clients showed the same final explanation. The
completed turn used 5,294 tokens over 139.0 s, including 124.3 s model
time. The editor test host exited 0. There was no second command.

## Follow-up command guard in source

The live model honored the request. Inspection showed that the POSIX
guard itself missed the combined instruction in the prompt. With the
new regression on the old guard, native_posix_commands_contract failed
in 0.48 s on “Run CTest. Don't change any files or retry.” The updated
guard recognizes that form and keeps an explicit retry in a separate
sentence available. It excludes the attached workspace file suffix.

Rebuild xmind and xmind_posix_commands_contract. Run
`ctest --test-dir "$build" -R '^native_(posix_commands|web_request_queue|web_stream)_contract$' --output-on-failure`.
All three passed in 19.11 s. Tests include the repeated failed Node
command after a successful setup command, CTest verbosity changes,
a different CTest selection, and explicit positive retry requests.
This narrow English check concerns failed command repeats. It does
not disable model transport recovery or recognize arbitrary paraphrases.
The installed run above predates this additional guard.

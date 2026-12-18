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

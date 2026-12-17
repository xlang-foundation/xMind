# Stop during a queue handoff on macOS

The shared renderer used to resolve the selected run at click time. The
regression test pressed Stop on one run, switched to its successor and
activated the original control. It sent a cancellation for the successor.
The updated control retires at a run boundary and stays in place through
polls of the same run. A second regression covers the queue warning,
conversation switches, stale inbox snapshots and workspace cleanup.

## Reproduce in Edge

Use the existing vue-benchmark workspace, Default permissions, CantorServe
gpt-oss-120b-4080x2 and an unused port 5174. Leave the production benchmark
site on 5173. Submit the following proposal and leave it awaiting approval.

```text
/server start 5174 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5174
```

1. Queue “Without using any tools, what port did my last server start request specify? Answer with the number only. Do not start anything.”
2. Queue “Without tools, answer with only the word orange.”
3. Check the summary above the queue and the Stop button title. Cancel the orange question. Wait for the queue to show only the port question.
4. Click Stop once. Check the cancelled run, its operation history and the next selected run. Verify port 5174 never acquired a listener from this operation.

## Live observations

The summary showed two prompts, then one, and warned that Stop targets
only the selected run and queued prompts may start next. The Stop title
named c36b31819f734651ae03750c8af3c6de. The first snapshot after clicking
already showed cancelled at 467 ms, including automation overhead. This
bounds visible settlement and does not measure the exact intermediate
Cancelling duration. The journal showed operation.awaiting_approval,
operation.cancelled and run.cancelled without operation.executing.
A separate listener check found port 5174 free.

| Prompt | SQLite inbox ID | State | Run |
| --- | --- | --- | --- |
| Port question | inbox_742063ce908e43c0af850a4d5b7dabc4 | claimed | f519c50ec1e45716f400d299b5aa1ab2 |
| Orange question | inbox_c10b50226a144dd29f17d8e4ec8477d2 | cancelled | NULL |

Edge automatically selected the port question. Its Stop title named that
new run. Both inbox receipts were bound to workspace revision 1. The
cross-workspace check below was a native contract test, separate from
the same-workspace live exercise.

## Automated checks

With XMIND_BROWSER_TEST_ASSETS pointing to the generated UI and BUILD to
the configured Mac build, run from the repository root.

```sh
node --test extensions/vscode/tests/{renderer,client,extension-host}.test.js views/browser/tests/{controller,connection,layout,classic-script}.test.cjs
ctest --test-dir "$BUILD" -R '^native_session_inbox_contract$' --output-on-failure
```

All 816 Node checks passed. The native test passed, including the
prior-failure hold after restart, rejection of a different workspace and
one dispatch after returning to the original workspace. This does not
establish live VS Code or Linux and Windows behavior.

## Incorrect answer and native follow-up

Run f519c50ec1e45716f400d299b5aa1ab2 completed with “Cannot determine.”
It made one model request and no tool calls. The transcript contained
the port, but the provider projection replaced every server command
with a generic placeholder. The answer was incorrect despite the completed
run state.

The revised POSIX projection handles short explicit no-tools questions
about the port of the last or previous server request. It supplies the
validated port only when the most recent local server command is a valid
start request. The label identifies intent without claiming execution.
The native_posix_commands_contract test passed with malformed commands,
unrelated questions, sensitive arguments, an older request and a second
port among the program arguments. The test compares the projected text
exactly. It does not inspect third-party network traffic.

The integrated Mac executable SHA-256 was
`9f5a766761b02c763073e82f17203f19c97487b11fd482a41610ca574c32ec77`.
In the same Edge conversation, repeat the proposal with port 5186 in
both positions. Queue the same port question and stop the pending proposal.
The cancelled option for abe51cdac38048cdbd8d81a08a19ed87 was present
418 ms after beginning the click. Port 5186 remained free.

The new inbox receipt inbox_71cb8e6a18044e33a79978d9645470a8 was claimed by
2c3d3bdf0146c100382b05172762ed1d. Edge displayed exactly **5186** in
35.66 seconds. The journal shows one model request, 1,897 input, 31 output,
zero cached tokens and no tool or operation events. The cancelled proposal
never entered execution. The cinema site on 5173 remained available.

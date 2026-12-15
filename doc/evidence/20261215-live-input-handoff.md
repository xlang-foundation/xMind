# Live CantorServe approval handoff on macOS

On the existing Vue benchmark in Microsoft Edge, session `4359707cf1123cf6be73a58f3239e8af` used Default access and CantorServe Chat with gpt-oss-120b-4080x2. The [new caller](../../Tools/check-application-handoff.mjs) used the [Mac CLI build](20261215-watch-input.md). The backend was already running at submission. It was refreshed with the new executable only after completion.

## Reproduce

Use an authenticated owner connection and the existing idle test session. Set PROGRAM to the absolute xmind binary, PORT to the API port, WORKSPACE to the benchmark root, AJV to the absolute AJV installation and JOURNAL to an unused private path outside the workspace. Provide SESSION and XMIND_AUTH_TOKEN privately. Start once only on a baseline without cinema/filter.invalid.test.mjs. Start makes a billable request. Retain the journal and cursor for subsequent checks.

```sh
handoff_phase() {
  node Tools/check-application-handoff.mjs "$1" "$PROGRAM" "$PORT" "$WORKSPACE" "$SESSION" "$AJV" "$JOURNAL"
}
handoff_phase start
handoff_phase recover
handoff_phase pending
```

Compare the current CLI review and Edge proposal including run, operation, target and complete file content. Approve only the intended test creation. Inspect the resulting code before executing it. Repeat finish after reconnecting to the same backend state with fresh connection settings.

```sh
handoff_phase finish
(cd "$WORKSPACE" && node --test cinema/filter*.test.mjs)
node --test views/browser/tests/layout.test.cjs extensions/vscode/tests/renderer.test.js
```

## Results

* Request `a98143ba-3ba7-4da3-96aa-e389ad560336` produced run `app_04c9c8deef4a283b3c76558d31bcad3284923180f350a96b01efff993eb259ec`. Three separate processes returned code 4 at 29221. The last returned zero new records. The file was absent throughout.
* Edge showed operation `7438c71ce4641172b42489d2bb4bda64`. Review initially opened only diagnostic JSON. The separate Review approvals button exposed the full proposal and allowed one creation. The file digest matched the proposal, `f8f4e6095fe2845a5025357b2243d58c6422e6f790156b6b72ee13ab415a0288`. All three new invalid-query tests and five existing tests passed.
* Finish resumed at 29221 and reached completed at 29289. Full replay counted 236 events, one admission and one successful operation. After restarting the idle backend, replay gave the same results. Edge restored the response and displayed two requests, 8,360 input, 240 output and zero cached tokens. Local input-handoff-1 logs include matching before and after inventories of the CLI, harness, schema, Node dependencies and other cinema files.
* The updated Activity shortcut opens and focuses a matching proposal. Ambiguous matches open the list. Clicking Review on the server request for 5174 focused operation `7d0c85dbd86d6270af0523f203d3e565` with the literal arguments and both decisions visible. Deny cancelled the run. No listener appeared. The renderer and layout suites passed 188 tests with matching review-link-1 inventories.
* The previous cinema process stopped responding after the backend refresh. Edge restored the site through approved run `82110dff0f7549e6b965be7819fc3da3`. The reloaded page showed 1,593 records. HTTP responses on 5173 matched index.html and stars.json byte for byte. Automatic service recovery remains unverified.

This covers a parent restart during approval and backend restart after completion. It does not cover restarting the backend during approval or other platforms.

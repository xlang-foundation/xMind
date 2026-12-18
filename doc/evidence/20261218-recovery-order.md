# Keep test order in timeout recovery

The shared browser and VS Code renderer showed a warning in Activity
but omitted it from Copy recovery report and Draft follow-up. A passing
report before an edit cannot establish the result after it. Repeated
follow-ups could also duplicate the task when a command reported zero
tests or cancelled tests.

The new renderer test failed first on the missing copied warning. It
checks an earlier pass followed by an edit, reports either side of an
edit and then a report only after the edit. It verifies warning refresh,
one original request, no auto-send and no tool strings in the draft.

From the checkout, these suites passed 905 checks with no skips.

```sh
d="$PWD/.agentflow/macos-web-capability"
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test Native/tests/application_session_usage.test.mjs extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

## Mac history replay

The local asset restart preserved counts of 2,119 runs, 8,919 messages,
124,324 events and 1,258 operations. All four served scripts matched
source. SHA-256 of chat.js was
`7277f8314a2b58272882deef386c02a4c51726ddbe1382ded2d06501b5f316db`.
The restored loopback preview returned HTTP 200.

In external Edge select session `45e7f02ed54e235088f62754fc2e4798`,
then inspect failed run `8a681c6b329f45419d2e765c0a04cb39`. The report
showed one of two test reports before the latest edit. Both CTest
processes exited 8 and reported one failure. The intervening edit was
to xlang3/tests/cli/run_pickle_interop.py. Neither command was replayed.

To verify copy without changing the system clipboard, load the served
index and patch-review.js, chat.js and layout.js in JSDOM with a
recording xMindView host. Use the saved run, run.failed event and
operations from the matching loopback API against a private snapshot.
The focused copy check emitted only ready and copy. The updated header
assertions from Tools/check-failure-actions.cjs verified six lines,
including “Test reports before the latest edit · 1 of 2” on line three,
then the three ordered actions. Both reports retained the test count.
The full historical replay tool was not run. Draft generation was tested
with fixtures because the saved run has newer turns. No live timeout was
induced and the installed VS Code extension remains unqualified.

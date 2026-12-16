# Reading saved outcomes after a timeout on macOS

On December 15, 2026 the [duration benchmark](20261215-duration.md)
needed assistance. CantorServe timed out during the final response of
run `cacb9ff873fc461ba3655cac4965a7b0`. The run remains failed.
The new report answers a narrower question. Which actions already ran?

In external Edge, reload session `cab586fbfd4ef8603ea9c2f77d8b7bbd`
with an empty composer and select that run. Compare the report with
`xmind --port "$PORT" --workspace "$DIR" outcomes "$RUN" --json`.

| Saved action | Result | Elapsed |
| --- | --- | --- |
| Edit duration_test.cpp | Change recorded | — |
| First compiler invocation | Exit 1 | 450 ms |
| Second compiler invocation | Exit 0 | 277 ms |
| Test invocation | Exit 0 | 70 ms |

Review on the last action opened the command with the extra
`./duration_test` argument. The report flags repetition without changing
the proposed command. Compiler labels depend on known executable names.
Neither the label nor exit 0 proves that the intended tests ran. The file
record describes an earlier edit and cannot establish current contents.

## Repeat the checks

Run the [UI replay](20261215-failure-actions.md) and
[CLI comparison](20261215-cli-outcomes.md) on the idle local benchmark.
For the focused renderer tests run the following from the checkout.

```sh
node --test --test-name-pattern='local recovery report|command approval flags|failed run shows only' extensions/vscode/tests/renderer.test.js
```

The replay checked 20 reports and 28 recorded results against SQLite.
It restored 93 prompts, including 32 outside the first history page.
The CLI comparison covered 21 runs, 12 file changes and 18 command results.
The UI replay exercised Copy recovery report with a simulated host, leaving
the Mac clipboard alone. It checked the payload without sending a prompt.
The report can include file names. It omits raw arguments, command output
and provider messages.

The integrated editor and browser suites passed 691 and 245 tests.
The staged source passed 685 and 244 respectively. No tests were skipped.
These checks cover the Mac renderer and retained history. They do not
qualify fresh autonomous runs, other platforms or packaged releases.

The first Edge review exposed approval wording on a finished command.
The older deployed script failed the new history assertion. After updating
the service, Edge retained the local-user access warning without prompting
for approval on that command. A click immediately after reload left the
tools group collapsed. Clicking again after history settled opened the
expected action. This timing issue remains open. Both final checks left
741 runs, 366 operations and 47,579 events unchanged.

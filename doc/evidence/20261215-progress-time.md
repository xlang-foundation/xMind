# Live timers, Stop and source context in Edge

Tested the existing Vue benchmark on this Mac with external Edge, Default access and CantorServe gpt-oss-120b-4080x2. Browser and VS Code share the chat renderer. Only the browser was exercised interactively here.

## Reproduction

Open Activity in the benchmark session. Send each of these as a separate turn.

1. Read cinema/missing-reconnect-test.ts and describe its exports. Do not modify anything.
2. Read cinema/index.html and explain in two sentences how search and the gender filter combine, including what happens when the search is empty. Leave the project unchanged.

During the second turn compare the chat and Activity clocks, wait for the quiet interval to exceed 15 seconds and reload the tab before the first visible token. Check the selected ID, duration, request number and quiet time. Expand Finished to verify the tool targets. Check the answer independently using the page's gender and name filters.

## Initial failures

The initial JS regression tests failed because a status refresh lost the phase and HTTP response events did not distinguish first-token wait. With the first timer change, Edge run `4b144bf367224ed8ad26c901cda3bb04` preserved elapsed time on reload but reset the last update from 9 seconds to 0. The journal showed a read of index.html followed by an unrelated read of the previous missing file and an incomplete response retry. During request 3 I clicked Stop. Chat and status displayed Cancelling after 624 ms. The selected run showed cancelled after 1,048 ms and both clocks were hidden. These measurements include Edge automation and represent one cancellation during inference. They do not establish a bound for external side effects.

## Corrected behavior

The browser keeps the last local receipt time and sequence for up to 12 runs per workspace in tab storage. Replaying previously seen events no longer advances this time. This measures when the client last observed new activity. A fresh tab or unavailable storage starts its own observation. Elapsed time uses the recorded run.running started_ms when present. Otherwise the label is Observed. Ticking metadata stays outside the status live region.

The POSIX agent now projects the completed workspace read as a tool call and result before later actions on every model request in the turn. The source is separate from user intent. A new source question following an unanswered message is labeled as the current request. Prior messages and failed attempts remain in history. This reduces confusion between requests without guaranteeing every model selection.

The repeated missing-file run `db52aebd0add47dfb7861b2fcf8f096e` failed before inference at events 27688–27692. The identical HTML question then completed in run `02d4ef664aa748939e211278598cd6ce` at events 27693–27797. Activity showed one read of cinema/index.html. Events 27695–27696 recorded that read. The only model request started at 27698.

- The observed chat ticks from elapsed 15 to 16 to 17 seconds were 1,000 and 996 ms apart. Activity showed the same values. Both displayed the quiet warning at 15 seconds.
- Before reload both showed 28 seconds elapsed and 27 seconds without an update. After reload both showed 29 and 28 seconds respectively, still waiting for the first token on request 1.
- At 74 seconds Edge displayed Writing response, 52 chunks and a fresh update. Both clocks disappeared on completion.
- Edge reported 4,706 input, 117 output, 0 cached, 4,823 total tokens and 1m 19.8s. The model explained that both filters must match and that empty search leaves the gender filter in effect. Female with empty search displayed 819 results. With two spaces around ChAn it displayed 33. Restoring All and clearing search displayed 1,593.

## Local checks

Build the xmind and xmind_requested_source_contract targets and run CTest with the exact native_requested_source_contract name. The contract covers preserving the tool result across later calls and preventing source content from selecting new-project mode. The native test passed. Existing compiler and duplicate-library warnings remain. The deployed executable SHA-256 was `1e16878cc24baf9684add6bf2d21005bea7e75d26071e7a53c6f785a7210e2f6`.

With extension dependencies installed, run the focused suites from the repository root.

```sh
node --test extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{controller,layout,classic-script}.test.cjs
```

The working tree passed 546 tests with zero skips. The existing local build directory retains progress-time-red.log, progress-time-green1.log, progress-time-green2.log and source-read-projection-1.log with before and after inventories. The working tree includes other ongoing changes. These checks do not certify a packaged release or native editor behavior.

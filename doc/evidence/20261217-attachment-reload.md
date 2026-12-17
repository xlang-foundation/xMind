# Attachment recovery during Send and Queue

## Reproduction and fix

The browser skipped every draft with attachments on pagehide, even for
a dispatched request with a durable ID. A reload could leave a developer
without the text or the Check run / Check queue control. Both new cases
failed on d44c788f because the recovery entry was absent. See the local
reload-attachment-red.log in the existing Mac build directory.

Keep the original file references with the scoped check in tab session
storage. Only a reload into the same workspace and conversation within
60 seconds may consume it. Store path, folder ID and optional name.
Exclude file contents. Never stage the recovered files for new work.
A user clicking Check run or Check queue can only look up the original
ID. Editing the text drops the check. A new attachment selected after
reload survives even if it has the same path. Plain unsent drafts with
attachments still do not restore automatically.

With the [existing Mac test environment](20261217-interval-queue-revision.md#copying-recorded-changes)
and updated browser assets, run

```sh
node --test --test-name-pattern='reload during .*attached' views/browser/tests/connection.test.cjs
node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs
```

The tests attach README.md through the tree and hold the POST open during
pagehide. A second page checks the ID against a missing result. A third
page checks the saved ID against a matching run or claimed queue item.
Each case made exactly one POST. Invalid paths and content-bearing records
were rejected. The first successful-response fixture omitted node_id and
the client correctly refused it. Adding the required empty root node ID to
the fixture allowed confirmation. Final run on Node 26.12.0 passed all
1,079 tests in 20.69 seconds with no skips or cancellations
(reload-attachments-73.log).

## External Edge on macOS arm64

Fresh session `034d7d663abf66e94478fc741a3c9821`, existing vue-benchmark,
Default permissions, CantorServe gpt-oss-120b-4080x2, 300 s first output,
60 s idle, 480 s model call and 600 s run. Native SHA-256
`400a82efefa474149a5e3aaad93799402844ccbf0a76e3ca2ea99c349ea8b6af`.
The [approved Makefile](20261217-interval-queue-revision.md) retained
SHA-256 `c0ed55a7ad1b0f30f8bb9d174f1699d6d3d2ab3d4335b569b1a86b174978b485`.

1. Attach intervals.mk and send “Read the attached intervals.mk. Which scientific notation input is tested and what exit code does the test require? One sentence, no edits or commands.”
2. During the first request attach intervals.mk again and queue “From the attached intervals.mk, which sanitizer does the test executable use and is recovery enabled? Answer briefly without running or editing anything.”
3. Reload immediately. Edge displayed one queued item and no staged attachment. The journal showed inbox_d1225cfa4094433fa5d2f5945125130d claimed by the second run. Both user messages listed intervals.mk. No operation ran. Independently check the recipe and compiler flags on disk. The replies correctly reported input `1e2 4`, exit 2 and undefined behavior sanitization with recovery disabled.
4. Reload after completion and expand both turns in Metrics. Final served chat.js matched SHA-256 `72b2b1796e3830ebbc8d9112b7746c6f4dc65d8deab515da3cb3cea8b9c34690` after the final change to retain newly staged files.

| Run | Input | Output | Cache | First token ms | Model ms |
|---|---:|---:|---:|---:|---:|
| 87a4cf3fc82f4c469d3987eb16ffca16 | 1173 | 113 | 0 | 36373 | 44616 |
| 059613904eac52dc05e8601438314bed | 2405 | 113 | 0 | 51847 | 55814 |

Edge matched the model.usage and budget.model_call.finished journal
records at display precision. Total 3,804 tokens, 100.4 s model time
and 100.5 s turn time. The live reload showed an acknowledged queue.
Only the controlled tests forced a missing response. This read-only run
does not qualify the separate denied-edit and rebuild exercise.

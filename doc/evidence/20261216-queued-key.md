# Recovery for queued prompts with an unavailable key

The dispatcher now checks for an active root before asking the executor to start a turn. A provider key failure leaves the prompt queued. The hold applies to that exact input ID. Other prompts wait behind it. Retry delays rise from 5 to 10, 20 and then 30 seconds. Cancelling the head wakes the dispatcher. The hold is an in-memory observation and is recomputed on restart from the saved queue.

## Reproduce on macOS

Run the [session model fixture](../../Native/tests/posix_session_model.mjs) using the [disposable setup](20261216-server-credential.md). Its second pass removes the test key, runs local help, resets the model selection and queues a project question followed by /server. Check the ordered reasons and cancel the question. The local help command must be claimed within the short polling window.

For manual verification, keep that second server alive at the cancellation step. Use the fixture's private environment to run `xmind --port "$PORT" --workspace "$ROOT" inbox "$SESSION" --json` and open the printed browser URL in external Edge. Select Model selection and cancel only the first queued prompt. Check the inbox and the session runs again.

## Results

- Grouped-1279 failed when the test tried to cancel after closing its service. Grouped-1280 moved cleanup before close and passed all 22 selected tests. The simulated execution owner saw one submission before key restoration and one recovered submission. Only the head acquired a run. Session-views-1282 passed 1,016 browser and extension tests.
- Model-1281 and model-1280 passed the HTTP checks. In model-1283 the CLI reported `provider_key_unavailable` followed by `earlier_prompt`. Edge showed recovery guidance, automatic retry and the ordering explanation. After cancelling the first prompt through Edge, the CLI showed one claimed item. Both runs completed, accounting for the original help and queued help. No model execution was needed.
- Deployment 1284 installed Mac runtime SHA-256 `20cc117e858ac7942ff8996eb02d3dffa9bbfe9f5518d2f5d8f33653dba2aba3`. The preview matched cinema/index.html after restart. The benchmark inventory and C++ hashes remained unchanged. The live Edge client reloaded with gpt-oss-120b-4080x2 and Send enabled.

Automatic key restoration was simulated in the native contract. Restoring a live provider key, the full delay sequence, and Linux and Windows operation remain unverified.

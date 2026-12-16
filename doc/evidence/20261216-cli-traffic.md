# Provider activity in the CLI and parent applications

## Local checks

On macOS, build xmind and run the native application CLI contract with Node SQLite and Ajv available. Grouped-964 and grouped-965 passed the 11 selected native tests in 42.41s and 41.32s. The latter included application store checks across event pages and a retry. Input inventories matched. Model-965 passed the separate POSIX selection and restart fixture. Deploy-966 installed working tree binary 0862db06b3feceeddd5a34e83a34a3cf7d4201279a1bc67997718a3dea5bf213 including pre-existing local changes.

With the [scoped CLI connection](20261216-console-environment.md), run watch from cursor zero with JSONL, then with diagnostics enabled. Validate against [the schema](../watch-v1.schema.json). For each sample check the attempt identity, timestamp and matching generic progress cursor in basic output. Resume after the first sample and compare the remaining records excluding observed_ms. Compare with interactive /watch.

Watch-966 observed five samples in 25 events for failed b82077ae, six in 79 events for completed 044df847 and zero in 35 events for older e0148a6b. The terminal reported the retry on the failure and preserved exit 1. Both successes exited zero. Input hashes and journal counts matched before and after replay.

## Live concurrent observation

From the existing [Vue benchmark conversation](20261216-same-function.md) in Edge, use CantorServe gpt-oss-120b-4080x2 profile revision 10 and default access. Send once.

> Read the definition of unref in packages/reactivity/src/ref.ts. What does it return for a Vue ref holding the number 42, and why? Answer briefly. Read only.

For run c5be00d487b040e9892e5c67a4e14743, call followTurn from Tools/application-client-v1.mjs with diagnostics, the current schema, a checkpoint using the Edge run ID for request_id and run_id, the selected session and seq zero. Save each next cursor in memory. Abort the observer on its first agent.provider_traffic, then call followTurn with that checkpoint and a fresh signal. Compare with replay from zero after completion.

The first observer stopped at 69344. The next returned 69345 through terminal 69393. All 59 records including six traffic samples matched except for observation time. One model call and a single 24-line source read at line 229 were recorded. No command or write operation was created. Independent inspection of lines 229–231 confirms unref returns the ref's value, 42. First token took 64,441 ms and the answer took 70,087 ms. Edge reload restored 3,918 input, 86 output, zero cached and 4,004 total tokens. The completed run retained one request.

This live exercise used an in-memory observer checkpoint. It did not restart the backend during generation, test a crash of a host with pending writes, or verify Windows and Linux transport activity.

# CantorServe-first coding-agent target

The current development priority is stronger end-to-end coding with CantorServe's REST API. Cursor, OpenCode and Codex are comparison targets; no superiority claim is established by the existing acceptance receipts.

## First integration target

Use the existing native C++ provider adapter and backend-owned encrypted profile. Discover available models through the configured authenticated catalogue, then use the selected model through the Chat Completions REST route. Preserve the saved endpoint and credentials. Record model changes explicitly; the user authorized alternative CantorServe models when 27B returned HTTP 503. Do not hardcode a server model list or replace the native orchestrator with another agent implementation.

C++ owns model requests, tools, permissions, execution and durable records. Embedded xlang3 owns Python application/tool execution and database I/O. Browser, CLI and VS Code clients share those backend contracts.

## Coding behavior to improve

1. Find the relevant source and repository instructions with focused searches and file pages; retain enough context for correct edits without repeated broad inspection.
2. Complete the requested change across source, exports and relevant tests. Treat generated declarations and unchecked builds separately from type correctness.
3. Run the project's actual checks, repair failures within the same authorized task when possible, and report exact remaining work when a limit is reached.
4. Retain failures, permissions, supplied usage, workspace ownership and original observations. Restore completed history without replaying effects or inference.

The current native improvement bounds directory, fuzzy-find, glob and search result rows in the model request. Existing file-content and command-log bounds are separate. Complete result rows remain in order; recent observations receive priority. Stored originals, source coverage limits and provenance remain available. This is a request-size improvement, not evidence that a real-model task is faster or more correct.

## Comparative acceptance

Use the same held-out repository tasks, starting revisions, model/backend where supported, permissions and time limits for each harness. Check final changes and run independent tests. Record completed tasks, correctness, unneeded edits, recovery from real failures, context/request bytes, supplied token usage and elapsed time. Missing usage or costs stay unknown. Compare small fixes, cross-file features, type/API changes, failing-test repair and long-history continuation separately.

CantorServe live acceptance must use the actual xMind UI or interactive console. Synthetic REST peers validate protocol and native contracts separately. Do not replay settled roots or use direct chat scripts as product acceptance. Keep the current 120-second model, 60-second idle, 600-second root and 120-second process limits unless the user explicitly authorizes a change.

The required [multi-project, multi-turn matrix](cantorserve-multiproject-benchmark.md) covers Vue, C++ and Python through xlang3. Live coding qualification is pending provider availability. The installed 0.1.87 release and existing workspaces/history remain preserved while development is qualified. Current tested scope is recorded in [validation status](VALIDATION_STATUS.md).

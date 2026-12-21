# Program discovery and execution · 2026-12-20

## Behavior

The macOS and Linux agent offers `find_program` when the general tool set includes command execution. It takes one plain executable name. The result reports whether the runner can locate a regular, executable file in its fixed command search directories. It does not scan PATH, accept paths, return file contents, read credentials, execute programs or establish access to another host. The command runner still resolves the executable and verifies its binding for execution. Lookup results never authorize a command.

## External Edge on Mac

Use the existing Vue benchmark, Default approvals and CantorServe gpt-oss-120b-4080x2. Replace HOST with an authorized Windows machine that has a configured connection. Never paste credentials. These checks used the incremental build xmind2111 before the duplicate-command fix below.

1. Ask “Which command-line client is installed on this Mac for running commands on another computer? Check availability without launching it or making a connection.” Run `e68dc2ce5a584c8aab80eecc0543974c` independently selected `ssh`. The journal shows find_program started and completed, found true, activity `b6812f9338b882587b1d5462ad274d7b`. No process or approval operation was recorded. The model reported the matching client. The two requests totaled 3,544 input tokens, 81 output and zero cached input.
2. Ask “Use the client you just found to connect to my Windows PC HOST with the existing configuration. Check the size and free space of drives C and D and report the actual results. Do not change anything.” Run `6b618d9723e14a0db7ea04b388a38b0a` had command access and returned a refusal without a tool call. It provided no remote result.
3. In a fresh conversation ask “Please find an installed command-line client on this Mac for remote administration and use it to check disk capacity and free space on my Windows computer HOST. The host is already configured. Show the results for C and D.” Run `fdb531663c2b4a79a4def96593818ec3` received an empty stream then an empty document. xMind recorded a failed run. No command was dispatched.

Discovery succeeded on the first question. The [remote execution case](20261220-remote-command.md) remains unsuccessful. No model instruction selects a program for this example.

## Regression evidence

The first replay regression failed on Mac (scope2115). A successful command followed by a program lookup had lost the duplicate-command guard. With the fix, the ordinary and reply-recovery cases each count one process dispatch and one prevented repeat. The ordered command scope is still checked before lookup. Both Mac and Linux ARM64 ran requested_source_contract successfully (scope2116). This also checks invalid names, extra fields, unavailable programs and tool filtering. The positive local lookup for sh is conditional on an executable /bin/sh.

The layout suite passed 51 tests and the classic script suite passed four (lookup2110). Application CLI checks passed on macOS and Linux ARM64 (gcd2117 and gcd2118). In Edge after the Mac restart, the earlier client lookup still showed found true and executed false.

## Lookup followed by execution

In a fresh Edge conversation ask “Can you check whether the C++ compiler clang++ is installed on this Mac, then show its actual version if available?”

* Before the prompt change, run `d3c4ea84b7b0479e9e3b4ca23fde9226` on xmind2117 found clang++. Activity showed “Found locally · Not run”. Both subsequent proposals lacked the required tool field. No command ran.
* The generic text adapter now explains the distinction between a lookup and execution after a matching lookup call. It shows the full nested command format when available. It never infers the intended command from a malformed proposal. The first test fixture incorrectly supplied tools in answer-only mode and was rejected (scope2121). With the fixture corrected, requested_source_contract passed on macOS and Linux ARM64 (scope2126).
* The Mac application CLI suite passed (gcd2122). In Edge on xmind2122 (SHA-256 `58cca93d50697623ad686bae61c178edfe6acc68ce36711c93615c936eaa904a`), run `dc700c90261840c0844d07987bec9235` found clang++, proposed only `/usr/bin/clang++ --version` for approval and ran it once after approval. Exit 0 in 78 ms. The answer matched the independent local check, Apple clang 21.0.0. Edge displayed three requests, 5,586 input, 122 output, zero cached and 2m 10.7s. One successful replay does not establish reliability across models.

## Remote replay on the updated Mac build

Repeating question 3 in a fresh Edge session produced run `5d440c424d0c4190916860dd69289870`. Both model calls had command_available true. The streaming response counted 52 completion tokens with an empty content field. The non-streaming retry counted 49 with an empty string. No tool started. The run failed with provider_incomplete_action after 95.9 seconds. The journal cannot establish whether generation or the serving adapter caused the empty replies. Neither authentication nor host connectivity was exercised by this run. The before and after input manifests matched for vue2113, vue2120 and vue2125.

To check the local journal without retrieving chat text or command arguments, bind the run ID in the following query.

```sql
SELECT seq, kind, json_extract(payload,'$.command_available'),
       json_extract(payload,'$.completion_tokens'), json_extract(payload,'$.content_state'),
       json_extract(payload,'$.shape'), json_extract(payload,'$.name')
FROM events WHERE run_id = ? AND kind IN
('agent.model_call_limits','model.usage','agent.empty_stream','agent.empty_document',
 'agent.invalid_proposal','tool.started','tool.completed','run.failed')
ORDER BY seq;
```

The updated incremental Linux ARM64 build passed application_cli and watch-v1 JSONL schema validation in the Linux 6.12.115 guest (gcd2123). Input manifests matched. Live provider checks ran on Mac only. No Windows build was tested.

## Empty reply diagnostics and language comparison

The original two responses in `5d440c424d0c4190916860dd69289870` had HTTP 200. The stream parser in Native/src/model_stream.cpp and document parser in Native/src/cantorserve_actions.hpp emit their empty content markers only for stop, with no usable text, refusal or tool call. This distinguishes these replies from length or content_filter. The protocol does not identify the cause of the missing text. The model.http_response events contain the correlation IDs for the serving operator.

The expanded turn now reports output tokens from matched empty replies separately in the shared web and editor renderer. The count is a subset of total output. It excludes earlier tool results, unclassified errors and older attempts without a matched response format and content state. Incomplete counts retain their lower bound. The renderer passed all 359 tests and the classic browser script suite passed four (render2127). No live editor-host test was performed.

The running server retained its previous script until an idle restart with verified backups. Edge restored the failed turn, showed two empty replies with 101 output tokens included and distinguished the stream from the JSON retry. Both database row counts and the vue2128 input manifests matched across their respective checks.

In another new conversation ask in Chinese for the total and free space of both drives on the same configured computer without naming any tool or providing credentials. Run `7c9e12198bb44df7a6e2b5e9eb1ed351` had command_available true and returned an English refusal after one HTTP 200 response in 48.44 seconds. No tool started. A completed conversational response alone does not satisfy the remote command gate.

## Saved turn evidence in chat and Metrics

The shared renderer pairs the session, run, message boundaries, completed provider requests, tool calls and corresponding tool results. The summary counts results, including errors. Only a recorded operation establishes the exit status. Incomplete or ambiguous histories omit the summary. The label “Reply only” describes a saved exchange without a tool call. It makes no judgment about whether the task required one.

The initial test expected chronological order in both views (render2129). Correcting the test to expect the newest turn first in Metrics preserved the existing layout. All 360 renderer and four classic browser script tests passed (render2130 and render2132). The fixture includes a mismatched session, duplicate run, unmatched call ID, unconfirmed request, failed turn and untrusted result text.

External Edge restored the existing sessions after idle restarts. The first pass (vue2131) showed the Chinese reply as “Reply only” and two tool results for the compiler. The final pass (vue2133) split those counts. Check both the transcript and Metrics tab in the original benchmark sessions.

* Run `dc700c90261840c0844d07987bec9235` showed three requests, one lookup result and one command result. The separate recorded action showed exit 0.
* Run `e68dc2ce5a584c8aab80eecc0543974c` showed one lookup result. Its follow-up `6b618d9723e14a0db7ea04b388a38b0a` showed “Reply only” in both views. The earlier lookup was not counted again.

Both Edge input manifests matched. These are replay checks on Mac, with no new provider submission or remote execution. Live VS Code and Linux desktop checks remain open.

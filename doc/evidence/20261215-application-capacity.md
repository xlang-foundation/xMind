# Application capacity and recovery on Apple Silicon

The [previous two-window check](20261215-two-application-windows.md) found that worker saturation returned the same CLI result as a lost reply. This check used the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44. External Edge and separate Node host processes shared the same local runtime. Default access, CantorServe Chat gpt-oss-120b-4080x2, 600 seconds and 16 model calls per turn.

## Build and contract checks

Built from e0ccca0c plus working changes. Both incremental builds passed the requested source and chat provider contracts and the application CLI suite with Ajv. Both retained existing override and duplicate library warnings. Build and CLI input inventories matched before and after each check.

| Trial | Binary SHA-256 | Build inventory | CLI inventory |
| --- | --- | --- | --- |
| Initial | 60c58143238591592506a8e97292a95e76be803cf09822601dd31d41c75b80e3 | a42aeb3084f7a38f06a0e61f31b17f66bce682a7300834514f0eb688b9a4779c | d0df73c19a3ed7a17b0175ee7dfa639399593d151034eb1a432ba882177e97ff |
| Final | 2bc114e51b0bc742f8ef37d3b96665c79b6f171733f8f96c454e06e2f07cf816 | 0f4b2ba0842d860aed8d33ef2c3e5478d23378264d2f4babde03acd8994f6bab | 552556b3790e98294247e31bc9203a29058ff8712b83e38ae072fe6d759c5e71 |

Initial request b08984d4-7225-4ca0-8559-816069d61ca7 received two capacity rejections with 28 sessions unchanged. After cancelling the waiter, one retry read intervals.mk and answered the minimum endpoint and output correctly in 33.67 seconds (967 input, 74 output, zero cached). Edge displayed a nonbreaking hyphen for the minus sign. This build used exit 6, which conflicts with the reserved timeout code. The final build uses 8.

The [contract suite](../../Native/tests/application_cli_contract.mjs) checks structured rejection, generic 503, duplicate fields, extra fields, other request or workspace, changed revision, incorrect reason, admitted or malformed flag, concurrent retry, wrong caller and lost retry reply. Each rejected response has empty stdout. Generic failures stay unconfirmed. The test host reconciles a lost receipt without a second POST.

## Repeat the live check with fresh request IDs

Use [applicationStore](../native-interactive-cli.md#durable-parent-application) with separate caller scopes, authenticated CLI connection, revision 1 and no supplied session ID. Preserve the envelopes and keep approval decisions explicit.

1. In Edge request `/server start 5173 / node node_modules/serve/build/main.js cinema --no-clipboard -l tcp://127.0.0.1:5173` with the port free. Leave operation 8a73a08fec1e8b6bb33f561a9ba83f90 on run 7827c184b0724f4eaf54087243432ee9 awaiting review.
2. Start `/server status 5173` in a CLI caller. Its worker waited for exclusive access. The request was 7ca5f755-c606-4b14-9766-71db00bfcfa7.
3. From the other caller send “Read intervals.mk and tell me the exact input pair used in the negative overflow test and its required exit code. Do not edit files or run commands.” Request fd816bf2-6e65-48df-a2ff-624721c01b6f returned code 8, busy true, admitted false. Its derived run lookup returned exit 1. The saved host had zero events, offline resume gave the same result and the 30 session IDs were unchanged.
4. Changing that request's prompt to the status command returned conflict (1). Exact retry while full returned busy again. Cancel only the waiting status run app_c3d0d667953b33082677fc1b5b911f5eb3e9b7159a5cef5a61e572c5c4917208. The CLI returned pending, followed by exit 130 at 36108. Only queued, running, tool.started and cancelled events were observed.
5. Reopen the caller and use retryBusy with the original ID. Review and allow the original service start in Edge. The cinema site again showed 1,593 entries. The host acquired one new session b08679712753b621c5a0e8423e5dfe83 and one run app_d9937e87b22d266f403aca459040bfe6d2d921f77b765271f918fe17ed0eb4da. One read and one model call completed at 36153. No command or edit ran in this turn. A further retryBusy was refused locally. Edge reported “-2147483649 0” and exit 2 in 31.06 seconds (969 input, 65 output, zero cached), matching the file and CLI.
6. Continue from Edge with “Now compare that case with the adjacent valid boundary in intervals.mk. Give both input pairs and the expected result for each. Do not change files or run commands.” Run 08805cae1d6b4c27a2efda545b85bb70 failed at 36169 with provider_incomplete_action. Two HTTP 200 responses, 1459/41 and 1570/39 input/output, no cache hits, 53.58 seconds, no tool execution.
7. In the same Edge session send “Read intervals.mk and compare the negative overflow case with the adjacent valid boundary. Give both input pairs and the expected result for each. Do not change files or run commands.” Run 110115b5d0714c77a991cbed90408d2b read the file before inference and completed at 36257. Edge showed 1900/212 input/output, cache 0 and 53.94 seconds. Independent execution of intervals_demo with -2147483649 0 produced invalid input and exit 2. With -2147483648 0 it printed 2147483648 and exited 0. Both matched the answer. This intervention does not establish automatic recovery.

Final input inventory 7c1284b7626f18b74ef93779b2b6b751e16997f0a450561c280b0e099c6d231b was unchanged across live testing. It covers the executable, Node, application modules, schema, benchmark interval sources and Node dependencies. The test exercised a saturated POSIX preflight. A worker race after preflight may still leave an empty session. Other 503 responses remain ambiguous. Linux, Windows and VS Code execution were not tested here.

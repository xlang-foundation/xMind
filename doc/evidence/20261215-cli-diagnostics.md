# CLI failure replay on macOS ARM64

The default v1 projection returned a failed state without the reason recorded by xMind. Applications can now [request diagnostics](../native-interactive-cli.md#opt-in-to-failure-diagnostics) on exec and watch. The backend and CLI independently restrict the fields. Applications should check the capability first.

## Automated checks

From the repository root, build xmind and xmind_cli in the existing Mac build. Use the two configurations from the [watch input check](20261215-watch-input.md), with the absolute extensions/vscode/node_modules/ajv path for validation. The second configuration used CTest with the exact filter `^native_application_cli_contract$`.

The first integration test failed at line 428 in diagnostic-test1.log. The outer launcher rejected the extended exec invocation with exit 2. After correcting its argument check, both configurations passed in diagnostic-test2.log. Both passed again in diagnostic-test3.log with additional uncertainty checks. The independent HTTP peer supplied 429, worker 503, timeout, unknown reason, invalid retry value and private text fixtures. Assertions cover explicit opt-in, filtering, old output, unsupported discovery without submission, a single exec write, cursor replay and schema validation. The peer exercises CLI filtering. Live replay below exercises the real backend projection.

The working tree included earlier local changes. The staged HTTP source also passed a Clang syntax check against local headers. Compiler and duplicate library warnings remain. Before and after inventory digests matched for each final stage.

| Input or binary | SHA-256 |
| --- | --- |
| diagnostic-build4 native inputs, SDK, runtime, tools, caller and schema | 02737b3b2aca774400c041691eb7b25f59ff6f4d8b2486e75bbd9e3c39f2b471 |
| diagnostic-test3 including binaries, libraries, runtime files, web assets and validator | b17f8a9debb38052ba8f0f232ba7f32de9d50e148771192ab86c8d3876490ff5 |
| xmind | c46054a09efb070bd3b49f9ee1af6090ff9aba56eec4ef0c0ca400fdacc51b9e |
| xmind_cli | e68a59d3520a93e1f9533100f12afba125c5807093f228de7c4fdc5e51d6071d |

## Live replay

In external Edge with Default permissions, stop the existing cinema service before refreshing the idle runtime. Stop run 9ed83b6183a84f689ddfcf9c2a54cf6e completed. All 18 sessions were idle. Edge restored the conversation, CantorServe selection and C++ usage. Review and approve the original Node command on loopback port 5173. Run 436faa81c1d444c38d3fbdd2f37b4514 completed. Edge showed 1,593 records and the served JSON matched disk.

In the existing vue-benchmark workspace, session 4359707cf1123cf6be73a58f3239e8af contained five failed runs. For each, read the events and select the sequence immediately before run.failed. Call workspace-scoped watch twice from that cursor, first with --jsonl alone and then with --jsonl --diagnostics. Both calls returned exit 1 and one schema-valid record with the original session and terminal sequence. The default payload contained only state. The diagnostic reason matched the journal in all five cases.

| Run | After | Terminal | Reason |
| --- | ---: | ---: | --- |
| 03da34699b3d451db082eeff4a061394 | 24362 | 24363 | no_server_in_session |
| app_3c4b383a450eb6e89ac58d6c5bcf138bd253cb1d73fdaa4e34b0ee044927f64f | 25588 | 25589 | provider_incomplete_action |
| app_822f6de75839880c592bcd8584b31a27e7fcdd7202dd7b4796bc7942fca52fc5 | 25903 | 25904 | provider_incomplete_action |
| 1f40dd0257c2467d9efd74522d7ca0e0 | 27605 | 27606 | requested_source_unavailable |
| db52aebd0add47dfb7861b2fcf8f096e | 27691 | 27692 | requested_source_unavailable |

The same 91 runs and states remained after replay. A Node application separately recovered the third run from its original request ID with diagnostics enabled. All 299 events passed schema validation. The last event retained the incomplete action reason and the in-memory host store returned the same terminal result offline. This check did not launch another model request. Live worker dispatch, Linux and Windows remain unverified.

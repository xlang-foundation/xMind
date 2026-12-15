# Recover a turn before its first checkpoint on macOS

The [v1 Node caller](../../Tools/application-client-v1.mjs) accepts one of input, checkpoint or recover. The recovery path uses only discovery and workspace-scoped watch. It relies on the v1 key in [native admission](../../Native/src/http_server.cpp). If the key format changes, the caller and server must be tested together. An address or derived key alone cannot prove the backend is the original one. The parent must retain the authenticated backend binding.

## Controlled faults

Repeat both [application contract invocations](20261215-embedded-caller.md#reproduce). Both passed with the existing Mac binary (SHA-256 `1e16878cc24baf9684add6bf2d21005bea7e75d26071e7a53c6f785a7210e2f6`). Local logs app-recover-2 and app-recover-standalone have matching before and after inventories of the test and caller sources, schema, executable, Node, browser assets and dependencies and runtime libraries. Initial failures remain in app-recover-red and app-recover-abort-red. The former reached discovery with contradictory arguments. The latter ignored abort.

* A controlled peer dropped the admission response. Exec exited 7. Recovery with watch-only capabilities received the original two records. Exactly one POST occurred across submission and recovery.
* Mixed modes and recovery payloads containing prompts failed before discovery. Wrong session and request IDs committed nothing. A workspace mismatch prevented an event read. An absent run returned unconfirmed without a checkpoint.
* Abort during an idle read closed the child. An already aborted signal issued no new observation. Abort during commit saved sequence 12, then a fresh observer read 13, 14, 16 and 19. The peer accepted only GET requests during this test.

## Existing real CantorServe turns

Use the [Node example](../native-interactive-cli.md#node-application-example) on the local backend and existing vue-benchmark workspace. Pass request ID `1094fe05b4b63a149ae0b874c253d47c` and session `4359707cf1123cf6be73a58f3239e8af` to recover. The original turn returned 52 validated records ending at 24885. Resuming after the first yielded the same remaining 51 sequences. A fresh unknown ID returned code 1 with unconfirmed true.

Run [the reconnect check](../../Tools/check-application-reconnect.mjs) in resume mode using the [third live journal](20261215-live-reconnect.md). Replay from its header alone matched the saved prefix plus the checkpoint continuation. All 20 records matched digest `93a2f346a171ae9cde173aa68f7ea76a86096a25390477e9dfa67b890a62f43e` through sequence 27592, including the expected answer, one request, 4,643 input, 159 output and zero cached tokens. The benchmark module hash stayed unchanged.

These live checks only read existing runs. The dropped response was simulated. A live lost receipt during an approved edit, independent file-effect verification, Linux and Windows remain open.

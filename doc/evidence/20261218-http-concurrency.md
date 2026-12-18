# HTTP concurrency errors on macOS ARM64

The stream parser already identified explicit concurrency errors after
HTTP 200. HTTP 429 discarded the same code. The transport now retains
`concurrency_limit_exceeded` on 429 and the journal, diagnostic watch,
human CLI, failure card and expanded request details distinguish it
from quota and rate errors. There is no new automatic retry. A generic
429 still has unknown cause. Previously discarded codes cannot be restored.

## Reproduce

Use the existing Mac build directory with the repository test dependencies
and the same isolated native source setup as the
[empty reply checks](20261218-empty-response-formats.md).

```zsh
d="$PWD/.agentflow/macos-web-capability"
build="$d/.native-source-179/build"
cmake --build "$build" --target agentflow_repository_contract xmind_posix_commands_contract xmind_requested_source_contract agentflow_chat_provider_contract xmind xmind_cli -j 3
ctest --test-dir "$build" -R '^(xlang_repository_contract|native_(requested_source|posix_commands|chat_provider|http_cli|cli_output|application_cli)_contract)$' --output-on-failure
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
clang++ -std=c++20 -fsyntax-only -INative/include -INative/third_party -I../xlang3/sdk Native/src/agent_worker_model_host.cpp
node --check Native/tests/agent_worker_coding_server_contract.mjs
```

Seven native checks passed. After expanding the watch schema and adding
the two application replay cases, the application CLI check passed again
and confirmed JSONL schema validation. All 897 browser and editor checks
passed. The worker host and Windows fixture had syntax checks only.

The controlled HTTP peer returned the same code on 429 with a 60-second
delay and on 503 with an HTTP date. Only 429 retained the code. Both kept
their retry instant and the peer verified one request per route. The CLI
test verified the wait guidance, UTC retry time and exclusion of private
body text. Renderer checks covered the worker and direct paths, absolute
retry time, expanded details and an unrelated 503. No live provider
overload was induced. Linux and Windows execution remain open.

## Mac runtime and external Edge

Stopped the owned cinema preview through its session, checked for zero
active runs, pending operations and queued messages, and verified the
snapshot with quick_check. Restarted the local service with the following
SHA-256 hashes. The native build used the isolated source copy, excluding
unrelated worktree edits. Existing compiler and duplicate library warnings
remain.

| File | SHA-256 |
| --- | --- |
| xmind | 2b79ff3dfdd646ca7958feeffae68f806c811c02e7fa7204c4b761f8bdfeb6f6 |
| chat.js | 72c6d79e637a1298063618e0da381812b3a2226b81f41aea5d180c2f15ccc629 |

Before and after restart, the database contained 2,084 runs, 8,792
messages, 122,620 events and 1,232 operations. Edge restored the
[interval session](20261218-interval-recovery.md) with 46 turns, 86
requests and 79 measured requests. Its last turn still had 14,803 tokens.
Approving operation `0c9ad4fd38c7e4b98422346cb774e08c` relaunched the
same loopback server on port 5173. Edge showed HTTP 200 and 1,593 actors,
774 male and 819 female. This verifies recovery separately from the
controlled HTTP failures.

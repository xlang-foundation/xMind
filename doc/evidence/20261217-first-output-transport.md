# First-output deadlines and stream cancellation

## Scope

The chat adapter already passes a first-output predicate into the native
transport. WinHTTP did not check it and the provider contract omitted two
stream cases on Windows. On macOS and Linux a single curl dispatch can
deliver body callbacks between checks of the outer clock. Check expiration
before delivering successful body data and preserve cancellation when both
conditions become true. Keep HTTP failure diagnostics separate.

WinHTTP now checks the supplied clock on its caller thread between waits
of at most 25 ms, outside the callback mutex. Calls without that clock still
use one interruptible wait. This does not configure the Windows agent's
profile or extend its total time budget. Windows integration still requires
a build and an actual run with a configured first-output limit.

## Reproduction

Use an already configured native test build with Node available. The
controlled peer binds loopback and checks the exact request sequence.
No production key, profile update or real provider quota is required.

```sh
cmake --build "$build" --target xmind agentflow_chat_provider_contract
ctest --test-dir "$build" -R '^native_chat_provider_contract$' --repeat until-fail:3 --output-on-failure
```

The test uses a 300 ms first-output limit, a 1 s idle limit and a 3 s
overall limit. These short timings apply only to the controlled peer.

| Case | Required observation |
| --- | --- |
| No headers | Deadline during response headers before idle expiry |
| Comments every 50 ms | Deadline during response body with no model output |
| Immediate A, comments, B after 600 ms | Complete AB despite passing the first-output limit |
| Stop 75 ms after first body | Cancelled before idle expiry, no model output or extra request |

The portable wait test additionally checks a silent pending read, a late
ready signal, on-time data, lock ownership and cancellation. The peer
still runs the existing idle, malformed reply and HTTP retry-hint cases.

## macOS arm64 results

The isolated build used the existing native baseline and the changed
transport and test files, excluding unrelated worktree changes. Chat
provider contract SHA-256 25e95621cdfcde1ffc08af0f79c39128efc7f9aefb075f37d792bd25d23120a7
passed three consecutive runs in 3.73, 3.48 and 3.52 seconds. A second
CTest pass included web stream, application CLI, POSIX commands, chat
provider, model stream protocol, Gemini stream and Anthropic stream.
All seven passed in 56.08 seconds.

Installed xMind SHA-256 6b5f5871d4ec8427de75ee916a8e9ed90a34089ce5f2e0811aba2212105a304c
on port 52337 after stopping the managed preview. The backup integrity
check passed. The before/after comparison found no missing or changed
records among 1894 runs, 8235 messages, 113454 events, 1087 operations and
122 inbox entries. Restarted the owner preview in Edge and checked all
1593 displayed records on port 5173.

## Live CantorServe cancellation and queue

In external Edge, session 64592801c6d5fb34f0936bb6e6819b6f in the existing
Vue benchmark, use Default permissions. The actual limits were 300 s
first output, 480 s total call and 60 s idle.

1. Send “Read streak.cpp and explain its test coverage in detail. No edits or commands.”
2. Queue “Read streak.cpp and tell me in one sentence how it treats equal adjacent integers. No edits or commands.”
3. Stop the selected request when the UI shows a stream comment and is
   still waiting for the first token.

Run 37338894efa740c49b01f06ba1bfbe28 received HTTP 200 and a comment.
It ended cancelled after 21.35 s. Edge showed unknown usage and no answer.
The queued question started automatically as 3100de0c4ffe1a802e8e02e641022691.
Reloading at 68 s restored the same active run and the cancelled turn.

Each run had one model call, one HTTP response and one read. The inbox
contained one claimed entry. Only the second run produced an assistant
message. It correctly described the strict comparison and reset to 1
in streak.cpp lines 15–20. Its complete 116-line read matched the
independent file hash after the run. No edit or command ran.

The gpt-oss-120b-4080x2 follow-up recorded 18 traffic samples, first token
at 214.002 s and completion at 216.904 s. After another Edge reload the
cancelled turn still showed unknown usage. The completed turn displayed
one request, 2009 input, 74 output, 0 cached, 2083 total and 3m 36.9s.
Those counts matched model.usage. This demonstrates client cancellation,
queue recovery and persistence. It cannot establish whether remote inference
stopped on disconnect or explain the long first-token wait. No Windows or
Linux run was performed and the live stream did not hit the 300 s limit.

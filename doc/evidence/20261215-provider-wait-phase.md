# Provider timeout attribution on macOS arm64

The [previous follow-up](20261215-refactor-intervals.md) failed after an
approved edit. Its JSON retry recorded 60,165 ms elapsed, a 60,000 ms idle
limit and a 300,000 ms call limit. Its transport phase was never recorded.
Replaying that failure cannot establish why the upstream service went silent.

On December 15 the integrated POSIX build moved call budget calculation
past source reads, guidance verification and admission. The run still has
600 seconds, each CantorServe call at most 300 seconds and idle waits
60 seconds. The [timing helper](../../Native/apps/provider_timing.hpp)
rounds down to milliseconds. An exhausted budget stops dispatch.
The installed binary SHA-256 was
`45017f65873e50c7a237bf14183c64e7959a94183bccb0736dd7068b2613ac20`.
This build includes existing local changes outside the timing patch.

## Controlled checks

In the configured integrated build run the following with BUILD pointing
to the CMake output directory. Use the existing benchmark as the configured
workspace. Run the [application test](../../Native/tests/application_cli_contract.mjs)
with the matching runtime and AJV for strict record validation.

```sh
cmake --build "$BUILD" --target xmind xmind_posix_commands_contract \
  xmind_requested_source_contract agentflow_chat_provider_contract -j4
ctest --test-dir "$BUILD" --no-tests=error --output-on-failure \
  -R '^native_(requested_source|posix_commands|chat_provider)_contract$'
```

All three passed. The [loopback peer](../../Native/tests/chat_provider_peer.mjs)
withheld headers for one JSON request and delivered half a document for another.
Both hit 300 ms idle limits before their 3 s deadlines. The adapter retained
the distinct phases without publishing a partial action. Separate SSE tests
covered headers followed by silence and an incomplete frame.
The CLI contract passed, including the JSONL schema, valid timeout fields and
rejection of unrelated or malformed diagnostics. Eight JS test files covering
the browser and VS Code passed 684 tests with no skips.

## Live Edge and CLI replay

Session `1e2f123200e24560d26a0db70e805bf1` used Default access in the
existing Vue workspace with CantorServe and `gpt-oss-120b-4080x2`.

> Read intervals.hpp and explain in two sentences why covered() can represent the full signed 32-bit endpoint span. Give the numeric answer for that span. No edits or commands.

Run `bdfe77a6db0a41a3997b2bdf3ec94104` read the header at 39795,
then completed at 39929. Edge showed 73.1 s and one request with 2,930
input, 174 output and 0 cached tokens. A healthy turn can exceed the idle
limit while data continues to arrive. The answer matched the compiled demo
on input `-2147483648 2147483647` (4,294,967,295), but described the cast
imprecisely. The operand is widened before subtraction.

With an authenticated local CLI, run `watch RUN --after SEQ --jsonl --diagnostics`.
The successful run replayed after 39795 with identical counts and exit 0.
The earlier failed run `64c533d1e5d1cba2411fa5b5589fc0d3` replayed after
39637 with exit 1. Edge retained the single applied edit. The CLI omitted
unrecorded phase and format. Both terminal cursors yielded zero further
records. AJV validated every replayed record.

> Read intervals.hpp again. Quote the exact line that adds the last interval to total. Does it cast an operand before subtraction, or cast the result after subtraction? Explain why that distinction matters. No edits or commands.

Run `eded5e2160dc45b0ad700d400e4754a6` read the header at 39933.
Edge showed 102 chunks at 71 seconds and completed at 75.3 seconds.
It quoted line 38 exactly, `total += static_cast<long long>(curR) - curL;`,
and correctly explained promotion before subtraction. CLI replay after
39933 matched Edge (3,115 input, 204 output, 0 cached, one request).
The terminal cursor 40086 produced no records. Neither live turn issued
a mutation or command. The header digest stayed unchanged.

The new phase fields were tested under controlled failures. The two live
requests were healthy and did not exercise the JSON retry. A live fallback
success, Linux and Windows runs and installed VS Code parity remain open.

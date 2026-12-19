# Vue feature discovery after empty provider replies

Mac arm64, 18 December PST, Edge 159.0.4402.55 headless, Default access,
private two-workspace owner at port 56384. Use CantorServe with
gpt-oss-120b-4080x2. Run budget 1,800 seconds, stream 480 seconds,
first output 300 seconds, idle 60 seconds, document reply 300 seconds.
In the existing Vue benchmark at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44
start a new session in Edge each time and submit exactly once.

> In Vue shared, add a public isBinaryString helper that accepts unknown values and returns true only for nonempty strings containing just 0 and 1. Include unit tests in general.spec.ts and run the shared tests. Keep unrelated changes intact.

The benchmark includes prior edits. Starting SHA-256 digests in packages/shared

- src/general.ts `886c24f66d0cffbbb824ff60742d016d8b85272b55938de6be745246d40bf7bb`
- __tests__/general.spec.ts `3997e41dc3c3f22610fb2821ea17006f18e6b0f0b8fcbf6231af5db1b420dc00`

Before edits the built export was absent at runtime and a strict TypeScript
consumer reported TS2305. The working tree patch was captured locally.

## Attempts

1. Original run `15f4c2d147b74f8fa46e7f0454f59bea` failed with two empty replies,
   3,007 input, 83 output and zero cached tokens. No tools ran.
2. The first change narrowed the empty-reply retry to list_files. Run
   `f2ba7510d60b4497b17d5caadb6a3399` tried the nonexistent directory
   shared, then received two empty replies. Edge and SQLite agreed on
   5,348 input, 157 output and zero cached. All 58 native tests passed
   on this intermediate build. This was a failed benchmark.
3. Native SHA-256 `736c2ab89f4bb88f10ce9318e30db3c787a937d9365ed69aec539aeaa2f323d2`
   told the model to avoid guessing directories from package names.
   Run `6944a90790d04095afca70d120d5dd41` listed the root at event
   128527 after an empty stream. The document follow-up was empty at
   128535, then its stream retry was empty at 128548. The run failed.
   After reload Edge showed four requests, 6,690 input, 143 output,
   zero cached, 6,833 total and 128.7 seconds. SQLite matched all counts.
   The original Vue diff was byte-identical after all three attempts.

## Native verification

The initial regression failed with “Empty feature reply needs read-only
discovery”. The new rule applies to a subset of English feature requests
including tests. Preserve planning restrictions and apply the existing
directory validator. A feature listing must not be projected into a
files-only menu that hides subdirectories. In the existing private build
with Native/src/cantorserve_actions.hpp and Native/tests/chat_provider_contract.cpp
synchronized, run the following.

```sh
cmake --build "$build" --target agentflow_chat_provider_contract xmind -j 4
ctest --test-dir "$build" -R '^native_chat_provider_contract$' --output-on-failure
ctest --test-dir "$build" --output-on-failure
```

The provider test and all 58 native tests passed in the final build
(full suite 90.75 seconds). The build still reports warnings including
duplicate libraries. End-to-end Vue qualification remains open.

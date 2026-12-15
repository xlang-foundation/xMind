# Read-only source questions in Edge and the CLI

## Reproduction

Use the [two Vue prompts](20261215-native-source-search.md) exactly as written, in order. Both end with explicit instructions against edits and commands. Run in the same Mac ARM64 workspace and Edge session with Default access and CantorServe gpt-oss-120b-4080x2. Use a separate authenticated CLI observer for each turn with `watch RUN_ID --after 0 --jsonl --stop-on-input --diagnostics`.

```sh
d=.agentflow/macos-web-capability
cmake --build "$d" --target xmind xmind_posix_commands_contract xmind_requested_source_contract agentflow_chat_provider_contract -j 5
ctest --test-dir "$d" --output-on-failure -R '^(native_chat_provider_contract|native_posix_commands_contract|native_requested_source_contract)$' --repeat until-fail:3
```

Three passes each. The source contract checks restricted tool selection, mixed and unknown tool names, negative wording cases and the latest question following untrusted search results. The controlled provider test is separate from the live runs. The local build included existing changes, including browser verification and incomplete-reply recovery in the direct agent. The staged direct agent was separately syntax checked using Clang against the local headers. Compiler and duplicate library warnings remain.

| Local inventory | SHA-256 |
| --- | --- |
| inspection-build1 inputs | 4a5ff19b9c39430ca1d3b8f8eb4918c48315112788d5a7e725a5a45ffb8d76a7 |
| inspection-test1 inputs and binaries | e208d6c04a22a58183eba9bf31876da141fa80d51efcdb1f70f1b3f65ca354a6 |
| Runtime executable | b99d885cea9ff327087854350631602fe8e37ffee9b23c89a3a62f1373a0ce96 |

Before and after inventory hashes matched. Stop 937cacdaae8b45fbb8de0252a703f9c7 ended the owned service. The update proceeded with all 18 sessions idle. After approval of bc0f9b3f8744412ab711cf3a3b433c13, Edge displayed 1,593 records and the served stars.json matched disk.

## Results

Run 24566172e9934eb7a0a0027264263fe2 searched once at 29859–29860. The reply listed lines 32, 47, 49, 329 in arrayInstrumentations.ts and 125, 151 in ref.ts, matching a separate literal search. Edge showed one request, 3,940 input, 69 output, 0 cached, 4,009 total and 66.5 seconds. CLI watch exited 0 at 29920. The preceding build took two requests and 165.1 seconds on this question.

Run 2c98014e5a9c4dc2872cd36ddca19738 searched at 29923–29924 and read reactive.ts at 29925–29926. The declaration and conditional matched reactive.ts lines 434–435 including the generic parameter. The answer correctly explained that primitives pass through unchanged. One request used 4,389 input, 178 output and 0 cached tokens in 82.2 seconds. CLI watch exited 0 at 30094. Edge restored the answer, totals and two finished tools after reload.

Neither turn invoked a command or edit. The Vue fingerprint described in the earlier report stayed at `e9eec70172f286b83c2604a04818bd0f26138dd74bcb59193c3ab9a6f7551f9b`. This sample shows two first-attempt successes. It cannot establish a provider failure rate or prove why earlier replies lacked usable text. Linux, Windows, a live VS Code window and packaged builds were outside this run.

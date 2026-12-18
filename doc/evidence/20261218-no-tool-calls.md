# Explicit tool restrictions in the Mac direct agent

On 464807f2, the native requested_source contract failed after adding “Read cinema/index.html. No tool calls.” The policy left answer_only false, allowing a named-file prefetch. This was a policy test, not an observed unauthorized read on the live workspace.

The revised policy checks complete restriction clauses including “No tool calls”, “don't call any tools”, “without calling tools” and “请不要调用任何工具”. A leading directive may end with a colon. It leaves the original prompt unchanged. Fixtures cover prose, quoted examples, conditional instructions and questions. The CantorServe request tests check both normal and retry projections. Natural language recognition is bounded and does not replace workspace permissions.

## Reproduction

On the existing macOS arm64 validation build run

```sh
cmake --build "$build" -j 3 --target xmind xmind_requested_source_contract xmind_posix_commands_contract agentflow_model_request_contract agentflow_provider_history_bridge_contract agentflow_chat_provider_contract agentflow_repository_contract
ctest --test-dir "$build" -R '^(native_(requested_source|posix_commands|chat_provider|provider_history_bridge)|xlang_repository|model_request)_contract$' --no-tests=error --output-on-failure
```

All six passed. The build emitted warnings including duplicate libraries. Runtime SHA-256 `d1bf5cdfa93d7a61bee91225b961d8d72efb147b11f0f2aa873ebf181525b712`. The idle restart preserved counts of 2,017 runs, 8,586 messages, 119,198 events and 1,177 operations. Restore the managed cinema preview on 5173. In external Edge select /new and Create in the existing vue-benchmark workspace. Use Default permissions and CantorServe gpt-oss-120b-4080x2.

Session `3a5b1ac124a80c28d8524d0836cab598` received these three requests in order.

> Read cinema/index.html only if already included in this conversation. No tool calls. If the file is unavailable, reply with just UNAVAILABLE.

> Read cinema/index.html from the workspace now and quote the exact opening span tag for the actor count, including its attributes. No edits or commands.

> Please do not make any tool calls: based only on the previous answer, what two ARIA attributes were present? Give their names and values.

| Run | Tool starts | Input | Output | Cached | First token | Edge elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 825b4eead21d48068d9150982cd868e1 | 0 | 185 | 33 | 0 | 8.492s | 8.61s |
| 54366dcdf0374e729de0bac5600754d6 | 1 | 1645 | 77 | 0 | 31.776s | 33.68s |
| a11e23ff58f5463086e5eab3dae5efee | 0 | 306 | 83 | 0 | 12.989s | 15.14s |

All three completed with one request each, zero operation records and no approvals. Limits were 600s per run, 480s per call, 300s to first output and 60s idle. The first response was UNAVAILABLE. The second used one read_file on cinema/index.html. The 68-line receipt SHA-256 matched disk at `2c7ff916344191f9b354c201f1ab047be88e57a4efcdba8d049b81980b9eea70`. The literal opening tag matched. The reply also included the closing span tag. The third response correctly gave aria-live="polite" and aria-atomic="true" without reading again.

Compare tool.started and tool.completed events for each run with operations by run_id. Sum model.usage and compare with the Edge Metrics tab. Both reported 2,136 input, 193 output and 0 cached, 2,329 total. The native tests covered retry projection separately. The live session had no retry. The tracked benchmark diff hash stayed `2aa10aa17dbee44e9cbce28c41bb533dcaa34912d0abb235b22cc83a4cf582a0` and the cinema file digest inventory was unchanged. Other platforms remain unverified.

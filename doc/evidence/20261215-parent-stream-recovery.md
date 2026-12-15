# Interrupted parent application turn in Edge

Mac ARM64, local integrated runtime at d926c326, Default access, CantorServe gpt-oss-120b-4080x2. The [previous interruption](20261215-live-model-interruption.md) used Edge for submission. This run used the [durable Node caller](../../Tools/application-store-v1.mjs) with a separate SQLite file in the existing benchmark directory.

1. Open vue-benchmark in Edge. Stop the managed test preview and verify idle sessions. Call start once with diagnostics, a fresh request ID and the selected session. Ask for ten C++ interval union examples from the conversation only. Use Show active turn in Edge.
2. Checkpoint ten nonempty model.text fragments. Verify there are no other active runs, queued inputs, executing operations or live backend children. Restart the dedicated local backend with its original state. Do not replay exec.
3. Reopen the host database in another Node process, discover the current local port and call resume with the original request ID. Compare the stored fragments and attempt ID with the recovered events. Check another resume offline.
4. Restore the preview after verifying its executable, working directory and arguments. Load the updated renderer, expand Unfinished reply on the failed run and submit a new question in the same session.

Request `interrupt_mac_361` in session `3d0573ef8d9175829290c10f45999d73` produced run `app_e687b03fa1e5fd5753c293a34987e811fc772bc720dfac2536f8cf709b48df7e`. The first observer exited after persisting 40796 because its child check counted a defunct editor helper. An independent watcher verified there were no live child processes and restarted the managed service at the ten-fragment checkpoint. This exercised both observer loss and runtime interruption.

The fresh caller recovered attempt `bb08fc9b20f372120bc83977d48d5e3e` as interrupted at 40797 with was_started true, then run.failed at 40798 with server_restart and exit 1. Offline resume returned the same terminal result. The backend recorded exactly ten text events, no operation, no assistant completion and no usage. The restored Cinema preview matched its index file.

Edge automatically reconnected and showed the restart failure. After a reload to load the new asset, the expanded text matched the host's ten fragments exactly (“To test a C++ function that computes the total”). The failed turn showed one request, 55.98 seconds and unknown token counts. The text is plain, limited to 16,384 UTF-16 code units and scoped to the interrupted attempt. No unfinished reply enters the completed transcript.

The same session accepted Edge Send for run `67677ede41604902b73c9c406f554644`. The prompt asked for a short calculation for [-4,1), [-2,3) and [8,10). The first two merge into [-4,3), so the expected length is 7 + 2 = 9. The provider included that result as the last of ten examples. This failed the current request's scope despite run.completed and consumed 719 output tokens. Stored messages 1408 and 1411 were adjacent user prompts. The next change tests their separation on the CantorServe text route.

The updated chat asset SHA-256 was `3812c2d48fdc25ab56111f4f54515641b022d17bfa27ba8da7608d176a193bcf`. Nine Node suites passed 748 tests with matched inputs before and after, including the deployed assets on trial 364.

```sh
XMIND_BROWSER_TEST_ASSETS="$PWD/.agentflow/macos-web-capability/ui" node --test extensions/vscode/tests/{workspace-backend,editor-selection,client,renderer,extension-host}.test.js views/browser/tests/{layout,controller,classic-script,connection}.test.cjs
```

This run covers Edge and a Node host on macOS. Installed VS Code and other platform builds remain unverified.

## CantorServe follow-up scope

The first fix combined adjacent user prompts into one message. Trial 365 failed the requested-source contract because that changed the command prefix. Trial 366 retains the original prompt and inserts a fixed assistant-role status only on the text-action wire between adjacent user messages, before projecting any tool results. The system instruction treats unanswered requests as context. This introduces no saved answer and grants no authority. The [projection contract](../../Native/tests/posix_commands_contract.cpp) covers multiple unanswered prompts, an earlier completed exchange, exact current prompt preservation and a tool receipt followed by Continue.

The requested-source, POSIX commands, chat provider and repository CTest contracts passed on the Mac. The Node application CLI contract with Ajv also passed. The deployed executable SHA-256 was `9d1919982f6503f1e331924826d6af2171a715ff644f2834e79a789ac6e5d753`.

In the same Edge session send the ten-example prompt again, then press Stop while waiting for generation. Confirm cancellation and send a different calculation.

> For the half-open intervals [-5, 1), [-2, 4) and [8, 12), what is the union length? Give just the number and a short calculation. No tools or file changes.

Run `5d558383931e4577a3db50bb90079404` was cancelled. Run `9906b4cdbf614b6f9d4375776395d1a7` started with adjacent stored user messages 1417 and 1418. This reproduces the competing prompts with Stop instead of a second backend restart. An independent check counts the unique integers from start inclusive to end exclusive in each pair, giving 13.

Edge displayed “13 (merged [-5,4) length 9 plus [8,12) length 4)” without resuming the examples. The CLI observed one request, no tool or operation events and run.completed at 41575. Watching from that cursor returned nothing and exit 0. Edge and CLI agreed on 4,336 input, 101 output, zero cached and 4,437 total tokens. The CLI recorded 141,013 ms to first token and 143,732 ms total. Slow first-token delivery remains unresolved. This is one live result, not a guarantee of provider adherence.

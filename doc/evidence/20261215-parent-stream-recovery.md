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

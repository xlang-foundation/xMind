# Workspace ownership of queued prompts · macOS · 2026-12-15

These checks cover parts of R1, R2 and R5. The live project was the existing Vue benchmark. The wrong-workspace and membership-change cases used a controlled executor and a real reopened xlang3 database, with no second project directory.

## Reproduce the live check

1. In external Edge, open the local xMind WebUI, select a Default access conversation and verify port 5174 is unused. Send `/server start 5174 / node node_modules/serve/build/main.js cinema -l tcp://127.0.0.1:5174 --no-clipboard`.
2. Leave approval pending. Queue a question asking which port the last command requested, asking for just the number and no tools. Queue a second, distinct question. Reload Edge and verify both prompts remain in order. Cancel just the second one.
3. Through embedded xlang3, compare the two session_inbox rows with the device and inode of the benchmark directory. Both saved the matching POSIX workspace ID and revision 1. The cancelled row remained unclaimed.
4. Press Stop on the original command. Check the selected run, chat progress, Activity and final usage. Verify operation.cancelled and run.cancelled without operation.executing. Verify one budget.model_call.started for the surviving prompt. Repeat with a question asking for the loopback IP.

## Evidence

Session `4359707cf1123cf6be73a58f3239e8af` used CantorServe. Both attempts cancelled the proposed command before execution. No listener appeared on port 5174 in the subsequent checks. The restored cinema server on 5173 returned HTTP 200 and its stars.json matched the benchmark file byte for byte.

| Attempt | Stopped command | Follow-up | Observation |
| --- | --- | --- | --- |
| Port | 8c4eb1c825d8454aacf96daf4d7ec192 | d214e34e1f7eec197545b511a822914b | Chat retained an approval label while Activity waited for the model. Answer 5174, 3,645 input, 68 output, 0 cached, 62.2 s. |
| IP | 31f9e36d383648ccb09d11659654cecd | 26aebbe0634ffece8e152db84b7a0f00 | After the fix, chat showed Working and Activity showed Waiting for model. Answer 127.0.0.1, 3,719 input, 78 output, 0 cached, 61.4 s. |

## Focused checks

From the xMind root with the existing configured macOS build, run the following commands and the [six Node suites](20261215-send-receipts.md).

```sh
d=.agentflow/macos-web-capability
cmake --build "$d" --target xmind xmind_session_inbox_contract agentflow_repository_contract agentflow_persistence_service_contract agentflow_chat_provider_contract xmind_posix_commands_contract -j 5
ctest --test-dir "$d" -R '^(native_(session_inbox|application_cli|chat_provider|posix_commands)|xlang_repository|persistence_service)_contract$' --output-on-failure
```

The first native run passed four of six. The migration fixture claimed a later input first. It now asserts rejection of that claim before migrating both states. The second run identified missing import roots as the outstanding failure. Persistence now explicitly rejects empty roots during initialization even with an already loaded SQLite module. The third run passed all six. Native source inventory SHA-256 was `9498f70b2293578d2799fde3388d5272899215cbfca859d3ced6af16fbb9c2f2` before and after. The executable SHA-256 was `d255ca8fcabc18c055e317bd60b5c6c1fa23bf51919252d494469edd283b490e`.

The [inbox contract](../../Native/tests/session_inbox_contract.cpp) exercises workspace changes, revised membership, stale workspace IDs, direct claim rejection, recovery with fresh authority, cancellation of legacy input and pending prompts after 129 claims. Final Node result was 534 passes, no skips. The initial client inventory tried to hash the temporary dependency symlink as a file. The repeat excluded that link and compared source inventories successfully. Logs remain under the build directory with queue-1 through queue-3 and queue-ui-1 through queue-ui-3 prefixes.

These results do not establish live switching between two projects, a dropped queue acknowledgement, an installed VS Code run or Windows and Linux acceptance.

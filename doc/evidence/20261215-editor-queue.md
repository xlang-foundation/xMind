# Editor queue and live timers on macOS

## Reproduction and receipts

Use the existing vue-benchmark folder with local VS Code 1.151.0 and external Edge attached to session `4359707cf1123cf6be73a58f3239e8af`. The isolated development host used in-memory credentials and disabled Workspace Trust only for this test. CantorServe Chat used gpt-oss-120b-4080x2 with Default permissions.

1. In Edge ask xMind to read `cinema/名字 filter.mjs` and evaluate `matchesName("Tony Leung", " LEU ")`. While VS Code still shows the previous completed run, queue a follow-up changing only the query to `" LEE "`. Confirm the selected run stays unchanged and the draft clears only after acceptance. Run `5f3d6bfae51040d69e7ddd3dcb2da176` answered true. Inbox item `inbox_2c0f961923305b04fc995104159b5551` became claimed by `e169b6f76d1bb2a4ede458e67a12cc0a`. The follow-up answered false with 4,667 input, 126 output, zero cached and 4,793 total tokens in 82.8 seconds.
2. Select each active turn in the editor after a delay. Both clients showed 24 seconds on the first run and 60 seconds on the follow-up. Last-update age initially differed because the editor had just received replayed events.
3. With Stop and Queue both showing, the development host notification about disabled extensions covered Queue. The click left the draft intact. Dismissing that notification and clicking Queue saved one prompt. After the first follow-up started, the editor's Cancel element became stale twice. Cancel in Edge succeeded. Item `inbox_049de20f9b9ee7e2c1ee035f7b1e232a` persisted as cancelled with no run. The host overlay and the rejection when viewing history are distinct issues. The precise cause of the earlier three-client miss is unknown.
4. After stabilizing the controls, reload the editor webview. Click Send to check `matchesName("Li", "   ")`. The editor immediately showed Elapsed 0s and then matched Edge at 15 seconds. Queue another question about Yang, wait through polling, then click Cancel in VS Code. Item `inbox_efd21d5db1fc67308b548b726aae6683` persisted as cancelled with no run. Edge cleared the row on refresh. The active run `da6458626a544eb8990b9f932b3ca610` finished with true, 4,713 input, 95 output, zero cached and 4,808 total tokens in 80.4 seconds.

Node independently ran the same module and confirmed true, false and true. After the backend restart Edge restored the answer and empty queue. The restored cinema page showed 1,593 entries. Closing the waiting test bootstrap produced launcher status 1 and extension host exit 0.

## Test scope

The initial queue, notice and focus regressions failed. The first integrated run exposed an older backend without native session dispatch. It still needs the active run selected. The final change restricts historical-view queuing to native dispatch. Live testing used native dispatch before this last guard refinement.

The [eight focused suites](20261215-vscode-mac.md#focused-regression-checks) passed 603 tests in the working tree with matching before and after inventories. Local logs include editor-queue-red.log, editor-queue-focus-red.log, editor-queue-green1.log and editor-queue-green2.log. Three additional checks loaded the four staged JS files from the Git index with local dependencies and passed. The unconfirmed submission notice depends on pending composer changes in the working tree and is outside this isolated checkpoint.

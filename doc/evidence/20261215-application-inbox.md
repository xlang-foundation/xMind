# Application inbox on macOS arm64

The [queue commands](../native-interactive-cli.md#queue-a-follow-up-from-an-application)
use the existing SQLite-backed inbox. The parent application can reconnect
by session and request ID after the server rotates its workspace authority.

## Verification on 2026-12-15

Run the commands from the [workspace check](20261215-queue-workspace.md#reproduce)
on the current sources. Use the existing Vue benchmark root, an explicit AJV
installation and the portable package. The test owns its temporary database.

- Three CTest contracts passed. After 129 claims the native test recovered
  the first run by submission ID and retrieved a cancelled receipt separately.
- The Node test launched the real executable and reopened the database in a
  second headless process. Separate CLI processes discovered the commands,
  submitted Unicode text through stdin, listed two prompts in order, retrieved
  the same submission after restart and confirmed cancellation twice. The
  server rejected reuse after cancellation. No run started. The test also
  checked denied access, stale workspace, changed revision, duplicate input
  fields, conflicting text and omission of prompt content from output.
- A loopback test peer controlled failures. A dropped POST reply produced
  exit 7. Read-only recovery returned the supplied claim without an additional
  write. Only the recognized capacity response returned exit 8. A duplicate
  receipt field and a foreign session failed closed. A claim racing DELETE
  returned the run ID instead of a false cancellation.
- Default provider checks, JSONL schema validation and the existing CLI
  application suite passed. No inference, live browser, Windows or Linux
  result is implied. Live queue dispatch across clients remains open.

Trial 182 linked the candidate and verified its signature. SHA-256 was
`e165f67edc2e0281f3d8fed8c015b55a2bcfb74f1fe20d89d7882c257013a5a2`.
The build inventory stayed at
`a08345d847855521a2d4b44cd960f65546fa66b08813cac4d6e340d5154c008d`.
Trial 183 included the additional peer cases. The suite inventory stayed at
`a517618e03cc3dc8c0bffbeaf1273cfc58d0ff68ed85a804f225d09532613648`.

## Live CLI and Edge queue in the Vue benchmark

In external Edge on macOS, open a Default access session on CantorServe. With port 5174 unused, propose `/server start 5174 / node node_modules/serve/build/main.js cinema -l tcp://127.0.0.1:5174 --no-clipboard` and leave the review pending. Use the [application inbox commands](../native-interactive-cli.md#queue-a-follow-up-from-an-application) with the selected session and workspace receipt to queue two distinct prompts. Keep Edge open on the same run. Cancel only the second prompt, then stop the proposal. Inspect the first prompt by its original request ID and watch the returned run ID with diagnostics enabled.

Session `8bea448fc495ddee450605b6a24e4ff7` exposed two independent problems.

- Before the UI fix, the CLI confirmed both queued prompts while Edge showed neither until reload. After reloading, Edge cancelled `app284_cancel`. Stopping proposal `3a5c4761fe61485d90b829b49560c111` released `app284_read` as run `48caaf33c8103bd1f36ff1b46ce742d9`.
- That run received an empty stream and an empty JSON fallback. HTTP 200 request IDs were `5465e370f2f343e3a1c2d55465cd5897` and `bf17f891f5ac4b47be760db9751809d6`. Each reported 1191 input, 40 output and 0 cached. Watch sequence 38259 identified the first attempt and JSON retry. Sequence 38266 ended the run with provider_incomplete_action. Edge restored 2382 input, 80 output and 0 cached. No tool ran. This confirms live fallback dispatch and failure handling. It does not establish why the provider returned empty content.

The browser and editor now consult the inbox during the existing five-second session refresh while busy. Unchanged snapshots skip rendering. A newer inbox read invalidates an outstanding background observation. The six Node test files covering the client, renderer, extension host, browser layout, controller and classic scripts passed 611 tests. Trial 285 input digest was `3e9661da4804dfa843bdbb9380f3a42a698a9f35333afebeea218e5ad88130f3`. This includes the editor harness. A live VS Code queue test remains open.

The running service cached the older script until restart. After restart, the served browser script matched the integrated source at `91f35d2b615e516fd3cc70bbe119f72946d41000ee908eb2fa3bf6b173c363e5`. The existing Cinema preview on 5173 was restored. In the updated Edge page, both CLI submissions appeared in order while proposal `87e7aa94f4624b8f90a2d488b17e3f03` awaited review. Cancelling `app286_cancel` from the CLI removed just that row. Neither change required reloading. Stopping the proposal released `app286_read` as run `b52ce0c24d3d09abc688b65a0b1ba5ef`. Its first tool read intervals.cpp.

The revised question asked for the error message and exit code on an odd integer count. CLI watch exited 0 at sequence 38310. Edge showed the same answer, `invalid input` and exit status 2, with one request, 2579 input, 83 output and 0 cached. Independently running the existing intervals_demo with `3 8 10` and `1 2 3` produced that stderr line, empty stdout and status 2. The valid control `3 8` printed 5 with empty stderr and status 0. The binary and source hashes stayed unchanged. The live inventory remained `3013a60631fe8a0958ecfe1f2f73c8fb6e2f3c12b4c5cff870e21e16b0789933`.

Both stopped operations were cancelled. No listener was present on 5174 at the final check. Each claimed prompt occurred once in user history. Both cancelled prompts had no run ID and zero user messages. The successful turn used a fresh question and one streamed response. It did not exercise JSON recovery.

## Three-client queue and inspected history

Use the same Mac session in the Edge page and the actual VS Code development sidebar. The isolated host ran with the existing editor profile, volatile credentials from a private pipe and workspace trust disabled only for that test host. The bootstrap checked the native workspace root. The editor initially inspected the completed run `b52ce0c24d3d09abc688b65a0b1ba5ef`.

1. Start the 5174 proposal in Edge. Without changing the editor selection, enqueue two CLI prompts. VS Code and Edge showed both. Cancel the second from the editor and verify its disappearance in Edge and its cancelled receipt in the CLI.
2. Click Queue once in VS Code with a different question. Watch that row appear after the first prompt in Edge. Cancel it in Edge. Verify only the first row remains in VS Code. Neither client needed reloading.
3. Stop the pending proposal in Edge. Observe the claim through the original CLI submission ID, then compare the transcript, metrics and selected run across clients.

In trial 287 both cancellations persisted. Neither `app287_cancel` nor `inbox_b355126b99f1ce9d23d8f01a4abd5f24` acquired a run ID or user message. Proposal `d798cb547d0a4bd6bc250983aed81e7c` was cancelled. Submission `app287_read` produced a single user message and run `c677688a854d21e97400212c89514ed2`. The watch stream reported one read and completed at sequence 38450. Both clients showed 2494 input, 263 output, 0 cached and 2757 total. The benchmark executable independently returned 8 for input `8 3 1 6 4 9`, matching the answer. The integrated inventory stayed at `d73e74d7044fea5fb706a6aedb203d577624179827b376e328f0dae5cd45fafc`. Closing the waiting bootstrap returned 1. The editor log recorded extension host exit 0.

The editor correctly showed the new answer but switched the inspector to the claimed run without a click. Trial 288 reproduced the unexpected selection in both controller tests. The shared selection tracker now distinguishes passively observed queue entries while inspecting history from prompts queued by that view. To reproduce from the repository root with dependencies installed, run the following command.

```sh
node --test extensions/vscode/tests/{client,renderer,extension-host}.test.js views/browser/tests/{layout,controller,classic-script}.test.cjs
```

Trial 289 passed 613 tests with zero skips. The before and after digest was `0d41a2402f57f7cd796ad734182342031db7c596f26bc6d5d699d79f42e41d31`. After restarting the local service, both served scripts matched the integrated working tree. The restored 5173 preview matched the local page.

In trial 291 both updated clients initially displayed the prior result. The Mac locked after the Edge proposal and CLI submissions, before observing selection at claim. CLI cancellation of `app291_cancel` left no run ID or history entry. CLI cancellation of proposal `ca332e4e372844269c932fc59a675aae` returned pending and a later status read confirmed cancelled. Run `13504e9fbae87b3acfb1de99fe22f6f7` claimed `app291_read` once. Watch recorded the file read, 2678 input, 331 output, zero cached and completion at sequence 38629. The answer correctly described the cast before subtraction and matched the independent executable output of 4294967295 for endpoints -2147483648 and 2147483647. The integrated digest remained `e9a0d35956fa59bc25f00629588dba7f6f6a18ddacf00316695812105432cd1b` through completion. After the Mac was accessible again, the same live editor still inspected c677688a854d21e97400212c89514ed2 while the transcript showed the new answer. Both clients showed 2678 input, 331 output, 0 cached and 3009 total. This verifies the final selection. The transition itself occurred while locked. The inventory matched at close. The waiting launcher exited 1 and the extension host logged exit 0.

## Inbox refresh before local acknowledgement

When another client owns the active run, an editor inspecting history can still queue a question. A background read may discover that row before the local enqueue call returns. The shared client now records whether to follow each observed ID separately from the session and selection generation. A matching local acknowledgement can enable following in that same view. Later navigation invalidates the original selection intent.

Trial 292 failed in the editor and browser when an early inbox read left the inspector on the old run. Trial 293 passed the two delayed confirmation tests, both external selection controls and the navigation case. Trial 294 passed all 668 tests in the [eight focused suites](20261215-vscode-mac.md#focused-regression-checks) with no skips. The final test inventory digest was `ff69f53dde969e6244e19dc1d652709f293bb5c4cb8d094b4bb13eed908972e1`.

### Real editor test

Select [Tools/vscode-queue-order.cjs](../../Tools/vscode-queue-order.cjs) as the isolated host's extensionTestsPath, with the same private bootstrap and workspace as trial 287. Set XMIND_TEST_SESSION to the selected session ID and XMIND_TEST_PROMPT_SHA256 to the SHA-256 of the exact UTF-8 question below without a trailing newline.

> Read intervals_test.cpp. How many checks should pass in total, and which test covers the full 32-bit range? Do not edit files or run commands.

In Edge leave the 5174 proposal awaiting approval. While the editor still inspects the previous completed run, click Queue once in VS Code. The test wrapper holds the real validated receipt until an independent inbox snapshot has arrived, with a 12-second timeout. Require receipt_held followed by snapshot_preceded_receipt for the same ID in the ready file's .order companion. A timeout does not qualify. Stop the proposal from Edge after both clients show the queue and the editor clears its draft.

In trial 296 the markers for `inbox_187cf397807e494dd34a87aa73e379b9` were 1011 ms apart. The draft remained visible while waiting. The previous run stayed selected during queuing. After proposal `5164d3fb650c40d09cf4d7136cfd9dfe` was cancelled, VS Code automatically selected running turn `542ffa3ce9e3a0af7a94077b0c41701b`. The CLI confirmed the claim and SQLite showed one matching user message. Watch sequences 38654–38655 recorded a file read. Independent execution of the existing benchmark binary returned `PASS 1005 interval checks` with exit 0. The third fixed check in intervals_test.cpp at line 19 uses INT_MIN, INT_MAX and 4294967295LL.

Watch completed at sequence 38719 with exit 0. Edge and the editor both showed the five fixed checks, 1000 loop checks and the INT_MIN to INT_MAX case. Each displayed one request, 2191 input, 149 output, 0 cached, 2340 total and 54.55 seconds. The integrated source and dependency digest remained `84a7d498f334f77b4e1fd08111df425208a9a179de328b0461a616a365489fb6`. The waiting launcher exited 1 on window close. The extension host logged exit 0. This verifies the delayed acknowledgement in the Mac development host. The browser controller exercised that ordering in automation. Edge was the live observer.

## Cancellation from another client after acknowledgement loss

Trials 297–301 used the integrated Mac checkout. The native build, signature verification, POSIX command contract and application CLI contract passed in trial 297. The HTTP check covered lookup after restart, cancellation, parameter rejection and omission of prompt contents. Trial 298 checked the gateway routes for direct and captured sessions. Trial 299 passed 672 tests in eight client suites. Trial 300 deployed native SHA-256 `781e8e099c0b12e9b7f66885e2a5530d3a73bfa1213daf882c3a5bb045f1baa5` and restored the Cinema preview on port 5173.

To reproduce trial 301, use the same development host with `Tools/vscode-lost-receipt.cjs` and `XMIND_TEST_QUEUE=1`. Hold a server start on port 5174 for approval in Edge. In VS Code queue “Describe the deterministic seed used in intervals_test.cpp. Do not edit anything.” The test wrapper drops the successful reply and interrupts the first lookup. Confirm that the draft stays visible. Cancel the single item in Edge, then use Queue again in the editor to check its state. Stop the pending server proposal without approval.

The fault markers identified `inbox_6ea00aa18cd797fa28b666e263b8d376`. VS Code showed cancellation, retained the original draft and warned that sending again starts a new request. The CLI inbox lookup in session `8bea448fc495ddee450605b6a24e4ff7` returned cancelled. Read-only SQLite inspection found a single cancelled row, no linked run and zero matching user messages. The last run remained proposal `6537e0d2d5694a45b6272e860ef2d845`, cancelled at sequence 38741. Port 5174 had no listener. The deployed client and Cinema HTML matched disk. The host inventory was unchanged. The launcher exited 1 on window close and the editor logged extension host exit 0.

This case intentionally made no model request for the draft. Older backends without `inbox_receipts` cannot confirm cancellation from an empty list. A missing or mismatched receipt keeps the submission unresolved. Windows captured sessions and Linux still require live verification.

## Explicit Check queue action

Trial 301 exposed an ambiguity. Queue still looked like a submission after a lost reply. On the updated client, repeat trial 301 with **Check queue** after the lost acknowledgement. The button must keep the original ID through an idle transition or a session switch. An expired ID must never fall through to Send or Queue. Confirmed cancellation retains the draft and returns the normal action.

Trial 302 ran `node --test extensions/vscode/tests/{workspace-backend,editor-selection,client,renderer,extension-host}.test.js views/browser/tests/{layout,controller,classic-script}.test.cjs` with XMIND_BROWSER_TEST_ASSETS set to the local benchmark UI directory. All 675 passed with zero skips. The source and dependency inventory before and after was `6ed4aecb934dce2344c8af5a561b155361f4b3b2a702e4004ecc7b8d943e3a23`. The client rejected a different ID before consuming the matching receipt. It rejected the same ID after consumption. The browser controller rejected an expired check both idle and busy. The editor host verified no new run or queue entry. The renderer verified the label, disabled pending action, session isolation, retry and retained cancelled draft.

Trial 303 initially served the old scripts from memory. After an idle service restart all three HTTP responses matched browser.js, chat.js and client.js on disk. The Cinema preview on 5173 was restored and verified. Edge reopened vue-benchmark with CantorServe selected and Send enabled. That live check covers startup. The new button's loss and recovery transitions were tested in automation.

## Recovering a claim outside the recent inbox

The inbox retains at most 128 entries in its list response. The existing
status endpoint deliberately omits the prompt and attachments. A client
that lost its acknowledgement previously had no way to verify an older
claim after it left the list.

When health advertises `inbox_claim_lookup` and `inbox_receipts`, a claimed
status receipt can be verified with
`GET /v1/sessions/{session}/inbox?claimed_id={id}`. A captured client
uses its connection binding for the same request. Only a claimed item
owned by that session can be returned. The client checks the original
text and files, workspace, revision, creation time, submission ID and
root run identity before consuming the receipt. A failed check preserves
the draft. A successful explicit check selects that run.

### macOS development checks

- Build the seven focused native contracts and application CLI suite as in
  trial 455. All passed in refactor-455.log. The integrated binary SHA-256
  was `c363e46ac0c84600a64aa5179938986c5b56ec4db2ffbf39e9b44cc93db5638e`.
  The [repository test](../../Native/tests/repository_contract.cpp) then
  added 129 claims and confirmed that the oldest was accessible only by
  ID after leaving the 128-entry window. Rebuild
  `agentflow_repository_contract` and run `ctest -R '^xlang_repository_contract$'`.
  The expanded test passed in capacity-456.log.
- The [nine Node suites](20261215-edge-draft-recovery.md) passed 772 tests
  without skips in layout-455.log. The [client tests](../../extensions/vscode/tests/client.test.js)
  cover both direct and captured reads, foreign bindings, differing
  attachments, identity mismatches and a child run. The browser controller
  and VS Code host fixtures verified selection.
- For the live backend check, use the existing Vue workspace, session
  `8bea448fc495ddee450605b6a24e4ff7` and claimed input `app291_read`.
  Seed an in-memory submission store with the original ID under the
  workspace, session and prompt hash. Filter this ID from the initial
  list response only. Call `recoverQueuedInput` with the saved prompt and
  ID. Require exactly five GETs for health, list, status receipt, filtered
  claim and run. The client recovered `13504e9fbae87b3acfb1de99fe22f6f7`
  and consumed the receipt. Counts stayed at 653 runs, 326 operations
  and 42 inbox entries. Empty, duplicate, invalid and unrelated filter
  parameters returned 400. A missing claim returned 404. This simulated
  list omission with a real saved claim and real backend responses.
- The updated local UI and Cinema preview were served from the existing
  workspace after restart. Interactive Edge, installed editor and
  cross-platform verification remain open.

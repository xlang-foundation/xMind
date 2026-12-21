# Mac and Linux release evidence · December 20

**Release decision remains open.** This is an index of focused checks for
the [coding agent specification](../coding-agent-product-readiness.md).
Each link applies to the build and scenario in that record. No row has
the required release-wide evidence. Windows is untested in this review.
Linux refers to an ARM64 guest unless a record explicitly says otherwise.
Edge ran on the Mac. An emulated x64 editor test cannot qualify an x64
backend or a Linux desktop.
The [remote command trial](20261220-remote-command.md) initially failed target selection on Mac. A [three-turn replay](20261220-remote-volumes.md) completed the configured-host query using structured output. Remote execution remains unverified on Linux.


The [C++ project trial](20261220-gcd.md) records the failed test
build on both targets, independent CLI results and the subsequent
prompt and application CLI checks. Full project qualification remains open.
The [command follow-up](20261220-literal-commands.md) covers argument
preservation and ordered launches after both programs were built.
The [queued follow-up](20261220-ordered-output.md) checks command
order, scoped retries, receipt-based answers and reload during a
live Mac turn. Linux desktop queue behavior remains unverified.

| Gate | Mac evidence | Linux evidence | Remaining proof |
| --- | --- | --- | --- |
| R1 repository isolation | [Queued edit and reopen](20261218-queue-workspace-reopen.md) | [Queued prompt and pending approval](20261220-workspace-switch.md) | [Concurrent root guidance](20261220-root-guidance.md) passed with a controlled provider. [Nested edit, undo and redo](20261220-nested-guidance.md) preserved Git state on both. [Checkout verification](20261220-checkout-approval.md) passed. [Linked worktree](20261220-worktree-approval.md) passed in Linux Edge with Mac native coverage. [Local origin change](20261220-origin-approval.md) invalidated a pending approval. [Agent Git inspection](20261220-worktree-approval.md#agent-inspection-of-dirty-files) passed on both. Verify expected remote identity, Mac linked-worktree UI and live execution. |
| R2 submission and recovery | [Local Send p95 454 ms](20261219-mac-linux-send.md) | [Local Send p95 309 ms](20261219-mac-linux-send.md) | [Recovery from an empty reply between creation and build](20261220-build-retry.md) passed on both with an injected duplicate test proposal. Verify with live CantorServe. [Empty SSE, CLI reconnect, truncated fallback and recovery after approved edits](20261220-empty-cli-edge.md) passed on both with a controlled peer. [Follow-up after HTTP 504](20261220-follow-up-after-write.md) and [restored draft retry timing](20261220-follow-up-after-write.md#retry-time-on-restored-drafts), including [same-line additions](20261220-follow-up-after-write.md#same-line-changes-during-retry-after), passed on both with a controlled provider. The local command timings are separate from the [30 model turns per platform](20261220-send-during-discovery.md#thirty-consecutive-model-turns-after-recovery) with a controlled peer. Send p95 was 77 ms on Mac and 130 ms on Linux. [Provider retry deadlines across reload](20261220-catalogue-delay.md) passed on both. [Overlapping saved-profile lookups](20261220-catalogue-delay.md#overlapping-requests-before-the-first-response) passed on both. [Held edits across the installed editor and CLI](20261220-installed-editor-queue.md) passed on both. [Installed editor retry deadlines](20261220-installed-catalogue-delay.md) passed on both ARM64 platforms. [Direct catalogue retry](20261220-send-during-discovery.md#retry-from-the-composer) kept Send available on both. [Lost Send acknowledgement](20261220-follow-up-after-write.md#lost-send-acknowledgement-after-a-write) recovered completed, failed and permission-denied turns on both. [Cross-workspace Stop](20261220-workspace-switch.md#stop-with-two-pending-approvals) passed during approval. [Foreground command Stop and review](20261220-command-stop.md) passed in one workspace. [Delayed Stop during workspace selection](20261220-command-stop.md#stop-while-switching-workspaces) and [lost Stop requests and replies](20261220-command-stop.md#lost-stop-requests-and-replies) passed on both. [Stop during streamed tool output](20261220-workspace-switch.md#stop-during-a-streamed-tool-proposal) preserved request timing across projects. [Send during stalled discovery](20261220-send-during-discovery.md) and [manual retry after HTTP 429](20261220-send-during-discovery.md#manual-retry-after-a-second-refusal) passed on both. [CLI recovery and Linux guest verification](20261220-linux-receipts.md) passed with controlled peers. [Live Vue read and recall](20261220-live-recall.md) passed in Mac Edge. Repeat with live generation on release builds. |
| R3 repository editing | [Concurrent changes](20261220-review-conflicts.md) | [Concurrent changes](20261220-review-conflicts.md) | [Vue package search, paging and reviewed edits across two files](20261220-source-review.md) passed on both, including Unicode paths, CRLF and conflict recovery. [Search coverage in Activity](20261220-source-review.md#activity-search-coverage) passed at the match limit. Verify language-server references and larger trees at other limits. |
| R4 execution | [Controlled repair](20261220-repair-handoff.md) | [C++ repair](20261219-linux-cpp-build.md) | [Controlled C++ project replay](20261220-cpp-replay.md) passed on both with a failing regression followed by a repair. [Assisted live generation in Mac Edge](20261220-cpp-replay.md#final-build-and-independent-cli-checks) passed independent rebuilds on both. [One-prompt ISBN generation](20261220-isbn.md) completed on Mac and [Linux ARM64](20261220-isbn.md#live-linux-generation-from-one-prompt) via Mac Edge. Both generated versions passed 569 independent checks. [Multi-file generation and assisted compilation](20261220-mid3.md) passed independent checks on both systems. [A fresh Edge run](20261220-mid3.md#handoff-after-three-saved-files) built the CLI. [One-prompt Mac completion](20261220-mid3.md#one-prompt-completion-in-edge) passed with reviewed actions. [Live Linux](20261220-mid3.md#linux-arm64-live-generation-and-recovery) needed three turns. Repeat on the updated build and across other projects. [Server ownership, restart and shutdown](20261220-server-ownership.md) passed on both with independent HTTP and process checks. [Crash after a completed preview turn](20261220-server-ownership.md#runtime-crash-after-the-preview-turn-completes) passed on both with a controlled peer. |
| R5 approvals and undo | [Blocked action inspection](20261220-command-restart.md#inspect-the-earlier-operation) | [Blocked action inspection](20261220-command-restart.md#inspect-the-earlier-operation) | [Two approvals after VS Code restart](20261220-installed-editor-queue.md#approving-queued-code-after-an-editor-restart) passed on both. Both [stopped a changed command input](20261220-installed-editor-queue.md#changed-command-inputs). [Stop and late CLI approval](20261220-installed-editor-queue.md#stop-while-a-command-awaits-approval) passed on both. Both also [detected edits to pre-existing command inputs](20261220-installed-editor-queue.md#pre-existing-command-input-edited-during-approval) before dispatch. [Files appearing or being replaced during approval](20261220-installed-editor-queue.md#missing-and-replaced-command-inputs) also stopped dispatch on both. Repeat on a packaged release with live model calls, scoped grants, revocation and destructive-action checks. |
| R6 long tasks | [Visible plan](20261216-work-plan.md) | [Restart after a write](20261220-crash-after-write.md) | [Input-limit retry after a file change](20261220-context-retry.md) passed on both. [Restart at test approval](20261220-context-retry.md#restart-while-the-test-command-awaits-approval) passed on both. [Both input limits](20261220-context-retry.md#larger-context-windows) passed with scripted responses. [Recovery after inspection compaction](20261220-context-retry.md#keeping-obsolete-reads-out-of-recovery-requests) passed on both. Resume across checkpoint compaction with evidence of preserved instructions, file versions, plan, worker retirement and unfinished work. |
| R7 usage | [CLI and installed editor](20261218-cli-editor-usage.md) | [Timeout and partial usage](20261219-linux-timeout.md) | [Two attempts with nonzero cache](20261220-empty-cli-edge.md) reconciled on both under controlled faults. [Saved Mac request rows and controlled replay on both platforms](20261220-token-rows.md) passed. [Installed editor and CLI cache totals after reopening](20261220-installed-catalogue-delay.md#installed-editor-and-cli-accounting-after-reopening-a-session) matched on both. [Three requests in a queued coding turn](20261220-installed-editor-queue.md#approving-queued-code-after-an-editor-restart) reconciled on both. [Post-failure usage after reopening](20261220-installed-editor-queue.md#recovery-after-rejection) matched on both. [Two live requests in Mac Edge](20261220-live-recall.md) reconciled after reload with zero cached input. Match fresh live provider receipts across all clients after reload, including nonzero cached input, zero and unavailable values. |
| R8 MCP | [Form and interruption](20261219-edge-mcp-form.md), [HTTPS write](20261220-mcp-http-write.md) | [Lost form reply](20261220-mcp-form-lost.md), [HTTPS write](20261220-mcp-http-write.md) | [Same-session review and cross-session isolation](20261220-mcp-http-write.md#inspecting-a-lost-write-in-the-same-session) passed on both. Complete browser and desktop peer coverage and verify external service recovery. |
| R9 browser | [Managed Bing search](20261219-browser-search.md) | Guest UI exercised from Mac Edge | [Reviewed repair, redirect, tab isolation, browser history, mixed reads and revocation](20261220-linux-chromium.md) passed in managed and existing Edge on Mac and Chromium in Linux ARM64. [Assistant paraphrase isolation](20261220-browser-reply-history.md) passed with a controlled peer. [Same-turn command rejection](20261220-browser-command.md) passed in both modes on both systems. Verify live model decisions, public search, indirect execution via modified files, cross-origin navigation and full application repair. |
| [R10 desktop approval](20261220-desktop-agent.md) | [Locked desktop](20261218-desktop-lock.md) and [packaged permission check](20261220-macos-bundle.md#edge) | [Mousepad focus return, scaling and logind refusal](20261220-linux-atspi.md#returning-focus-after-takeover) | Use the platform accessibility tools for save, reopen, independent content verification, lost focus and permission denial. |
| [R11 offline upgrade and rollback](20261220-linux-runtime-upgrade.md) | [Development upgrade and snapshot rollback](20261220-macos-bundle.md) | [Graphical VS Code installation and rollback](20261220-linux-graphical-editor.md), [ARM64 offline relocation and Edge coding](20261220-linux-bundle.md#edge-coding-workflow-after-relocation), [editor package under emulation](20261219-linux-x64-editor.md) | [Installed Mac editor and Linux package retry](20261220-editor-retry.md) passed with controlled responses. Verify clean install, upgrade, offline launch, rollback, uninstall and client parity with a common release build. |

## Qualification tracks

The [ISSN exercise](20261220-issn.md) verified a live stale-build refusal,
a corrected build and a duplicate skip. The agent needed follow-up and
the demonstration request timed out, so this is a failed C++ attempt.
See the [timeout recovery checks](20261220-timeout-draft.md) for the separate retry.
[Live Linux Vue recovery](20261220-linux-live-recovery.md) passed after an induced network idle timeout.

The [Vue build](20261219-linux-vue-live.md) needed assistance. The
[C++ trial](20261219-linux-cpp-build.md) began with existing files. The
[xlang3 run](20261219-xlang3-optimized.md) continued an existing checkout.
[Cinema counts](20261217-cinema-counts.md) and
[read-only cancellation](20261219-linux-vue-recovery.md) cover parts of
Cinema and Recovery. Keep these records separate from fresh attempts.
All five tracks still require three consecutive unassisted passes on
each supported release platform.

## Latest Vue availability check

[Live readiness and service error](20261220-service-readiness.md#live-vue-check-in-edge)
confirmed CantorServe HTTP 503 with `service_unavailable` in Edge and
SQLite. The separate public readiness endpoint also returned HTTP 503.

### Earlier request

In live1715, Mac Edge submitted a read-only root package question in
session `c387ba4b49e6971ef88c8bd1b46c46fc`. Run
`069861d1997f4af6b5741f15ab335edb` recorded one read and zero effect
operations. CantorServe request `8d2f8ac1946948c68c7eff1817f03e60`
returned 503. The recorded model interval was 31,583 ms. The clock
survived reload. No answer was available for the dependent follow-up.
The tracked diff and working tree status matched the starting state.
[Three-tab recovery](20261220-send-during-discovery.md#concurrent-lookups-in-three-edge-tabs)
addresses a separate local 409 during concurrent model discovery.

### Previous report

[Edge on Mac](20261220-provider-report.md) preserved the activity clock
across reload. CantorServe returned HTTP 503 after 30,205 ms. The copied
diagnostics matched the journal. This leaves live generation open.

### Earlier check

Mac Edge run `8d219a0d87b1459f8869dfbe161edbb8` read 41 lines from
`tsconfig.json` before inference. CantorServe request
`1b22336dddf3460085cb208c9a4a10f3` returned HTTP 503 after 30.09 seconds.
The journal recorded `provider_http_error` and no effect operations.
The file read proves local context collection only.

## Live C++ retry on Mac

Edge submitted a new Roman numeral program, build and automated test
request in the existing Vue workspace. Run
`a71bf5e5a5e846a0922eedae997be6de` reached running, then failed with
`provider_http_error` (HTTP 503) from CantorServe after 30.11 seconds
on `gpt-oss-120b-4080x2`. The UI showed the status and elapsed time.
There were zero journaled operations and no Git state changes. The
runtime and UI hash checks matched (`roman1388.verified`). This tests
the inference path separately from the HTTP 504 model catalogue lookup.

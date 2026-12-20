# Context-limit recovery after a file changes

Edge 159.0.4402.72 on the Mac drove a Mac runtime and a Linux ARM64
guest separately. The model endpoint was a local TLS test server. The
actual agent, permission checks, file edit, command and CLI ran on each
target. The independently rerun Node suites passed six tests on each.

## Behavior

After a typed HTTP 400 input-limit rejection with no output and a
reported limit of at most 4,096 tokens, the direct POSIX agent attempts
to shorten the existing request. It compares message content and tool
argument bytes. It retries only if that projection shrinks, at most
once per run and within the original call count and time budget.
An irreducible rejection retains its HTTP code and context-limit reason.
No new automatic inspections are needed to construct the retry.

| Target | Private log stem | Edit run | Rejected → retry |
| --- | --- | --- | --- |
| macOS | switch1304 | cff11a68448741a3a46c3b88d2c054d6 | 6,697 → 2,926 |
| Linux | switch1305.handoff-context | 4850151c882e436ab5487e2cdce44ecd | 6,234 → 2,485 |

Sizes here are UTF-8 bytes of the messages array serialized by the
test server. They are independent of the internal comparison. The
reported 4,421 input tokens and 3,072 limit are injected test values.

## Reproduction and checks

Use the private benchmark state directory and the handoff test binary.
Run `node "$tools/check-mac-handoff.mjs" "$program" "$sdk" "$web" context`
with the SDK bin and browser source directories. For Linux use
handoff-context in [check-linux-web.zsh](../../Tools/check-linux-web.zsh)
with --contracts. The guest run isolated this scenario with the existing
journal image and updated executable and web assets. Require CONTEXT EDGE
PASS and CONTEXT JOURNAL PASS, plus XMIND GUEST PASS on Linux.

1. The [fixture](../../Tools/context-handoff.mjs) sets repository guidance
   and asks for a marker in a clamp implementation. The first turn uses
   a provider-requested read and answers PX-401.
2. The follow-up asks for a plan, reversed bounds support, preservation
   of the new marker and both test suites. The fixture replaces its own
   source with a version carrying CX-781 before the plan is published.
3. Reject the next request. Verify the new projection retains root
   instructions, first answer, pending task and four-phase plan. A
   digest reference replaces the historical inspection group. The new
   read must match the changed file. Check the actual approval diff and
   both test paths in Edge before approving.
4. Check the final bytes, exactly one replacement and one command, plan
   revisions 1 through 4 and the last plan after reload. Both complete
   source reads remain in SQLite. CLI usage shows two and six requests,
   with a single context retry on the second request of the edit turn.
5. In a separate session reject a no-tools prompt with no compressible
   history. Require one failed call and zero retries in both the journal
   and CLI. Edge must explain the context limit. The existing benchmark
   and nested xlang3 checkout retained their Git snapshots.

The earlier Mac trials 1297–1299 used an automatically prepared page
which was absent from the next turn. Trial 1299 exposed identical
2,651-byte message lengths before and after rejection. Trial 1300
demonstrated a compressible stored read. Trials 1302–1303 exercised the
fix before the final CLI and stored-source assertions were added.
The shared browser and editor suite passed 1,271 tests with zero skips.
The restarted Mac development service passed the Edge smoke check.

| Input | SHA-256 |
| --- | --- |
| Mac service | `8d5055d7ce9469adf72da0bfb3df784043001d3e82218bfc42339f0d7a1abea0` |
| Mac handoff executable | `3eccad8268fbb28769603036aa3236c748c77ee1719453329838839c6fd9639b` |
| Linux executable | `ba6c1ba1c2a4f7475c757f281cc61a1b50d5951a6beebd9d515c0861306d0176` |
| chat.js | `1b07b8d4a945a42df61ea3665be96cee50b4af4ec4b1937b8bf76d0cafe39eaa` |

Full checkpoint compaction, worker retirement,
live generation and Windows qualification remain open.

Live model discovery on the Mac returned HTTP 504 after 30.419 seconds (availability1308). Edge showed the timeout and retained the selected model and enabled Send button.

## Restart while the test command awaits approval

The follow-up trial uses the same reduced history, plan and approved
edit. Once the test command reaches review, the harness checks SQLite
and sends SIGKILL to the isolated runtime. It appends a distinct line
to the fixture source while the runtime is offline. Edge reloads the
same run after restart. Activity shows the last plan at step 3 of 4,
Run tests. The old command is cancelled without a decision actor.

**Draft follow-up** now prepares a local message for this situation. It
includes verified action counts, remaining plan labels as intent, a
notice that a command was cancelled before approval, and the original
task. The user must send the draft. The command still needs a new
proposal and approval. Renderer tests cover changed selection, stale
buttons, unknown outcomes, prior approvals, malformed plans, unsent text
and repeated drafts. The pending command arguments, source content and
tool output are excluded from the generated summary.

Both native runtimes passed with Edge 159.0.4402.72 on the Mac. The
controlled peer required the new file contents before proposing a test
command. The journal retained a single successful edit, the cancelled
proposal and a separate successful command. The CLI recorded 2, 5 and
3 requests for the original read, interrupted edit and continuation.
The harness independently reran six tests and checked the full source
including the offline change. Mac Git snapshots matched.

| Target | Private log stem | Interrupted run | Cancelled operation | Fresh approval |
| --- | --- | --- | --- | --- |
| macOS | switch1310 | 3318838c2a82405e9cb54bf629eab7e6 | 9357bf2bfbea0b8dd94b63673240744a | 6024b2b1b0be2d2c039a957c71562722 |
| Linux ARM64 | switch1311.handoff-context-restart | 301a62ebcfc3481fadea9adf86aa58ae | adb50083ea9a92269b2f06a5ad812354 | a11d4074cbae77ae9c9ef2df356805c2 |

Repeat the Mac command above with `context-restart`, or select
`handoff-context-restart` in the Linux contracts launcher. Check for
CONTEXT EDGE PASS ending in restart and CONTEXT JOURNAL PASS with
different held and approved IDs. These tests cover restart at review.
A command already executing requires separate outcome reconciliation.
The model was scripted. Model-directed full checkpoint compaction and
live CantorServe continuation remain unverified.

The shared browser and editor suite passed 1,272 tests with zero skips
(`suites1312.log`). Edge and journal checks also passed for ordinary
context reduction and lost HTTP write replies on macOS (`switch1313`,
`switch1314`) and Linux ARM64 (`switch1316.handoff-context` and
`switch1316.handoff-http-write`). After the Mac service restart, the
served chat and client scripts matched the tested sources byte for byte.
Edge 159.0.4402.72 verified the session, workspace, composer, Activity
and Metrics on port 56384 (`mac1315.result`).

## Larger context windows

On the old Mac build, switch1525 stopped at the fourth model request
when the TLS peer rejected 9,541 tokens against an 8,192 limit. Edge
timed out waiting for review. The direct POSIX agent now handles a typed
HTTP 400 before output when the reported input exceeds the limit.
A zero count does not trigger recovery. Above 4,096 tokens it replaces
only completed inspection groups before the latest user message with
a source digest. The existing smaller-window strategy still applies at
3,072. The retry must shrink history and is allowed once per run.

Repeat the two scenarios above with and without EDGE_TEST_LARGE_CONTEXT=1
in the launcher's environment. Linux uses handoff-context and
handoff-context-restart in a Linux 6.12.115 ARM64 guest. Edge ran on
the Mac for both targets. IDs below are edit runs or interrupted runs.

| Target | Injected limit | Log | Run | Scenario |
| --- | ---: | --- | --- | --- |
| Mac | 8192 | switch1527 | 655eb26111544299aeae46c711e54edd | edit |
| Mac | 8192 | switch1528 | 5175b8a6f903471aa80ddbf22c084017 | restart |
| Mac | 3072 | switch1529 | 6936268feb3a4af080b296735be70db2 | edit |
| Mac | 3072 | switch1530 | ec7d702ab81f45fbb6b02399e9fce959 | restart |
| Linux | 8192 | switch1532 | 7080d8756a0548e4b39d8bb3b34d41af | edit |
| Linux | 8192 | switch1532 | 94394892b02a47688d730a9c1914f821 | restart |
| Linux | 3072 | switch1533 | 1d3df403ac1940b4a68dfaf24648e028 | edit |
| Linux | 3072 | switch1533 | 9f9232591cc94cc38d48923470bc02fc | restart |

All eight passed Edge and journal checks. Serialized message bytes fell
from 6,697 to 2,926 on Mac and 6,234 to 2,485 on Linux. At 8,192 the
peer checked exact equality from the latest user message through the
end of the retry. The restart cases required fresh approval, preserved
the offline edit and avoided replay. The ordinary cases also rejected
an irreducible request without retrying. Provider responses were
scripted. Live CantorServe recovery and full checkpoint resume remain open.

SHA-256 for the Mac handoff executable was
`f4c0f2973b31fd982776a8cc1869ef6a6acb0785ffcf79c5b9b9b868674f2a0a`
and for linux-xmind1531 was
`3a8de52d79b61a54fd0df0ec9c950cff5f0ce6a786aa37cc552bff66ddd53903`.
The regular Mac service on port 56384 matched xmind1526 after restart
(`aecdb781629bd66f6636b9c8b63b143ba3a81ea1ca76de9534342bbe16e57b71`).
Edge connected with the benchmark selected and Send enabled.

## Keeping obsolete reads out of recovery requests

Mac trial ct1643 reproduced a restart regression. The first follow-up
sent 9,078 UTF-8 bytes of messages and included the old documentation
from before the edit. The earlier rejection had already removed that
inspection from the model view. The retry flag belonged to the old run.

The POSIX agent now recognizes the recovery draft when its original
request matches an earlier user turn with an edit or create proposal.
Only identical repeat drafts can intervene. This match controls history
projection only. It grants no access and does not establish that the
proposal succeeded. Existing compaction replaces eligible prior read
groups over the combined 1,024-byte threshold with a source digest.
It leaves the current turn intact. It can omit multiple old inspection
groups, including reads unrelated to the changed file.

Repeat the restart scenario above with both context sizes. Mac Edge
drove both targets against a controlled TLS peer. Each test verifies
the original tool receipt in SQLite and the absence of its obsolete
text in all three follow-up requests. It also checks the prior answer,
source digest, workspace instructions, remaining plan, offline edit,
a fresh file read, a separate command approval, CLI request counts
of 2, 5 and 3, and an independent rerun of six tests.

| Runtime | Injected limit | Trial | Session | First follow-up bytes |
| --- | ---: | --- | --- | ---: |
| Mac ARM64 | 3072 | ct1648 | 8fd3e437fc82aea255e615200b7cb3d1 | 4752 |
| Linux ARM64 | 3072 | ct1649 | 709ab86137df208acb66fa7bf7b35814 | 4300 |
| Mac ARM64 | 8192 | ct1650 | 1a2e65a26d5343f277112b14afec4974 | 4752 |
| Linux ARM64 | 8192 | ct1651 | d258bec497282f5377ccbe905e1c813e | 4300 |

The test executable hashes were
`0fe4672d28da1f49e95631e06fccecac23812e8b2ae62bc8b84a11ac60657b6c`
on Mac and
`18a601c14baf2375b3328eb2af94839c5b952356525a9cdb1932726c54aabb2f`
on Linux. Input inventories matched. Before the SQLite assertion was
added, ct1645 and ct1647 passed the behavioral checks. The ct1647
wrapper's final plain-text size lookup missed ANSI-colored output.
The guest and journal passed. The final runs retained the colored
lines and checked the guest and journal separately.

This covers the generated recovery draft and deterministic history
projection. It does not demonstrate model-generated checkpoints. The
existing Mac service used its previous binary in provider1642. The live
model list returned HTTP 504 locally after 30,489 ms. Edge retained Send
and the selected model. No live inference was attempted in that probe.

The requested-source C++ contract passed on Mac and in the Linux ARM64
guest (ct1653). It includes an unrelated original task, quoted draft,
duplicate divider, read-only history, missing history and repeated valid
drafts. The initial ct1652 compile failed on a duplicate test variable
name. Renaming that variable fixed the build.

## Deployment and package checks

Trial mac1654 linked the regular Mac executable without the TLS test
override. SHA-256 was
`cb0ea343ab71cb43b854e4396eb0764fb53f1887c3dc55b13b271c761dcb8c9f`.
The isolated Edge approval test (mac1655) and application CLI contract
(mac1656) passed before switching the idle launcher. Both SQLite backups
passed quick_check and seven table counts matched across restart. The
previous executable and launcher were retained.

The updated Linux ARM64 runtime passed the
[offline upgrade procedure](20261220-linux-runtime-upgrade.md) with
linux-xmindct1646, ax1608.bin and linux-xmind1531. Trial
desktop-20261220T162917Z-53983 verified the installed UI, approval,
rollback, reinstall and launcher removal.

In live1658, Edge 159.0.4402.72 sent a new read-only question about the
Vue package manager and test script. Mac session
`a43e8b55050f38c8673dda5e7b6d0b32` recorded a read of package.json. Run
`1e399ca0853e4f9fb26009bf6d9beaeb` ended with CantorServe HTTP 503 after
30.10 s at 16:29:04 UTC on December 20. The recorded response ID was
`ccf9c9768222466ab17d0da7a8b4e00a`. There were no effect operations.
Edge showed the failure after reload. The answer-dependent follow-up
was skipped. Git status and the tracked diff matched across the test.
The status alone does not establish the provider's underlying cause.

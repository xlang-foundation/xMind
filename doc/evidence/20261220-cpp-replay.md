# C++ build and regression test through Edge

## Live attempt

In Mac Edge, run c6db772d1e6748c08f1135a00f4a75cb in the Vue workspace
asked CantorServe gpt-oss-120b-4080x2 to generate a Roman numeral CLI,
tests and a portable build in one turn. HTTP 503 arrived in 30.12 s
on December 20 at 11:23 UTC. The journal recorded provider request
e0908f5db5e8431ebc8b2be744d63d91 and zero operations.

## Controlled replay

The peer supplies fixed calls from the [existing interval
benchmark](20261219-linux-cpp-build.md). The four input files are
pinned by hash, renamed to xmrange and built with $(CXX).
Live model generation remains open.

Use the [native handoff setup](20261220-repair-handoff.md) with those
files in the existing Vue benchmark. Run Tools/check-mac-handoff.mjs
with mode cpp. For Linux, pre-cache the Debian packages listed in
Tools/linux-build-packages.txt in the harness directory as in the
interval procedure. Set EDGE_TEST_CPP=1 for Tools/check-linux-web.zsh.
The handoff-cpp mode verifies package hashes before adding build tools
to the ARM64 guest. Mac Edge 159.0.4402.72 drives both backends.

1. Submit one request for an interval CLI, header, tests and Makefile.
   Compare all four creation proposals to the expected contents.
   Approve make -f xmrange.mk check and require exit 0. Reload.
2. Request an empty-input regression and a fix. Approve the Makefile
   change first. Require Make exit 2 and verify independently that
   the old program prints zero and exits 0 for empty input.
3. Approve the source edit and rebuild. Require Make exit 0 and
   empty input exit 2 without stdout. Reload the final answer.
   Verify nine operations, two completed turns and six then seven
   model requests via SQLite and CLI.

At each build the driver independently ran the UBSan test executable
with 1,006 checks and checked overlap, signed endpoint extremes,
malformed and empty input. It removed the verified binaries between
builds. The new regression runs after compilation and before Make
invokes the test executable.

| Backend | Initial turn | Regression and repair |
| --- | --- | --- |
| Mac 1242 | 7f7bfae682794c208f1044c690a73ab2 | 929dbe59eb484cd7a5e7577db342ab4b |
| Linux ARM64 1243 | 8ca8da35a0c4410d81e90012cd438221 | 8083563168ad482598329524c47d0816 |

Mac 1238 stopped at a JavaScript replacement-string mismatch for $$?.
Mac 1239 waited for a generic approval button that had moved to the
next operation. The driver now preserves dollar signs and binds
approval to the inspected operation ID. Trials 1240 and 1241 passed
before adding the failing intermediate build. All 29 input checks
matched, including the original benchmark files. The Mac Git status
and diff matched their starting values. Mac 1245 repeated the stream
test after the shared peer refactor. The native binaries match the
[stream test](20261220-workspace-switch.md#stop-during-a-streamed-tool-proposal).

The focused guest run used the private TLS section. The full launcher
was not run. Standalone zsh -n returned 1 without a diagnostic on
both the prior and current full launcher. All four changed Node
modules passed syntax checks.

## Reviewing a command before and after a repair

Repeat the controlled replay. After the second reload, the selected
turn's collapsed Recorded actions summary must retain the nonzero exit
and show “Same command after edit · exit 2 → 0”. Expand the list and
click Review on each command. Activity must focus the matching
operation ID and show its actual exit. The comparison requires two
foreground commands in the same run and workspace separated by
verified file changes. All proposal fields except timeout must match.
This reports exit codes without inferring test coverage or causality.

Open Metrics and expand both turns. The first has six requests and
the second has seven. The controlled peer reported 1,391 input tokens,
130 output, 260 cached input and 1,521 total. Check zero failed turns
despite the intermediate nonzero exit.

| Backend | Session | Make exit 2 | Make exit 0 after edit |
| --- | --- | --- | --- |
| Mac 1250 | 3292ee4ebd235fbdbc75253d058ba883 | aeb19e94b2f3ff4519360808bb2ff19c | b6307dad4d9e1b425aee1b6eca5553c8 |
| Linux ARM64 1251 | 5c589f3b7107cd5d5925fcd3b438a6d1 | 379fc8615fa40b637e72b63817fc931c | 57c209f2b7166900932a06cca3bb456b |

In 1246 the old summary displayed only the nonzero count. The metrics
driver mistook the message sequence for the displayed turn number.
Trials 1247 and 1249 showed that the remaining run budget changed the
timeout between identical commands. Diagnostic script 1248 had a
quoting error. The revised tests reject mismatched arguments,
environment, executable identity, directory, profile revision,
workspace, unverified edits and subsequent changes.

All 1,266 browser and editor tests passed with zero skips (1252).
All 3,109 manifest and 29 additional checks matched. Mac Edge verified
startup after an idle restart (1253). Served renderer SHA-256 was
e77a6553125e64b52d2b0f0719afe8fa69993c60703569998c35aab33ce0177b.

## Inspect a specific command from Activity

Run the two-turn controlled replay above with the updated
[Edge checks](../../Tools/cpp-handoff.mjs). In Activity expand Finished,
then the command row. Choose **View command details** and verify focus
lands on the operation section identified during approval. This action
only reveals the existing section. No prompt or permission decision is
sent. The driver checks the process time, recorded exit, lack of motion,
row count and exact destination before and after reload on both turns.
Turn one has one successful build. Turn two has a failing build followed
by a passing build with the same arguments.

Mac cpp1801 and Linux switch1802 passed on recent rows. The revised
layout also supports Earlier activity. Browser and editor suites1803
passed 1,287 tests with zero skips. The renderer cases cover a late
receipt on an older page, a mismatched operation ID, a different run,
ambiguous sections, snapshot removal and recovery. The action only
appears for a finished command on the selected root run with a matching
retired process receipt in the current operation snapshot. Cached exit
evidence is still readable when that snapshot is absent.

The replay used the pinned interval sources, a controlled peer and
real compilers. Independent executable checks covered 1,006 interval
cases plus overlapping, boundary, malformed and empty inputs at each
stage. The Mac Git status and tracked diff were compared before and
after the exercise. Linux used the pinned Debian build packages.
The separate CantorServe readiness probe returned 503 after 32.07 s.

Final Edge 159.0.4402.72 runs passed both turns and all four Activity
inspections per platform, including the check after each reload.

| Backend | Session | Exit 2 operation | Exit 0 after repair |
| --- | --- | --- | --- |
| Mac cpp1804 | fd724b777f27c31669fe3a735759789d | f5ae045c3eebf739921c7cf65492c522 | b582824fa975aae16209e7eb5ca3bfba |
| Linux ARM64 switch1805 | 719711b230a80fa669c43dc85d16549c | fce5f8f9f52b91f3ed8ae5795f1257a4 | 8f965d7104cc9b3fda2528f0f07d1d31 |

Idle restart after before1806 backups preserved the Mac journal row
counts. Served layout.js, layout.css and chat.js matched staged assets.

## Inspect saved file proposals from Activity

Repeat the controlled [C++ workflow](../../Tools/cpp-handoff.mjs) using
the updated layout and the same pinned files. In Activity expand Finished
and open each write. Choose **View file details**. Verify the focused
section has the ID recorded at approval and compare its Before and After
text against the expected snapshots. Check all four creations on turn
one and both replacements on turn two, live and after reload. The command
checks still distinguish exit 2 from exit 0 after the repair. Both builds
ran independently checked executables at the initial, failing regression
and revised stages. These runs used scripted model responses.

| Runtime | External Edge 159.0.4402.72 session | Snapshot pairs checked |
| --- | --- | ---: |
| Mac cpp1807 | 8fe91d960f248b16316c44f91eb8b724 | 12 |
| Linux ARM64 guest switch1808 | 514d3cd8c9df228b9d3daa22e41ec26b | 12 |

Repeat the [lost admission reply exercise](20261220-follow-up-after-write.md#lost-acknowledgement-on-failure-or-denial)
with EDGE_TEST_LOST_REPLY=denied. Deny the replacement from the second
Edge tab. The first tab at 390 px must recover the existing submission,
show permission denied and open the same saved proposal before and
after reload. Check focus on the section, identical Before and After
snapshots to the denied proposal, zero active approvals, one admission,
the original file contents and all five passing Node tests.

The initial Mac trial retry1810 targeted the hidden Activity tab without
opening the collapsed sidebar. With the sidebar opened through its
toggle, retry1812 passed for operation 12bce672c77c0c2dc78a52d473fab43e.
Linux switch1811 passed for e215de65bdd1250b286566f1b85f5e8b.

The link is limited to the selected root run and a settled operation
with validated proposal text, matching tool, operation ID, path and
any folder supplied by the event. Inspecting a proposal does not establish
that its changes were applied. The renderer tests include repeated
edits to one path, stale links, malformed snapshots and older history.
The separate CantorServe readiness probe returned HTTP 503.

Browser and editor suites1813 passed 1,288 tests with zero skips.
Idle Mac restart after before1814 backups preserved both journal counts.
Served layout.js, layout.css and chat.js matched the tested assets.

## Live Mac generation and Linux rebuild after service recovery

Mac Edge 159.0.4402.72, CantorServe gpt-oss-120b-4080x2, session
`6a7de9e9a547aa7dc83497d5456e752b`, in the existing Vue benchmark.
The service binary SHA-256 was
`28c32947e9faf5231fd5f040a2f7aa17d76f179f03af5528a038db01ca599096`.
Use a workspace without existing roman files. Review each proposed
file and command in Edge and check actual exit status and output.

> Build a small C++17 command-line program called roman that converts an integer from 1 through 3999 to a standard Roman numeral. Create the implementation, automated tests and a portable Makefile named roman.mk in this folder. Use only new files named roman.cpp, roman.hpp, roman_test.cpp and roman.mk, leave existing files alone, and build and run the tests and show me the result for 1994.

Run `7a4924c97dcf4bac97127c4d8d854ce5` wrote only roman.hpp.
An empty reply persisted through retry. The one-request test failed.

> Continue the Roman numeral project. Keep roman.hpp as written. Implement roman.cpp, add roman_test.cpp and roman.mk, then build, run the tests and show the result for 1994. Use a single file per action. Do not touch unrelated files.

Run `a985babcd52347d4b8d49b0b9dc4d06e` tried make before creating
roman.mk. The driver missed the command button. Reopening the same
pending approval by its accessible name avoided a second submission.
Make exited 2 for the missing file and later exited 2 for missing
gtest/gtest.h. xMind replaced GoogleTest with six assertions and ran

```sh
g++ -std=c++17 -Wall -Wextra -O2 roman.cpp roman_test.cpp -o roman_test
./roman_test
```

Both exited 0. Output was MCMXCIV. The test inputs were 1, 4, 9, 58,
1994 and 3999. The model overstated coverage. No standalone CLI existed.
The Mac command succeeded independently of the Makefile.

In a fresh Linux 6.12.115-0-virt ARM64 guest on this Mac, roman1822
copied only the four sources into /tmp with the pinned Debian GCC 12
toolchain from Tools/linux-build-packages.txt. Running
`make -f roman.mk run` failed with exit 2 because the Makefile still
linked -lgtest and -lgtest_main. The same two direct commands above
both exited 0 and printed MCMXCIV. Inputs matched before and after.
This Linux check covers the generated files. Live generation ran on Mac.

### Follow-up and scope regression

The joint CLI and Makefile request `35a2e1bcb7ab482b8476f7cf43b6f7c6`
failed with two edit_multiple events. Neither proposal executed.
The smaller prompt in `ba062364300045c885c09c909e9d5fbf` began
“Edit only roman.cpp. Append a short C++17 main under #ifdef ROMAN_CLI.
Accept exactly one integer argument in 1..3999, reject invalid input
with exit 1, print int_to_roman on success.” xMind asked for the path
before making any model request. The second dot in the range was
misidentified as the start of an extension.

The source observation contract now exercises a standalone integer
range, a range followed by another path and filename lookalikes.
For each accepted case it checks that edits to other files are refused.
Compile Native/tests/requested_source_contract.cpp with C++20, include
Native/include and Native/third_party, then run the executable with
assertions enabled. Mac arm64 passed. The initial Linux scope1825 image
failed to exec /scope (32512). Scope1826 used Zig 0.15.2 c++ with
-target aarch64-linux-musl -static -fexperimental-library and a newc
archive containing just the existing contract init and /scope.
Linux 6.12 ARM64 reported status 0 and XMIND GUEST PASS. Both source
manifests matched before and after. The running service predates this fix.

In `7e9c1a361b564e2c86a625458b684083` a rephrased prompt named
`roman.cpp` in backticks without the “Edit only” opening. After one
edit_syntax retry, Edge showed the CLI main guarded by ROMAN_CLI.
Approving that change and denying a subsequent make proposal left the
edit intact and the run cancelled. This isolated the CLI change while
the Makefile still required repair.

### Final build and independent CLI checks

In the same Edge session, run `78f098973e86437a9d7510dc2c2b293d`
edited roman.mk to build the program and tests separately and remove
GoogleTest. xMind executed the approved forced build with status 0.
Both executables printed MCMXCIV. The independent Mac mac1828 and
Linux linux1829 checks found 3,999 correct conversions but both
accepted 12x as XII.

Run `49384fc551d94f259c3a1ec220d960e6` asked for one edit to reject
non-digits and no commands. xMind added a digit check in roman.cpp.
The UI correctly reported that the saved change needed verification.
No benchmark source or test file was authored by the driver.

After reviewing the four generated files, run these commands in
the benchmark directory with XMIND_ROOT pointing to the checkout.

```sh
make -B -f roman.mk run
node "$XMIND_ROOT/Tools/check-roman-cli.mjs"
```

On Linux, copy the four source files and the checker into the guest
with the same toolchain as roman1822. Run make in /tmp with the four
files and execute the checker from that working directory. No Mac
binary is copied. The independent checker uses decimal place lookup
tables for every valid input and requires exit 1 and empty stdout for
13 invalid argument lists. It does not assess stderr formatting.
Some generated errors contain literal backslash-n text.

| Platform | Receipt | Build exit | Six assertions | Valid conversions | Invalid inputs |
| --- | --- | ---: | --- | ---: | ---: |
| Mac ARM64 | mac1831 | 0 | passed | 3999/3999 | 13/13 |
| Linux ARM64 VM | linux1832 | 0 | passed | 3999/3999 | 13/13 |

Final SHA-256 digests matched on both sides of each check.

```
cae1314648529636bd8bf1157e597ee228f35182d98841723b12c40e37bba389  roman.cpp
e540e17a2b3342f7f1bb437b3fbc12d5998926e4e8db68a573fd19b4dc81fa92  roman.hpp
a920f64a7c3b267a32e15c08d9a077afa021135333c7bbc0bb7a8efc6071d71f  roman_test.cpp
aa78bab516d7866ab94693fa98941d128606df401e808dd64358e3d6f2e919c3  roman.mk
```

Edge follow-up `28ad7dd231de4c2d8d8d7b2a51bb5759` recovered from an
empty stream. Approved operation `3da6200939d8823f348a1547ca80b656`
forced the final build and ran both executables. Edge displayed exit
0 and both MCMXCIV lines. Source hashes still matched.

The journal recorded eight turns and 26 model requests including
retries, with 88,161 input tokens, 6,647 output and 26 explicit cache
zeros. The initial ledger verifier rejected the local clarification
because repository guidance loaded before the answer. Audit1834
allowed one guidance event at that position and passed all six
verifier tests plus the full session replay. The counts matched
a separate aggregation of model.usage events.

This assisted multi-turn result leaves the one-request gate open.

### Runtime verification of integer ranges in edit prompts

Incremental builds scope1835 and scope1836 recompiled posix_agent.cpp
against the updated source_observation.hpp. The prior Mac and Linux
input manifests were checked before the change. Input hashes matched
over each build. The builds completed with compiler warnings, including
missing override annotations. The Mac linker also reported duplicate
libraries.

| Target | Binary SHA-256 |
| --- | --- |
| Mac service | fdfdb2c98c0b52dd93339900a1b2babcca5fb8ab5ba6236791913e6ff70d3031 |
| Mac controlled peer | 9e77c1ba5495904c14cb62514011180ddb8e732034ab1d82b76916dd5569264a |
| Linux ARM64 | cbb0f456935d35544a589b0076c0625371c2d876e67521326cf5e0d19b01da6f |

Use the existing Vue workspace at 50aaa3c75d4caed0a73b85e870ed907a76f9ec44
and the controlled peer in Tools/source-handoff.mjs. Select source in
Tools/check-mac-handoff.mjs and handoff-source with EDGE_TEST_SOURCE=1
in Tools/check-linux-web.zsh. External Edge 159.0.4402.72 on Mac
exercised the Mac process and the Linux guest separately.

The third prompt starts with an explicit single-file restriction on
a quoted path with a space and includes 1..3999. The preceding turn
must stop after detecting a concurrent change. On retry Edge checks
the exact target, preimage including the concurrent comment and
replacement before approving. Journal checks verify two applied
operations across three turns and evaluate the resulting fixture
including inputs 1 and 3999. Both tests passed search coverage after
reload, 13 request rows, CLI usage checks and the journal audit.

* Mac source1837 session `ea3f864e457cd3666fbe99ee86584d46`
* Linux source1838 session `2b011a12770424df3489529b2ad0e46a`

The service restart used verified SQLite backups and the same local
launcher configuration with the new binary path. A process check
initially stopped on date padding. The first backup verification
needed read-only immutable mode for the detached WAL snapshot.
Both occurred before retirement. The two idle workspaces retained
233 and 3 sessions, 2509 and 96 runs and 1417 and 35 operations
respectively. The new process served /ui/ on loopback port 56384.

### Live failure after a saved change

After the restart, Mac Edge submitted the following prompt in the
same CantorServe conversation, run `50ded8fdf18b4ecb83e3b10c654286d1`.

> Edit only roman.cpp. Keep the valid range 1..3999. Fix the CLI error and usage messages that print a literal backslash and n instead of ending with a newline. Preserve the current behavior otherwise. Do not run commands.

The service read roman.cpp and called the provider without asking for
a path. Approved edit `7b060c55d64829fefcf60ba8052f3050` corrected the
three messages. No command ran in that turn. A subsequent empty stream
and an empty document retry left the run failed. The edit persisted.
The updated roman.cpp digest is
`19a968f9ace7db78e981812d4b9c486279e4e998bfb16b76555b9f56345d5a07`.
The other three digests are unchanged.

Repeat the independent forced build and checker above with the revised
Tools/check-roman-cli.mjs. It now requires exact stdout, empty stderr
on success, and a single newline-terminated diagnostic without literal
newline escapes on failure. Mac mac1841 and Linux linux1842 both passed
the build, six assertions, 3,999 valid cases and 13 invalid cases.
These are independent checks outside the failed model turn.

The shared renderer now counts confirmed file changes in the empty-reply
notice and failure heading. The failed state remains visible. Browser
and extension suites1843 passed 1,288 tests with zero skips using
`node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs`
and the native browser fixture. Runtime and test manifests matched.

To verify in Edge, reopen the session and select the last failed run.
Check the visible notice “Empty final reply · 1 file change recorded”,
the heading “Run failed after 1 file change” and the roman.cpp action.
Expand Metrics and check again after reload. On Mac, reload1844 verified
both displays with no new submission. Tools/check-edge-usage.mjs matched
nine turns, 29 requests, six retries, three failed turns, one cancelled
turn, 101,111 input, 7,056 output and zero cached tokens against SQLite.
Live failure display verification is scoped to Mac Edge.

### Empty reply recovery when commands are prohibited

The prior live failure exposed a difference in the CantorServe text
adapter. A saved edit in a command-enabled turn received specific
follow-up instructions. Without run_command, the same receipt was
presented as a generic tool result. A JSON retry could then send
essentially the same request as the empty stream.

For a single matching edit or creation with a bound save receipt,
the adapter now distinguishes the save from any remaining work.
It asks for a short factual answer when finished, preserves the tool
restrictions and does not suggest running commands. The document
retry explicitly identifies the earlier save and can omit stale
pre-edit contents from a matching read. No new retry or automatic
action is added. The original journal and messages remain intact.

The requested source contract in scope1845 passed on Mac ARM64 and
Linux ARM64 musl using the scope1826 procedure. Cases include an
unrelated call ID, skipped save, failed save, changed path, incomplete
receipt and folder scope. Both incremental builds recompiled the
provider and POSIX runner. The input manifests were stable.

* Mac save1846 SHA-256 `8b04fd8ff7b0dfe5199da712e9d1f56357627aedc4bf7bf4c0295d28e82a4faf`
* Linux save1847 SHA-256 `7661e5d544cd7e5a720eae94539a23a4c628acc59cfadb933fd89be42500bcd9`

Linux source1848 repeated the controlled three-turn Edge exercise
with session `8c273b402b9009d8cf0afcb037749746`. This peer uses native
tool calls. It covers conflict recovery and the common UI, while
the native projection contract checks the CantorServe text format.
The idle Mac service update after backup1849 preserved both workspaces'
session, run and operation counts.

Live Mac Edge run `95a6ae72c3b64ba79bcbf21c797befda` then submitted

> Edit only roman_test.cpp. Add tests that both 0 and 4000 throw std::out_of_range. Keep all existing checks and output. Do not run commands.

The two model calls used 8,747 input and 347 output tokens. The
run completed in 240.5 seconds with one approved replacement
`6d06c4456c59d9fe801d63126eef5c6d`, no command and a nonempty reply
that correctly described the remaining verification. There was no
live retry in this sample, so it cannot establish the live fallback
success rate. The generated test SHA-256 is
`71c07bb7ceee3ebbfb6655ae663236c86abd27127bdf4fdcb714c08a8fe8188b`.
It uses std::out_of_range via transitive includes on these toolchains.

Independent forced builds mac1851 and linux1852 ran the six existing
checks and both new exception checks, printed MCMXCIV from both
binaries and passed all 4,012 CLI cases per platform. External Edge
reload1853 verified the completed turn, hidden failure notice, one
saved operation, unchanged run count and expanded usage after reopen
and reload. Ten turns and 31 requests counted six retries, three failed
turns, one cancelled turn, 109,858 input, 7,403 output and 0 cached.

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

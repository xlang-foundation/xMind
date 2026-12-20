# One submission, two requests and a reconnected observer

The [empty reply test](../../Tools/empty-reply-handoff.mjs) runs a real CLI,
native server, SQLite journal and external Edge against a local TLS peer.
It exercises the [application recovery requirement](../coding-agent-product-readiness.md)
under controlled faults. It measures neither live provider reliability nor
the effect of any change to CantorServe.

## Results

| Runtime | Fallback | Test | Session |
| --- | --- | --- | --- |
| macOS ARM64 | Completed | empty1865 | 7c06105ee4d1cad5a08eda9b5b7c7d3b |
| macOS ARM64 | Output limit | empty1866 | 4b11be565299b919850cf118d305c76d |
| Linux ARM64 | Completed | empty1863 handoff-empty | ad10cc3d7cae88d58f2ae2210bdb1765 |
| Linux ARM64 | Output limit | empty1863 handoff-empty-short | ed05c114676901a641cd8c0a7e5369ac |

Each isolated journal used the same request ID `empty-reply-check`, so
all four had the deterministic run ID
`app_54ee78180987754b7f0a2b83f6ce8ab3576cc3b8e4db7ebd8e9bce3b2d1c2e25`.

* The host submitted one prompt via `exec --stdin --jsonl --protocol 1 --diagnostics`.
  The first response was a completed SSE stream with empty content and usage.
  After the retry notice at sequence 11 the host closed its exec observer
  with SIGTERM and resumed the same run via `watch --after 11 --jsonl --diagnostics`.
* The peer held the JSON reply until Edge displayed the live retry.
  The success case produced the expected final answer. In the failure case
  the document included an apparently complete CREATE block and a length
  finish reason. Edge showed the output limit and the journal recorded
  provider_incomplete_action with output_limit. Neither case started a
  tool, created an operation or wrote the proposed file.
* Both cases had one session, one user message, one run, two distinct
  attempts, one terminal record and no third provider request. Full
  watch replay matched the combined event cursors, kinds and payloads.
  Watching from the terminal cursor returned no rows.
* CLI usage and expanded Edge rows agreed before and after reload. Each
  attempt reported 12 input, 4 output and 6 cached. Turn totals were
  24 input, 8 output, 12 cached, 32 total and 50% cache hit rate.

## Timing bug and regression tests

Mac empty1855 initially parsed the formatted profile receipt as JSONL.
Empty1856 used an exact text locator and empty1857 looked for request
status in the numeric table. The driver now reads the final answer in
history and status in request metadata. Empty1858 passed. Empty1859
recorded a terminal failure but the panel stayed hidden. Empty1860
passed with extra diagnostics and a wait. The final driver has no
extra delay between releasing the document and checking the outcome.

The old controller could read a running status and then receive a
terminal session list. It retired observation before fetching the last
event. Both ordinary and owned-run reproductions in race1861 returned
running instead of failed. The shared client now checks session, run,
parent and graph identity before using a newer terminal state. The
browser and editor drain final events before stopping observation.
Cases check that repeated reads do not duplicate the failure.

Suites1862 exposed missing client exports in the editor and connection
mocks (66 failures). After wiring both to the shared helper, race1864
passed four focused tests. Suites1867 passed all 1,291 browser and
extension tests with zero skips. The installed VS Code extension UI
was not exercised by this suite. Input manifests matched around the
final tests.

The idle development service required a restart because its served
assets still matched the original hashes. Backup1868 preserved both
journals' run, operation and session counts. The served client.js and
browser.js then matched the tested files. Edge reload1869 reopened the
existing ten-turn live conversation and verified 31 request receipts,
117,261 total tokens and the saved operation without a new submission.

## Reproduction

Use the existing Vue benchmark, Edge and Playwright Core from the
[Mac and Linux setup](20261220-repair-handoff.md). For macOS build the
dedicated test transport using `Tools/build-mac-stall.zsh "$build" --empty`
from a matching native Ninja build. It accepts only the CantorServe
route and connects to loopback port 56387 with an ephemeral test CA.
Run from the harness directory containing ui and vue-benchmark.

```sh
for case_name in empty empty-short empty-edit empty-edit-short empty-edit-failed
do
  node "$root/Tools/check-mac-handoff.mjs" "$build/Native/xmind-empty-only" "$sdk" "$root/views/browser" "$case_name" || exit 1
done
```

The tested Mac fixture linked the incremental save1846 inputs with
this isolated transport. Its SHA-256 was
`772d0d8e4e4dfb4f2e7da6ff0b2b825b8eecde4d3a89e1b60d29b9373074daea`.
The normal Mac service retains its production transport.

Linux used the two handoff-empty modes of Tools/check-linux-web.zsh
with the existing Linux 6.12.115 ARM64 guest, save1847 binary
`7661e5d544cd7e5a720eae94539a23a4c628acc59cfadb933fd89be42500bcd9`
and current UI assets. Only the isolated guest resolves the provider
to its local peer. Its external Edge client runs on the Mac. Both
guests exited with status 0, and the host verified matching journal
and browser session and run identities. These focused runs cover
only these two modes.

## Recovery after an approved edit

The expanded suite passed five scenarios on each platform with the
binaries above. The Mac used the existing Vue benchmark and removed only
its own exclusively created fixture after checking its contents. Linux
used separate diskless boots. External Edge ran on macOS for both.

| Scenario | Mac tag and session | Linux empty1873 session |
| --- | --- | --- |
| empty | empty1876 bf35297e3332fc60e711c6f287062ccb | 85a52878422fdf603f6573d9cddc89e2 |
| empty-short | empty1877 542db733226e108defd6429e04f13a9e | 841ded68594c1c02b5402331ee3c6948 |
| empty-edit | empty1875 290fa255219c57815862e7666d78c1a8 | 376d425237f574b6028f11915076a518 |
| empty-edit-short | empty1874 ec513a7e342efa38cbd19c536ab0dd4a | d6ad51518012cf35464ac5abca25a026 |
| empty-edit-failed | empty1872 919987617a375eab6c423c6e5a3d4f29 | 2a6e317ede90b818378969cd8f5a2a43 |

For the three edit cases CLI exec stopped for approval with exit 4.
Watch resumed from cursor 16. Edge reloaded the pending action, checked
both sides of the diff and allowed the change from 1 to 2 in
`empty-value.cpp`. The peer verified the saved bytes and the instruction
against repeating the save or running commands. It returned an empty
stream and checked that the JSON retry acknowledged the earlier save.
Edge had to display recovery before the peer released the answer.

* A final answer completed the run. A length-limited edit from 2 to 3
  failed with output_limit. Another empty response failed with empty.
  In the last case Edge showed “Empty final reply · 1 file change recorded”
  before and after reload.
* All three branches recorded one read, one edit, one successful replacement
  approved by local-owner and no command. The original approved bytes
  survived. CLI replay and expanded Edge usage agreed on three requests,
  36 input, 12 output, 18 cached and 48 total tokens per turn.
* Mac empty1870 exercised the initial success case. Empty1871 failed a
  driver assertion that expected tool arguments in CLI output. Path
  checks now use the native journal. The Linux verifier initially failed
  its optional-mode unit test in empty1878. After the fix, all four tests
  passed and all five saved guest and Edge pairs passed revalidation
  in empty1879. The frozen inputs matched around the final runs.

Run the Mac loop above or select the corresponding handoff-prefixed
modes in Tools/check-linux-web.zsh. These results cover controlled
responses only. The [live edit](20261220-cpp-replay.md) succeeded on its
first final response and did not exercise this retry.

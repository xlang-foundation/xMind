# xlang3 full CTest run and live progress in Edge

macOS 26.7.3 arm64, headless Microsoft Edge 159.0.4402.72, local xMind
on port 56384, Default access, CantorServe gpt-oss-120b-4080x2.
Native SHA-256 `5b1f8256e7bae0493bd8e107e05c991e39e8c4069d5ab2fd94bef199268c4262`.
The [earlier build](20261217-xlang3-suite.md) used the SDK runtime for
21 drivers. This incremental Release check does not establish CPython
interoperability or qualify a fresh clone.

Selected the existing vue-benchmark/xlang3 workspace at
`a69399c860affb65a04b7ae959df39b0316957a0` with prior edits in src/xlang3.cpp,
tests/cli/run_cli_compat.py and tests/cli/run_pickle_interop.py.
Session `d630b380299db253f36194cfecda59d9`, run `ab69aba1e74343b08de410c42ca31ff3`.

> Run the full CTest suite in build once, serially. Report how many passed and failed, all failing test names and the exit code. Do not retry or edit any source files.

The first observer stopped before approval because its expected arguments
omitted --output-on-failure. Reopened the same pending request in Edge,
checked the resolved executable, workspace and arguments, then approved
`ctest --test-dir build --output-on-failure` once (default serial execution).
Operation `5bc5cf33c9f1515d790f5d4e9a4052e0` survived reload.
The command limit was 480 seconds. Model budgets were 480 seconds per call,
300 to first output, 60 idle and 1,800 for the run.

Initially the count was visible only in expanded output. After updating
layout.js during execution, a fresh Edge connection showed “CTest output ·
37/62” in Activity with test 38 starting in stdout. A limited preview
switches to byte counts. The counter makes no pass or fail judgment.
The focused regression failed before the change and passed afterwards.
All 1,194 browser and VS Code tests passed via
`node --test extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs`
with the local browser fixture and SDK configured.

## Independent check

The process exited 8 after 256,742 ms and its process tree retired.
67 output events and four progress events were recorded. The preview
was truncated, with 33,450 stdout and 27 stderr bytes in the full output.
The completed process produced a tool.failed event.

From the xMind root, set D to .agentflow/macos-web-capability and SDK
to the configured xlang3 executable (SHA-256
`71cb9b65550d28d2e9321f4d05c0a9afbcc50b8c62837886e710866d6c845679`).

```sh
node Tools/check-xlang3-ctest.mjs "$D/ctest64baseline.json" "$D/ctest546built.json" \
  "$D/vue-benchmark/xlang3/build" "$SDK" "$D/suite546.log"
```

The checker returned 1 with all 62 tests accounted for. 42 passed and
20 failed. The failing IDs were 6, 8, 25, 29, 34, 36, 37, 38, 42, 44,
48–53, 56 and 59–61. Compared with the previous full run, 57 (CLI
compatibility) and 58 (pickle interop) now passed. The source of the
remaining failures is unproven.

- Saved LastTest.log SHA-256 `6e8c540dce8796fe871c942dff1b77d925a1a3baa068a9ccd3925c34efd77bc2`
- Tracked files before and after via `git ls-files -z | xargs -0 shasum -a256 | shasum -a256` gave `8825efb536731b3554c058a9f4603ee9b3c5439bb2c8a53136625c78965c4931`

## Failed reporting turn

CantorServe returned empty content on the post-command stream and on
the automatic JSON retry (300 second deadline). The latter returned
HTTP 200 with request ID `2416ad78d19545bbbd5d23e9fa075dee`.
Recorded input/output/cached token counts were 1,626/89/0, 2,279/67/0
and 2,193/86/0. Usage does not demonstrate usable content. Edge showed
failed after reload. The recorded reason was provider_incomplete_action.
There was no second command and no final assistant report. Counts above
come from the independent checker. Recovery still needs to make saved
test results accessible when model reporting fails.

## Reading the saved ending after provider failure

Reopened the same failed turn in external Edge with the same native service.
Under Recorded actions, selected **Read saved stdout ending**. The bounded
view opened at the bottom (3,078 px scrolled, 346 px visible, 3,424 px
total). It contained the CTest line “68% tests passed, 20 tests failed
out of 62” and all 20 names in Testing/Temporary/LastTestsFailed.log.
The exit remained 8. Hid stdout and opened the stderr ending, which
contained “Errors while running CTest”. Workspace totals stayed at 12
runs and one operation. No test rerun or new model request was needed.

The UI requests one final page of at most 65,536 bytes per click and
shows up to 8,192 trailing display characters. Binary or undecodable
pages use hex. Review still provides the paged capture. The original
provider failure remains visible. This recovers recorded output, without
generating an assistant answer or verifying arbitrary command claims.

The shared renderer regression failed before the change. It checks
nonzero offsets, mismatched runs, invalid pages, retry after read errors,
control escaping, stale controls and exclusion from copied reports.
The installed VS Code panel was not exercised for this change.

- chat.js SHA-256 `7d40b6bc33daae86a10a5f61161eab2c2fa1c76881e7ece49fd2012c5e767b41`
- chat.css SHA-256 `503ba5f9a4bcb43fd05b7d0764121ab4bd89afb62c36847eca03a67f9a9fc8de`

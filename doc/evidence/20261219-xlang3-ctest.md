# xlang3 full CTest run and live progress in Edge

macOS 26.7.3 arm64, headless Microsoft Edge 159.0.4402.72, local xMind
on port 56384, Default access, CantorServe gpt-oss-120b-4080x2.
Native SHA-256 `5b1f8256e7bae0493bd8e107e05c991e39e8c4069d5ab2fd94bef199268c4262`.
The [earlier build](20261217-xlang3-suite.md) used the SDK runtime for
21 drivers. This incremental Release check does not establish CPython
interoperability or qualify a fresh clone. A [later inspection of the cache
and generated compile rules](20261219-net-review.md#independent-observations)
confirmed that this Release configuration used -O0 -DNDEBUG for C++.
The result does not qualify an optimized build.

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

## Automatic totals from complete saved stdout

On the same arm64 Mac, restarted the idle local host after checking both
workspace databases for active runs, queued prompts and unresolved approvals.
Opened the original xlang3 session in external headless Edge. Before loading
either output ending, the failed-turn action list, command details and
Activity showed CTest 62 total, 42 passed, 20 failed. The run remained
failed and the command retained exit 8. The saved results matched the
independent check above. No benchmark source or stored receipt was changed.

The operation list reads one complete stdout page per eligible truncated
receipt (256 KiB maximum, 512 KiB aggregate per list). The parser requires
matching operation, run, byte counts, complete state and retained UTF-8
prefix. It does not infer totals from the last few lines alone. The UI
and application CLI accept the extra counts only for matching saved
output metadata. These are runner-reported counts. The POSIX observation
test uses a real subprocess with more than 32 KiB of output and verifies
all 24 failures and their diagnostic tail reach the model input. This
does not demonstrate a successful provider retry.

The first parallel native pass was 59/60. The POSIX commands contract
could not verify process group retirement. It passed in isolation in
20.49 s. The original error did not record errno. A denied or interrupted
probe now remains pending within the existing five-second deadline.
Only ESRCH establishes retirement. A subsequent parallel pass reached
60/60 in 35.68 s. After syncing the current application CLI fixture and
adding saved-result checks the isolated build passed 60/60 in 35.92 s
with `ctest --test-dir "$build" --output-on-failure -j4`. CLI checks
use a fixture including mismatched IDs, totals, sizes and private fields.

Clicking to load stdout immediately after reload twice left the saved
ending pending. A controller regression reproduced the missed response
when a refresh replaced the operation object. The updated controller
compares receipt fields and rejects changed records. The installed
VS Code panel and other operating systems remain unverified.

Final local SHA-256 values

- xmind `c806036c66fa4c8dbb95347251a5b0dbcab2bd0980e9afc13bb3513f388ef19a`
- xmind_cli `bf00755783a71c683a18f116adeb660e76321c594d3278effc840c86683da063`
- chat.js `939644684ebba71bacbfbea3249ef82e05b71fe6ef0525bd7f77f38cc021ddc0`
- layout.js `b037594b811d8dc4ae13c4cbe34676bdc04b14d58ab7a515db2978c011460dd6`
- browser.js `495fcaaf694c8180952548b7b992ea0bb940f6c1e29becfc6f18e42575721bb2`

Three consecutive fresh Edge connections reloaded the failed turn,
opened stdout immediately, checked all 20 names, hid stdout and opened
stderr. Each finished with unchanged totals of one operation and 12
workspace runs. The browser and extension suite above passed 1,196/1,196.

## Asking about the same run after upgrade

In the same xlang3 session, external Edge, Default access and CantorServe
model, sent the following prompt via the web UI twice, once per build.

> Using only the saved result of the last CTest run, how many tests passed and failed, and what was the exit code? Do not run commands or change any files.

Run `18bcb309aebf42209483880b8a20964b` completed on the previous build.
An empty stream led to a JSON retry. Usage was 1,276/87/0 then
1,214/197/0 input/output/cached. It correctly reported exit 8 and
said the pass count was unavailable. It claimed the fragment showed
at least 20 failures. Its stored stdout tail started midway through
test 25 and contained only 18 failure lines including that partial line.
The full log independently establishes 20 failures.

The updated POSIX agent can add counts to the provider copy of the
latest prior command in history. It checks the call pair, session,
workspace, completed operation, original receipt, full artifact and
existing diagnostic suffix. The stored messages stay unchanged.
The native contract covers an older receipt, a different session, a
mismatched call, a changed exit and a changed output tail.
The isolated native suite passed 60/60 in 35.69 s with
`ctest --test-dir "$build" --output-on-failure -j4`.
Updated xmind SHA-256 `7b8932a67cd84257c44fea371aa2c5f425c37d0b125c5e94cfc47809f92d1846`.

Run `f7ecd9ae7d9c417d846ce82bf3677ed8` on the updated build returned
“42 tests passed, 20 tests failed, exit code 8.” Edge showed the same
answer after reload. Its single request took 36,357 ms and used
1,515/62/0 tokens with no retry. Both follow-ups used a 600 s turn
budget with a 480 s stream deadline. The earlier JSON retry had a
300 s deadline. The workspace operation count remained one. The
original tool message retained its 1,529-character payload without
reported_tests, and the tracked-file digest remained unchanged.
This verifies a follow-up in the existing session. The first failed
turn is still failed and this does not qualify a clean project run.

## Follow-up for individual failing tests

Kept the same session, access mode, Mac, external Edge and provider.
The old message had a 768-byte suffix starting halfway through test 25
and could not supply all names. For a request to list failing tests,
the POSIX history projection now checks simple CTest identifiers
against both the numbered result rows and failure footer of a bound
complete capture. Changed names, duplicate failed IDs or names, or
partial lists suppress the additional list. The provider gets structured
IDs and names. The original raw excerpt is unchanged. Limits are 64
names, 160 bytes per name, 3,072 bytes combined and the existing 256 KiB
stdout limit. This path covers truncated command previews.

The isolated native build passed 60/60 in 35.92 s with
`ctest --test-dir "$build" --output-on-failure -j4`. This includes
legacy and current receipts, exception rows and conflicting footer data.
xmind SHA-256 `f473c2c3c8c1badb951199d35981a75777519c5408fdb9493470450dc34e208b`.

> Which tests failed in that saved CTest run? List every failing test ID and exact name, one per line. Use only the saved result. Do not run commands or change files.

Run `d670c6aa6df34ea892d02ff4acdfd565` used a 600 s turn limit, 480 s
stream deadline, 300 s to first output and 60 s idle. The independent
expected pairs are the 20 failed sections of suite546.log above, cross-checked
against Testing/Temporary/LastTestsFailed.log (SHA-256
`dce370d3d5db70b85ab1791a87081aa337406c97054ee1bbe5dcc0e87558e49c`).

This attempt failed with provider_protocol_error / chat_action_unavailable.
It used 1,881 input, 329 output and zero cached tokens. No command
executed. The diagnostic does not establish the precise rejected content.
The existing prompt recognizer had left tools available for “Use only
the saved result.” A complete directive of that form now selects
answer-only mode. The contract also checks quoted examples, questions
and references to files on disk.

Repeated the identical request after a guarded restart on build
`3cfc9e54873d70a6f0f66a857f6605573fea2c7dd004455b486fdce06701610f`.
The isolated suite passed 60/60 in 35.83 s. A separate C++20 probe
parsed the original 33,450-byte stdout through reported_tests::ctest
and wrote each failing ID and name separated by a colon. The resulting
20 lines matched LastTestsFailed.log byte for byte.

Run `4b98442636794c03a0d6876aecd77acf` completed with one request,
1,500 input, 234 output and 0 cached tokens. First token took 31,228 ms
and the request took 70,299 ms. All 20 ID/name pairs in the stored answer
matched the failed sections of the full log. After reloading Edge, the
20 visible lines also matched LastTestsFailed.log in order after replacing
the whitespace separator with a colon. Neither follow-up executed a tool.
The workspace still had one operation and the original tracked-file digest.
This verifies an explicit English request about saved results on macOS.
The benchmark failures and the earlier rejected turn remain recorded.

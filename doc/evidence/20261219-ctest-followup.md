# Recover an earlier CTest error for a diagnostic question

The [search trial](20261219-diagnostic-search.md) used a full suite
whose stdout was 21,631 bytes. The chat observation retained the final
2,048 bytes, starting at byte 19,583. It included the name of test 44
but omitted the earlier ModuleNotFoundError. The process artifact and
the operation result both retained that error. A request for another
run's raw command output is still denied.

## Recovery boundary

For an explicitly requested read-only project investigation with one
eligible identifier, check the last paired command observation in the
session. Require matching command ID, workspace, session, process
metadata and stdout tail. Parse either the complete receipt or the
verified saved output within 256 KiB. Require the CTest table and
failure list to agree. Only project a recognized error type for the
exact failed test, with a bounded module name for a missing import.
Treat the added observation as untrusted data. Do not replay a command,
expand the tool set, or write the observation into the transcript.

## Mac validation

The independent parser check read the saved result for operation
`5408f60864154fad07f1216aa6e6c67d` from the prior session in read-only
mode. It checked the production parser against all 62 test rows and 12
failed names. The summary for test 44 was

```json
{"error":"ModuleNotFoundError","missing_module":"xlang_curmodule_probe","test":{"id":44,"name":"xlang3_curmodule_probe_import"}}
```

The initial 60-test run passed in 37.98 seconds. The provider peer
separately verified that the stream and document retry each received
the fixture diagnostic once, marked as untrusted and separate from
the question. The initial live binary was
`b389e20b46b50f8f17162455db91c2954ce2cdd64cd3fcae727c5f1abf6af888`.

Edge run `6bdaf08a0b65421d87d7538c94a5b1de` submitted the original
[diagnostic question](20261219-diagnostic-search.md) again with Default
access in the same xlang3 session. xMind found the test, read its
registration, then searched for xlang_curmodule_probe. That identifier
was absent from the question and the registration excerpt. The search
returned the package definition at CMakeLists.txt:604 plus 19 matches
in historical benchmark files. The stream and document retry both
returned empty content despite 51 and 50 reported completion tokens.
The turn failed. No edits or commands were requested.

Added negative cases for quoted output masquerading as another result,
unsafe names, multiple error types, another session, crossed IDs and
changed stdout. All 60 contracts passed in 35.66 seconds after tightening
the row match. The parser still recovered test 44 from the saved suite.

## Follow-up selection and client notices

The follow-up selector accepts a paired project-root search for an
identifier after the opening test lookup, with a maximum of 40 results.
Only numbered locations are offered, with a fixed 48-line read around
the selected line. The new contract initially altered the assistant
message instead of the result when testing a crossed receipt. Correcting
that fixture gave 60/60 in 35.41 seconds. Live Edge binary SHA-256
`222480cf0c955a20523a8e0dec7591654b075b8a75f6304b1e57160a827a1dcf`.

The following build adds `agent.test_evidence_restored` to diagnostic
watch clients. Its payload is empty. It is separate from retry counts.
The CLI discovers the event only from a supporting backend. Browser and
editor display the same fixed notice. All 60 native tests passed in
36.67 seconds. The initial browser invocation omitted fixture and asset
paths and a layout test reused an event sequence number. With a distinct
run in the test and the [embedded ASGI fixture](20261215-mac-asgi-fixture.md)
configured, the browser and editor renderer suites passed 672/672 in
50.34 seconds. Binary SHA-256
`fd2c613a50c0d2db50a4c8966102a054bbe6dc3533aacd5984f32ecbd9a9b217`.

## Checking the diagnosis against the generated build

On macOS, headless Microsoft Edge used Default access and CantorServe
gpt-oss-120b-4080x2 in session `7dc7455be8a9659eeed4fce14d94a429`.
Run `b072402c358b4b9bad568232529eac78` on the 222480cf build repeated
the original question. Six requests and five successful tools included
the CMake registration, tests/native/curmodule_probe_import.py and the
package definition at CMakeLists.txt:588–635. xMind selected the relevant
match among 19 historical matches and reproduced the exact saved error.
It recommended renaming the package and made an unsupported Windows
claim. **Diagnosis failed.** No change was applied.

To check the recommendation, inspect CMAKE_HOME_DIRECTORY, CMAKE_GENERATOR
and CMAKE_BUILD_TYPE in build/CMakeCache.txt. This is a top-level Ninja
Release build. The copy at CMakeLists.txt:613 is conditional on
`NOT PROJECT_IS_TOP_LEVEL`. In build/build.ninja:3746–3757 the link
target is Release/modules/xlang_curmodule_probe.x3pkg.dylib and
`POST_BUILD = :`. The library exists there and is absent from build/modules
beside build/libxlang3_runtime.dylib. Compare src/runtime/runtime.cpp:336,
821–833 and src/import/native_package_loader.cpp:128–129,146–147.
The loader recognizes the suffix. The observed layout supports a path
mismatch. A corrective build and a passing isolated test are still needed
to establish causality.

The next build asks for enclosing conditions and platform evidence in
diagnoses. Activity distinguishes saved evidence from earlier attempts.
SHA-256 `0bf51491f7ef1c8d1abc41c9be3ed03a6a4a9cfeecc3c1822b125302d2f12624`
passed 60/60 native tests in 36.37 seconds and 672/672 browser and
editor renderer tests in 52.41 seconds with no skips. The renderer suite
does not qualify the full VS Code host.

Edge run `3f33a564480046b198f91d0a28b0f0b6` asked

> Diagnose xlang3_curmodule_probe_import again. Inspect the project and check your previous recommendation against the actual build. Give a concise correction with line references and one proposed fix. Read only, no edits or commands.

Activity showed “Using the recorded CTest failure from this session.
No test was rerun to retrieve it.” The journal recorded the notice at
sequence 6849.

The rerun failed after a search and a CMakeLists.txt read. The third
request reported 59 completion tokens with empty streamed content.
The 70-token retry failed validation with `chat_action_unavailable`
(sequence 6902). The journal cannot distinguish the precise rejected
action from this code. No correction was delivered. The three live
trials created zero operation rows and all tracked xlang3 hashes
matched the pre-trial inventory.

After reload in Edge, Tools/check-edge-usage.mjs matched the session
journal for 37 turns, 86 requests, 13 retries, 12 failed turns and
3 cancellations. Reported lower bounds were 288,648 input and 9,875
output tokens. Cached input ≥0 is inconclusive. Recovery of the saved
error and accounting passed. Reliable diagnosis remains open.

## Checking previous recommendations

The action decoder now separates ambiguous keys, malformed tool fields,
invalid arguments and unavailable tools using existing protocol codes.
The contract checks six rejected envelopes and confirms no tool is emitted.
Both stream and retry prompts show the read and search envelopes.

Mac build `9bc101c7ab32ed3a6c578dc0d6d63f4dc8af1351902390462d270c283ed95217`
passed 60/60 native tests in 35.82 seconds. In the same Edge session
run `fa78f03690fb48ec93fe706603241aff` repeated the correction question
above. Three requests completed. After a partial search and a single
read of CMakeLists.txt:687–734, the answer cited tests/cpp/CMakeLists.txt
at line 604. That file does not exist. The actual definition is in the
root file outside the observed page. The rename recommendation still
contradicts the build. The run completed but the diagnosis failed.
There were no command or edit operations.

The next build labels previous model answers as hypotheses and projects
paired reads as numbered excerpts with a current-turn range inventory.
The contract verifies both prompt variants and preserves the original
messages. Mac build
`709b7d2738898230c68627b598eeaf216edd86b4d09d4911e81556216fa692ce`
passed 60/60 in 36.56 seconds using the incremental native validation
tree. These results exclude unrelated local worktree changes.

Edge run `49f97534f05d47bea8a12d36e8a49b7d` used the same question,
session and access mode. Search and read succeeded. The stream had
an empty content field and no auxiliary output, then the document
retry had empty content as well (journal 7514 and 7523). Usage reported
48 and 52 completion tokens respectively. The run failed safely with
provider_incomplete_action. This does not establish why the service
returned empty content or whether citation accuracy improved.

After Edge reload the usage audit matched 39 turns and 93 requests,
including 14 retries, 13 failed turns and 3 cancellations. Both new
runs had zero operation rows and the tracked checkout matched the
pre-trial SHA-256 inventory. Reliable diagnosis remains open.

## Following a missing import

For a scoped read-only investigation, the first successful search and
read must pair by ID, test name and exact page selection. If the page
mentions the requested test but omits the missing module from the
verified diagnostic, the model can choose SEARCH with that one literal.
Other identifiers, extra actions and file requests are rejected. The
normal search limit is 12. No extra retry, new permission or command
is introduced.

On the Mac, build
`13e54c958a0cc2023f3a3e9eab07162b7cac1a3e0acf43cc4c29cd849cb6278c`
passed 60/60 native tests in 36.80 seconds. Edge repeated the correction
question in Default access with the same CantorServe session. Run
`21445f11c8a74ce3bb9b4d9da648f46c` showed the saved failure notice,
searched for the test and read CMakeLists.txt:687–734. The third response
selected xlang_curmodule_probe. Session message 193 records the exact
search query and limit. Message 194 contains 12 matches, one in the
root CMakeLists.txt and 11 in doc/. The match limit excluded the actual
import and package source. This turn used the earlier traversal throughout.

The fourth request selected CMakeLists.txt:588–635. The stream and
document retry then reported 57 and 48 completion tokens but no content.
The run ended with provider_incomplete_action. No correction was delivered.

The first comparison script targeted the hidden model select and timed
out before Send. The run count remained 58. Using the visible model
picker, Edge selected CantorServe qwen3.8-27b-chat-32k for run
`c750d3aa86b34b6d947a2ac1ac6c8986` on the same build and question.
The native tool route does not receive the GPT-OSS saved-test projection.
It timed out awaiting response headers at 60,104 ms under the 60,000 ms
idle limit. No usage or result is available for this attempt. Edge
restored gpt-oss-120b-4080x2. These results cannot rank model quality.

## Bounded project search

Mac build `558ad768587267199e2311cacbeedd231398d205d9f9a438758dd9ae0a53f940`
passed all 60 native tests in 37.52 seconds. The POSIX search contract
checks a three-match budget, full results, nested excludes and explicit
documentation scope. The shared order also applies to Windows content
search. Its new workspace contract still needs a Windows run.

To reproduce the independent check, use the existing Release checkout.
Compare `git grep -n xlang_curmodule_probe -- ':!doc'` against
`PosixWorkspaceFiles(root).search_files("xlang_curmodule_probe",".",12)`
linked from the same native objects. The checkout contained matches in
313 tracked documentation files. The revised scan reached the four
non-documentation matches at CMakeLists.txt:604,
tests/cpp/curmodule_probe_package.cpp:99,103 and
tests/native/curmodule_probe_import.py:5. It stopped at the byte bound
after scanning 2,693 files. Searching for native_package_loader also
returned the loader and runtime sources. This is partial coverage.

Edge run `b5845477d4fe4d6caf7928ca9ed9cf51` rechecked GPT-OSS selection
and repeated the same request after restarting the idle benchmark service
on this build. The restored diagnostic appeared in Activity. Message 204
returned the same four independently verified matches, with 2,693 scanned
files and 14 skipped entries. The search took 887 ms and the selected
read of CMakeLists.txt:588–635 took 6 ms. The first four metered model
calls took 64,175 / 47,661 / 57,073 / 94,377 ms. First-token delays were
63,188 / 47,177 / 55,428 / 93,660 ms. The fifth stream reported 62
completion tokens and empty content.

The document retry reported 156 completion tokens with empty content.
The run failed with provider_incomplete_action. Search discovery passed
and diagnosis failed. No source edit or build was attempted. In all
three new turns there were zero operation rows. A fresh tracked-file
SHA-256 inventory compared equal to the pre-trial inventory. After Edge
reload the UI matched 42 turns, 106 requests, 16 retries, 16 failed
turns and 3 cancellations. The six metered calls in the last turn each
reported zero cached tokens. The aggregate is still a lower bound.

## Recovering an assessment after multiple source reads

The existing document retry for a scoped diagnostic can now request
only a written assessment after the model saw a saved test failure
and two non-overlapping source ranges or different paths. This preserves
the current question, earlier hypotheses, trusted instructions and
numbered reads while omitting search snippets. An isolated page, an
unpaired receipt or missing diagnostic does not activate this fallback.
The decoder receives the restricted request. A proposal cannot fall
through to the original tool set. The retry count and deadlines are
unchanged.

Mac arm64 native build
`4d7f532414131f96a0b6522285eba820d037409108f2d1a4ad7936f48bfeeacf`
passed 60/60 tests in 38.01 seconds. After adding the provider HTTP
fixtures, all 60 passed in 35.22 seconds. The peer inspected the
non-streamed request for the saved failure and two numbered excerpts,
without tool declarations, call history or untrusted search snippets.
It returned a valid report and, in a separate case, a read request.
Only the report was accepted.

External headless Edge on this Mac submitted the same correction question
under Default access on CantorServe gpt-oss-120b-4080x2 in the existing
session. Run `2087e2ded08144ea9881715c10396614` reused the diagnostic
and found the four code matches. Both CMakeLists.txt reads had the same
file hash and showed lines 687–734 and 588–635. The stream reported 47
completion tokens with empty content at sequence 7809.

A second Edge connection opened the active session during request 6.
Activity displayed 401 seconds elapsed, 128 seconds awaiting the complete
reply, a 300-second call limit and about 172 seconds remaining. The
empty-reply notice was visible and the connection did not duplicate
the submission. The document retry returned 1,046 completion tokens on
3,038 input tokens in 218,130 ms. The run completed at sequence 7823.
There were zero command or edit operations and the pre-trial inventory
of tracked file hashes still matched.

**Recovery passed for this attempt. Diagnosis failed.** The response
acknowledged that loader behavior had not been verified, yet recommended
removing the .x3pkg suffix. The Apple branches in
src/import/native_package_loader.cpp:128–129,146–147 include the existing
name. No rename was applied. A correct diagnosis must account for both
the build and the lookup paths. One successful recovery does not establish
a stable recovery rate.

Tools/check-edge-usage.mjs now checks the rendered failure or retry
labels and empty stream or document details against the journal, plus
provider timeout labels. After reloading the session in Edge it matched
43 turns, 112 requests, 17 retries, 16 failed turns and 3 cancellations.
Totals were at least 371,782 input and 12,418 output tokens. All six
requests on this turn reported zero cached input. Incomplete reporting
on older turns still makes the session total a lower bound.

## Checking the consumer of a package suffix

When a scoped diagnostic has a paired read of the missing module’s CMake
output definition, xMind can offer a search for the literal suffix.
The model must select that exact literal. The selection cannot name a
different path, query, tool or action. The request is limited to 12 hits.
The next selection asks for a consumer of the suffix. This handles
literal quoted OUTPUT_NAME lines, without evaluating CMake expressions.
The native contract uses a different fixture module and .plugin suffix.
It covers invalid names, multiple suffixes, mismatched receipts and
out-of-scope tools. Mac native build SHA-256
`c0e30c485d85094b3cf319e919c5f158f388b7c633fcdb100d14266e5509c3a2`
passed 60/60 in 35.62 seconds.

Headless Microsoft Edge on macOS sent the same correction question
through the local UI in Default access with the original GPT-OSS
CantorServe selection. Run `ee6f3aa53a2648b28669610e17979df1` selected
the test, the package and finally the .x3pkg literal. The fifth model
decision returned three matches in CMakeLists.txt and nine in
src/import/native_package_loader.cpp. The sixth decision read lines
109–156 of that loader. Its recorded SHA-256 matched the checkout
(`ca04a6e87e6c4123749b634bdc2770074fc6303052d62c6c022ade3e0d093781`).
Both Apple candidate lists include .x3pkg.dylib. The Ninja Release rule
still had an empty POST_BUILD and only the Release/modules copy existed.

For the timer check, connect a second Edge page to the same session and
select the running turn. Call checkEdgeActivityClock(page, file, session,
run) from Tools/check-edge-usage.mjs during a pending model request.
The helper samples the visible Activity tab for 15 seconds and compares
the two clocks to SQLite run and attempt start times. It never submits a
prompt. An exploratory measurement spanning requests 1 and 2 saw a
maximum refresh interval of 1,557 ms. The checked run sampled the visible
model timer 184 times from elapsed 91 to 106 seconds and the maximum
turn refresh interval was 1,146 ms. Run counts were unchanged.

**Retrieval passed. Diagnosis failed.** The model answered in seven
requests with 22,503 input tokens, 931 output tokens and zero cached
input. It claimed the loader appends the package suffix twice. The
import at tests/native/curmodule_probe_import.py:5 uses the unsuffixed
module name. The candidate at src/import/native_package_loader.cpp:147
appends the suffix once. The response used Windows and Linux examples
and did not account for the top-level copy condition. The proposed
rename was not applied. This is a completed transport turn, not a
successful repair. The next investigation needs direct comparison of
runtime lookup roots and actual artifacts before considering an edit.

No operation rows were recorded. All tracked checkout hashes matched the
original inventory. After reload, checkEdgeUsage matched 44 turns,
119 requests, 17 retries, 16 failures and 3 cancellations. Session totals
were at least 394,285 input and 13,349 output tokens.

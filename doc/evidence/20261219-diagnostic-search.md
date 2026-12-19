# Diagnostic search from a failing test name

Mac arm64, local Microsoft Edge headless, Default access, CantorServe
gpt-oss-120b-4080x2. Continued the [same xlang3 session](20261219-scoped-repair.md)
after the full Release run. Kept the checkout and submitted this text via Send.

> Investigate why xlang3_curmodule_probe_import failed in the last build on this Mac. Inspect the project and give me the root cause with file references and a proposed fix. Read only, no edits or commands.

Run `46717a05b481475bb06d1e84b7e60a57` failed. The stream and document
retry both returned HTTP 200 with empty content. The two usage records
reported 2,938 and 2,876 input, 45 and 48 output, both zero cached.
Neither attempt supplied a usable action. No command or edit occurred.

## Independent checks

* Test 44 of the [preserved suite](20261219-scoped-repair.md#complete-release-suite)
  failed at tests/native/curmodule_probe_import.py line 5 importing
  xlang_curmodule_probe. It ran build/xlang3 in build.
* CMakeLists.txt lines 600–618 set the package output directory to
  `$<CONFIG>/modules` under the binary directory. The post-build copy
  to the executable's modules directory runs only for a subproject.
  The compiled dylib exists under build/Release/modules and was absent
  from build/modules. Lines 702–704 register the CLI test.
* src/runtime/runtime.cpp lines 330–338 and 821–833 add modules relative
  to the runtime library. libxlang3_runtime.dylib is directly in build.
  src/import/native_package_loader.cpp recognizes .x3pkg.dylib on Mac.
  These observations support a layout mismatch. A corrective build and
  focused rerun would be needed to prove causality.

## Contract

The original wire example surfaced README.md despite the unknown path.
For read-only diagnosis the revised guidance uses a search when offered
and within scope. No extra tool is granted. The requested-source contract
checks both first call and retry with and without search. The initial
fixture failed at the example prefix. After the change all 60 native
tests passed in 37.87 seconds via CTest with three jobs. Runtime SHA-256
`66bb68d4f16642f9bbb1eabb0785bbe8fa76975b9a65c40b60a82ebcbd340ed3`.

## Retry experiment

Run `846bb8473e2d4d9b88bbb6a226b675ef` on that binary also failed with
two empty responses, 3,049 / 45 and 3,002 / 44 input / output, zero
cached. Changing the hint alone did not recover the request.

For the next trial, the document retry offered a bounded literal search
only for a read-only request with explicit project inspection and eligible
identifiers. The normal workspace tool is still responsible for file
policy and logging. The decoder requires an exact offered term, a
completed response and no competing call. Contract tests rejected
extra actions, unlisted identifiers, missing search capability and
mixed edit permissions. Native suite passed 60/60 in 37.49 seconds.
Binary `1eac2b1c49e0ffd2bcc61e10b57caf5f84d9bd1200c4a3cb30073ecea76310cb`.

Run `f6e2062de10b4d0da2b89496a541340f` had an empty opening response.
The focused retry selected the requested identifier. Operation
`725fe5b06c88a4beefd486e5bc51ac6a` scanned 1,273 files in 716 ms
and matched CMakeLists.txt line 703. The byte limit truncated search,
so uniqueness is unknown. Both subsequent responses were empty. The
turn failed with no command or edit.

## Reading the context of a hit

The next build offers diagnostic discovery on the opening request and
lets the model choose a numbered match after a paired search receipt.
The model sees location metadata for this selection. It cannot replace
the path or extend the read range. Requested-source tests exercise a
different identifier, crossed receipts, path traversal and extra actions.
An initial fixture variable shadowed an existing test object and prevented
compilation. After renaming it all 60 tests passed in 35.89 seconds.
Binary `67002e2a8c3e4e382b60ad4239dfe61f3c553ff4c9ddb58a78dcc3bb273643c1`.

Run `0d76d2b2cd234994af402b8aed568789` selected the term and hit
on the first attempt. Search `3fffc81d7c9a72a8ac608297ddf9d6c1` was
partial. Read `22f1b115b3ebdea675afb8b9949c4d16` returned 48 lines
starting at CMakeLists.txt:687. The following stream and document retry
were both empty. This failed run established navigation only. After
reload the Edge usage checker matched 31 turns and 58 requests,
including eight failed turns and three cancellations.

## Reviewing evidence

The next change supports camelCase and question marks, constrains
project scope, and passes a numbered excerpt with the original question
after the matched read. The native suite passed 60/60 in 36.13 seconds.
Runtime `74d6c948abdfc362692c00ce44fdf67b02a0526662ddda6ebda5e9824f99ca7f`.

Run `a38dc760c6bf46c7bcace8d3a371a023` searched and read the same
registration without a retry. It correctly cited lines 702–705 and
distinguished test configuration from proof of the failure. It then
printed a Markdown proposal for the test script with offset 0 and limit
2,000. This did not execute. The journal recorded the turn as completed
but the diagnosis was incomplete. Edge usage reconciled for 32 turns
and 61 requests. The tracked inventory still matched the post-edit
baseline. No command or edit operations occurred in these five runs.

## Rejecting a mixed Markdown proposal

The next revision rejects that read-only reply shape as an incomplete
action and clarifies the distinction between requesting another page
and reporting findings. Native contract tests reject the Markdown sample
without executing it and accept a fresh canonical read. All 60 native
tests passed in 36.07 seconds. Runtime SHA-256
`32f899735b8ec321e8f14fbec6397e5f5e8088b70f849ad5913d277d85d61a7c`.

Run `170dc106bdd44df287cf902033ab43fa` searched, read the registration,
and then selected the correct test script without being told the path.
Operation `935a16a055b5a59e55adc6b895e19db3` was rejected for offset
zero. The model removed that field on the following attempt. Operation
`5e7452096d9c4281c1d5a01a018b580a` read the actual script. That
recovery occurred with the generic invalid-arguments feedback.

The subsequent build supplies fixed, field-specific hints for invalid
read ranges without echoing submitted data. Existing bounds are unchanged.
Tests include zero, negative, noninteger and overflowing arguments and a
check that a private path is absent from the hint. The 60 native tests
passed in 35.89 seconds. SHA-256
`286dca7453af7e0dda02574dac3626a500feea2d18c9b74b4d0f294ff664aff5`.

Both follow-up replies after reading the script were empty, so the
sixth trial failed. Edge matched 33 turns, 67 requests, ten retries,
nine failed turns and three cancellations. The first six trials left
the tracked hashes unchanged and created no edit or command operations.

## Later observations

After the search and selected page, the model now receives numbered
evidence on later successful reads in the same turn, including after a
rejected range. Tests check the initial and retry payloads and exclude
crossed tool IDs. All 60 native tests passed in 35.75 seconds on binary
`74c4ece098d76f43731a34180bad1bff524449f0c7224a3b232ef7d164e42bbc`.

Edge run `8d23f46b464c49bf9aba662afc278def` on this binary found the
registration and read its page. The next stream and document responses
contained no usable text despite 102 and 43 reported output tokens.
The run failed with `provider_incomplete_action` before reading the script.
The later-page change has contract coverage only. The client evidence
does not establish where the response content was lost.

After a fresh Edge reload the checker matched 34 turns, 71 requests,
11 retries, 10 failed turns and three cancellations. Lower bounds were
245,323 input, 7,917 output and zero cached input. No command or edit
operations appeared across the seven trials. The tracked-file hashes
still matched the baseline. None of the seven trials established a
complete autonomous diagnosis. The seventh attempt ended at 20:01 UTC.

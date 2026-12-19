# Checking a saved change before continuing

Use the [existing Mac benchmark and runpack session](20261217-runlen.md)
with CantorServe gpt-oss-120b-4080x2, Default permissions and headless
Microsoft Edge 159.0.4402.72. Keep the original files and failed turns.
Use the [same browser environment](20261219-edge-replayed-wait.md)
and the isolated [native build](20261219-cpp-behavior.md).

## Failure reports

After loading the matching chat.js, choose Activity → Run details in
Edge. Reopen these saved failures and check the recorded action list.

| Run | Expected and observed |
| --- | --- |
| `47911214e5294c4f94232182975ec36b` | Saved digitroot.cpp without a later command exit |
| `2062e3f888674706b1f114b82733dd53` | Saved peakgap.cpp and a compiler exited 0 without a later command exit |
| `af355b00f2e948aaa136e7559532b998` | Saved runpack.cpp without a later command exit |

Only the last was the current failed turn of its conversation. With the
composer empty choose Draft follow-up, check the warning, clear the
unsent draft and restore the latest successful digitroot run. No POST
to runs, inbox or operations occurred during inspection. No failure
panel remained on that successful run. The compiler label uses the
reviewed executable basename. It cannot prove what was built or tested.

The new renderer test failed before the change. Run
`node --test views/browser/tests/*.test.cjs extensions/vscode/tests/*.test.js`
with the linked environment. 1,180 passed without skips in 20.66 s.

## Resuming the interrupted run

Select session `025d0493695bb948605fcc70c40fc2b5` and use Draft follow-up.
Review the prefilled task and send it once without editing. Run
`7b93f28f57044f95be577ea6439f0dca` on the prior native build began with
a creation instead of a workspace check. Reviewed and approved the
new file runpack_test.cpp containing four valid-input assertions.
Its SHA-256 was `57713bafca97b4eb2dc87497a3ec14ee40786b1677a6b3a545fd5a03d4c1da79`.
The existing Makefile creation was rejected at 133262. No command
ran. Empty stream and document responses ended the turn at 133286.
After reload the failed run and saved edit were present.

Restart the idle host with native SHA-256
`3d578af78f1d3c020614faf7b9362a65e2dea5d1f563589e9932f849f371c4ab`.
Draft follow-up again. Verify the original task occurs just once and
the new notice describes the latest attempt. Send the unchanged draft
once. Run `8def2f6a702a411dbe4acae06f5297bf` started at 133287.
This build limited the tool offer to read-only workspace tools. It
passed 58 native tests in 92.30 s. On the live recovery prompt the
stream and fallback returned no text, with 30 and 23 output tokens.
The run failed at 133310 without any tool effect. A restricted offer
alone could not obtain a workspace check.

For an unchanged follow-up, resolve earlier root filenames from prior
edit and creation proposals for the same task, including a rejected
creation. Under the existing list_files permission, inspect the root
and give the provider only matching visible file names. Never infer
absence from the filtered listing. If nothing matches, only offer
inspection tools until a fresh result arrives. The lookup grants no
additional read, command or edit permissions.

## Recheck after restart

The final native build
`a17f8582a80a56b8192d740a3a5e10d87651635f7f5a867d7864e88471aa98a2`
passed 58 tests in 92.34 s. After the idle restart choose Edit prompt
on the last failed turn, verify the same recovery text and send once.
Run `d664e4bfe2e74da796278f1fd3509f3b` recorded list_files on the
workspace root at 133313–133314 before the first request at 133316.
Edge Activity displayed the completed listing while waiting for output.
The stream and document returned empty content despite 69 and 75
output tokens respectively. Run failed at 133336 and remained failed
after reload. The last two runs together had zero operation rows.
The stage ordering passed. Autonomous recovery failed.

The tracked diff and the status inventory outside runpack matched the
baseline. The original source hash still matched the earlier session,
the added tests matched the approved proposal and Makefile was unchanged
across the backend updates. Review the two generated sources, then from
the existing benchmark workspace run the following with the same
absolute scratch path d and repository path root.

```sh
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic runpack.cpp -o "$d/independent460"
node "$root/doc/evidence/20261217-runlen-check.mjs" "$d/independent460" --invalid
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic -Dmain=runpack_cli_main -c runpack.cpp -o "$d/independent460.o"
clang++ -std=c++17 -Wall -Wextra -Werror -pedantic runpack_test.cpp "$d/independent460.o" -o "$d/tests460"
"$d/tests460"
"$d/independent460" AAABBCA
```

The independent checker passed 61 valid and 16 invalid cases. The
standalone test program passed four valid-input assertions. Renaming
the CLI entry point in the independent object was necessary because
both generated files define main. The example printed 3A2B1C1A. These
external checks do not count as xMind producing automated invalid-input
tests, building, running or demonstrating the program.

## Recovering a source and test across interrupted turns

Repeat Edit prompt and Send once per build, leaving the prompt unchanged.
Keep the prior failed runs. The first regression fixture failed when the
most recent save hid the earlier source. Repeated identical follow-ups
now include proposals back to the original task. Stop on a different
user request. A second issue was filtering the display page instead of
the native listing. In this workspace the two runpack files sorted after
the first 64 entries. A fixture now places them after 80 unrelated files.

| Run | Mac result |
| --- | --- |
| `71ffbcc195934479be63eeca24c130fe` | Model received 3,836 input tokens. Both replies empty. No commands. |
| `e19cac8114b048a284b8e8bb0cf1baf4` | After filtering before the display cap, a read menu reduced first input to 1,745 tokens. Both replies still empty. |

Replaced the read selection prompt with ordinary workspace reads only
for a unique named source and matching test, both seen in the listing
and backed by successful same-task saves. Unrelated, skipped, failed,
cross-folder, incomplete and mismatched results cannot establish a pair.
The read limit is 60 lines per file. File presence alone does not establish
its current contents. The provider copy can omit superseded proposals
and consecutive duplicate prompts while retaining their receipts.
Run the requested-source contract for both transport formats, including
a mismatched fresh read, and verify the original request remains intact.

On binary `b8b07176c11fb51dde676a99fe8c6dd39bf15b27f4ad87de21865c1f4c9d6963`
run `4c0c85890ab442e086e0f36e7208db9e` listed the root at 133392,
read 17 lines of runpack_test.cpp at 133394 and 39 lines of runpack.cpp
at 133396. The first model request started afterward. The suite passed
58/58 in 92.24 s. The added projection assertions also passed separately.

The first request returned empty text. The fallback returned 776 tokens
but failed validation with trailing_content at 133416. No action from
that response ran. After reload Edge showed the failure. Asking for a
single build proposal after a complete source pair in
`c7ccc9b11f5d4e02aa74f804bcafb06b` reduced the first prompt to 2,486
tokens but both replies were empty (189 and 237 output tokens). The
second suite passed 58/58 in 93.01 s.

For the next attempt, consolidate the matching list and two fresh
reads into a single untrusted data block followed by the original task
on the provider copy. Keep the distinct Activity and journal receipts.
Require matching call IDs, read scope, complete source and a request to
build and test for this command prompt. The contract checks both pages,
the task, the two transports and a user veto.

## False completion from an unsupported command

Run `0727827bf4ab415682ebba0d73973f86` on the consolidated wire format
returned 1,346 output tokens for 2,271 input. It stored a bare JSON
object with a cmd array as the final answer at 133567. This was a shell
patch proposal. The run appeared completed after reload at 133568.
There were zero operations and no patch ran. Keep that record intact.
It is a failed benchmark regardless of its historical completion state.

Adding bare cmd arrays to the malformed RUN regression table failed
the provider contract before the decoder change. The corrected decoder
rejects an unsupported command envelope when run_command is offered.
It never extracts shell text or arguments for execution. Answer-only
data and records with descriptive fields have separate tests. A local
decoder-only replay of the recorded content at 133567 returned the
command_envelope diagnostic, zero tool calls and one allowed correction.
The journal retains the original. A later recovery with fresh source
replaces such an assistant message on the model wire only. Both UI
renderers show the reason without the rejected text. The browser and
extension suite passed 1,180/1,180 with the linked environment.

## A proposed file is not a completed build

Edge run `fdb8cb157147459f9ae1f943b38cb8dd` listed the workspace and
read both files before calling CantorServe. Event 133647 returned a
JSON object containing path, line_start, line_end and content. Event
133648 recorded completion without a write, build or test. There are
zero operations for the run. The source, test, Makefile and unrelated
workspace diff hashes were unchanged. Preserve this failed benchmark.

The raw file regression in native_chat_provider_contract failed before
the fix. During interrupted-turn recovery with edit_file offered, xMind
now rejects bare path and content or old_text and new_text proposals.
An ordinary request for JSON still returns the file object as data.
Replay the content of 133567 and 133647 separately through decode_action
using the recovery prefix and run_command and edit_file offered. Check
the exception diagnostic, empty tool list and ActionRetry budget without
a dispatcher. Observed command_envelope and edit_file_object respectively,
zero calls and one correction each. No live completion is inferred.

The isolated Mac build with SHA-256
`22b1d7cbb305de831e1dc1b0c912f86ca3d468479f4e2f8743f09c9a849bf2dc`
passed 58/58 native tests in 92.75 s. Browser and VS Code suites
passed 1,180/1,180 with zero skips. After the idle restart the local
UI returned HTTP 200. These checks do not qualify the whole working tree.

## Recovery with repeated attempts and a bare command list

On build `22b1d7cb`, use the same unmodified recovery prompt from
message 9443 in session `025d0493695bb948605fcc70c40fc2b5`. Send once
from Edge in Default mode. Run `4be98a8492a64fb5a6421649ee25bb7f`
recorded a listing and two reads before the first model call. At 118 s
Activity still displayed the first-token countdown and provider signal.
At 142 s event 133729 returned a bare JSON list joining three commands
with &&. The provider reported 3,476 input, 438 output and zero cached
tokens. The UI showed completed after reload. Count operations by run
ID in the journal to reproduce the zero count. Both runpack source
hashes and the tracked workspace diff were unchanged. This is another
false completion.

Two native_requested_source_contract regressions failed before their
respective changes. First, identical recovery prompts on either side
of unexecuted proposals survived in the request. Second, an unsupported
JSON command list was accepted as a final answer. Rerun that contract
to check the generated recovery prefix, changed user instructions,
refusal and tool boundaries, a normal JSON request and the correction
budget. Both web and editor renderers now describe an unsupported JSON
command format without exposing the payload.

For decoder replay, feed the content strings from events 133567,
133647 and 133729 to decode_action separately with edit_file and
run_command offered and the interrupted build-and-test request. All
three yielded zero calls and one correction. For history replay, take
the role and content of messages 9448 through 9459 in sequence, append
a fresh copy of 9458 with the background prefix, and append fixture
observations for the partial listing and two complete source reads.
compact_recovery_history retained one request plus the observations.
This was an isolated projection test. It did not alter the journal.

Build `c422a327253793b3eee070bd6c1ce272033f9d52a30615c1a2a3f256f1217460`
passed 58/58 isolated native tests in 92.76 seconds and all 1,180
browser and VS Code tests with zero skips. Restarted the idle Mac
service and confirmed the local UI returned 200.

## Correcting the first proposal after an empty stream

On `c422a327` repeat the prompt, model, Default permissions and Edge
workflow above. Run `59d1569da22e4a5c90e19c38e84af547` sent once.
The input count fell from 3,476 to 2,296 on the initial request.
Provider usage event 133746 reported 53 output tokens and 133747
recorded empty text. Activity showed the document retry. Event 133756
rejected malformed command arguments. No operation was created. After
reload the UI correctly displayed Failed, 2 requests, 4,598 input,
95 output, zero cache, 4,693 total and 1m 30.2s. This surfaced the
failure accurately but left the work unfinished.

Before the next change native_chat_provider_contract failed with
"Expected one authorized correction after empty stream". Exercise the
/empty-then-command synthetic route with native_chat_provider_contract.
It sends an empty stream, a malformed document and a new valid streaming
proposal. Expect usage on all three requests, one invalid diagnostic,
one empty diagnostic, no rejected arguments replayed, one completed
proposal and no additional fallback. The peer checks proposal decoding
only. It does not execute anything. Cancellation, absent command tool,
answer-only mode, a pending file and a restricted recovery read all
suppress this extra correction.

Mac build `28ed48d8c10b2c69c8e4a87e4331187e8e3e6492f7ece7f5a2878fc29122a5ff`
passed the focused wire test and 58/58 isolated native tests in 92.21 s.
Restarted the idle service and checked HTTP 200 on /ui/.

### Live retest on 28ed48d8

Using the same prompt in Edge, run `facb00f7ad664adf95e0a86a42353bf9`
hit the opposite order. The stream rejected invalid command arguments
at 133779. The correction stream was empty at 133791 and the document
fallback was empty at 133800. The UI showed request 3 and retained
Failed after reload at 133802. Journal usage was 2,305/41, 3,395/49
and 3,361/49 input/output tokens with zero cached input. The run recorded
no operations. Source, test and tracked diff hashes matched the baseline.
The live run therefore tests the existing reverse order. Only the
synthetic peer demonstrated the new empty-first correction. The C++
benchmark remains open. Further investigation should distinguish invalid
JSON from wrong argument types without retaining rejected command text.

## Command format diagnostics

The command correction originally supplied the same instruction for
malformed JSON, a missing or oversized list, and a list containing
non-string values. The added native_chat_provider_contract cases
failed with "Missing safe reason for command correction". Run this
contract with native_requested_source_contract to check the fixed
diagnostic shapes, bounded correction, preservation of source reads
and original task, and the absence of rejected arguments in the
correction. The focused compiler correction offers one ACTION example
and keeps the command restrictions in the system message. It does
not turn a rejected argument list into a command. The browser and VS
Code suites passed 1,180 tests with zero skips including the new
command_json and command_list notices.

The isolated Mac build
`c06ddab8f71e721167b0de827efb417639ae6e102d871786c7fbeea0178d2f58`
passed 58/58 native tests in 91.95 seconds. After the idle restart,
send message 9443 once in the same Edge session. Run
`9fff36138dbd4d25ba142251b6efc0ce` used Default permissions and the same
CantorServe model. Activity displayed the invalid JSON notice and
a pending correction matching event 133823. The second request used
2,343 input tokens and 903 output tokens. The final event 133913
reported chat_action_field_ambiguous. After reload, Edge retained
the unknown or ambiguous field diagnostic. The journal had no
operations and the two C++ source hashes and tracked diff were unchanged.
The corrected format did not deliver a usable proposal.

## Withholding unvalidated JSON lists

The synthetic /array-draft route splits a JSON array over four stream
chunks, including separate whitespace and opening bracket. Before this
fix native_chat_provider_contract failed with "Rejected array draft
reached the event stream". The provider could emit command text to
model.text before the recovery decoder rejected the array. The stream
and decoder now share the same build-recovery predicate. The focused
wire test verified pending progress without rejected text and delivery
of the identical array exactly once for an ordinary JSON question.
Historical records remain intact.

Build `5a2c44ced971383981d68396b550fc4d167f739c355bc171d727f3947fcf1d99`
passed 58/58 native tests in 92.04 s. After the idle restart, the
server returned 200 on /ui/.

## A normal follow-up after repeated recovery

Use the same Edge session, workspace, provider, model and permissions.
Prefix the original request in 9443 with "Continue with runpack.cpp and
runpack_test.cpp. Preserve existing work." Remove the interrupted-turn
wrapper. On build 5a2c44ce, run `2579f97b9ba2493ea7a0159832de4f6d`
returned empty text on both attempts. Usage was 4,618/42 and 4,377/45
input/output tokens. After reload Edge still showed a failed run.
The agent did not perform any operations.

Replay the role and content of messages 9448 through 9463 in sequence
with a system message containing "policy". After bound_action_history
the retained content totaled 11,737 bytes including ten identical
recovery prompts and three bare proposals. compact_previous_recovery
reduced this to 1,255 bytes with one recovery prompt, no bare proposals
and an unchanged final user message. These counts refer to the isolated
message slice, not serialized provider requests. The regression in
native_requested_source_contract also checks changed constraints,
refusals, developer messages, provider metadata and retried follow-ups.
The on-disk journal was not edited.

The isolated Mac build
`faf45270e1ec3c497bf447565f6f9d4499955f574a11a747022b685b87cae9f8`
passed 58/58 native tests in 92.59 s. After an idle restart submit
the same follow-up once in Edge. Messages 9463 and 9464 match.
Run `165ed82150a04eca9002014a484ca58a` used 1,980/31 and 1,739/34
input/output tokens with zero cached input. First-request input fell
57% from 4,618. Events 133950–133962 still show empty responses,
and Edge retained the failure after reload. There were no operations.
Source and test hashes and the tracked workspace diff were unchanged.
This run establishes a context reduction only. It does not identify
whether generation or serving caused the empty content.

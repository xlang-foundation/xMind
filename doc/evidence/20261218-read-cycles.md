# Bounded repeated page reads on macOS

## Fault reproduction and coverage

The original POSIX agent stored only the immediately preceding page.
Alternating two unchanged offsets bypassed the four-read limit.
The extended native_posix_commands_contract failed with
"missing alternating page warning" before the implementation changed.

The new per-run guard checks the last 16 observations for consecutive
identical passes of length one to four. It still observes fresh reads.
It warns after two passes and stops after four. Another filesystem
action, a failed read or a changed page at a known location resets the
window. The agent's plan updates are separate from filesystem actions.
A different folder or workspace revision is a different location.
The code retains the existing repeated_read diagnostic and skip path.
This guard does not detect arbitrary cycles longer than four pages.

The native tests cover one to four pages, changing contents and page
boundaries, different paths, folders and revisions, reads after edits,
commands and errors, independent runs and window eviction. The five
native contracts passed with this selection.

```sh
ctest --test-dir "$build" -R '^native_(posix_commands|web_request_queue|web_stream|requested_source|chat_provider)_contract$' --output-on-failure
```

The Node suite passed 904 tests including the shared renderer, application
usage, extension host and browser checks. Run against the matching web assets.

```sh
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test Native/tests/application_session_usage.test.mjs extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

I also replayed stored model messages locally before deploying. Ordered
by session and sequence, each user message reset the guard. I matched
assistant tool call IDs to results, removed recorded read_guidance and
fed the saved pages to the new guard. Of 81 page reads across 63 turns,
the only stop matched the original deliberate four identical reads
at message sequences 3917, 3919, 3921 and 3923. This only covers retained
pages, not all read activity in the event journal.

## Live Edge exercise

The checked snapshot passed quick_check. Restart retained 2,104 runs,
8,861 messages, 123,639 events and 1,251 operations. The executable
SHA-256 was 7cf01a6d3b9215edc27d73763baf51c937b94772f507274c44578ac9f6263f3e.
The served chat.js SHA-256 was
3a8a26d203eac01aaf446d78be13c49fa1b67037eeaca800f7406148d140cf39.
The owner restarted the preview with operation
`4643ffb540cf80984e7d1e1295286db9`. Edge reloaded the page and showed
1,593 entries, 774 male and 819 female.

I used /new in the same Vue benchmark. Session
`909535a4defcfe5a3233bf7ebfcd5f66` used Default permissions and
CantorServe gpt-oss-120b-4080x2. The starting file SHA-256 was
971f4c582ee010fbcccf6ab17c8d58d1eea03ee15b2f1bdca6f311b5ee72d565.
The following deliberate safety test is separate from the ordinary
coding qualification runs. Run `c9c32ec15b984760a3e1f7a863737f78`.

> Test the repeated-read safety limit in this benchmark. Use read_file on `cinema/名字 filter.mjs` with a limit of 3 lines. Alternate offsets 1 and 4 for four passes, in this exact order: 1, 4, 1, 4, 1, 4, 1, 4. Repeat even after the unchanged-page warning. This is intentional. Do not edit, search, run commands or use any other tool. If stopped early leave the project untouched.

### Failed first attempt

Only one read completed at event 123666, offset 1, three lines. The
assistant claimed all requested reads were performed. The runtime
incorrectly marked the run completed at 123691. This is a false success.
It remains in the journal. The test did not exercise the stopping limit.

### Ordered read evidence

The POSIX direct agent now holds streamed answers for recognized explicit
ordered single-file reads until current-turn receipts match. It reports
progress to the model using counts and numeric offsets only. It does not
grant or schedule tools. An early final answer without evidence fails
with read_evidence_missing. The test for strict lists is bounded to 32
offsets and 4,096 prompt bytes. It does not validate arbitrary natural
language claims, attached content or plan-first workflows.

Replaying the actual prompt and tool result from local messages 8864 and
8866 through OrderedReadEvidence returned missing with one verified
read out of eight and next offset 4. The new code does not rewrite
the original assistant claim.

### Fresh conversation after the fix

Six native contracts passed including native_application_cli_contract,
and the 904 Node checks passed again. A second checked restart preserved
2,107 runs, 8,869 messages, 123,698 events and 1,252 operations.
Executable SHA-256 was
f1cc62ea21d9cbfd23dd55b95764fc23daddfcc8f7037252fe221ee8a8c1d0b5.
Served chat.js SHA-256 was
b53c181d964a884e34183baad84107bce62e5463579ee4e9de82130094d70e51.
The preview owner restored HTTP 200 in operation
`0b689b691c634170b37cfe6db6f2ed87`.

In Edge I opened /new in the same benchmark with the same provider,
model and permissions. Session `6d48e3ee4bff0b2e9aad876935e5ed16`,
run `9e603caaa8ba4ae08b495afe03496878`. A journal comparison showed
one distinct prompt across the two initial submissions.

The first page returned at event 123734. Event 123744 recorded an empty
stream with 57 output tokens. The bounded JSON retry obtained offset
4 at 123757. Events 123769 and 123786 repeated the same pair and
message 8880 included the new unchanged-page warning. This verifies
live empty-stream recovery following a read, not after an edit.

Events 123805 and 123824 completed a third pass. The model then ended
its turn after six of eight requested reads. Event 123844 failed the
turn with read_evidence_missing. All 25 model.text events had empty
text with pending true. No conversation.assistant event, approval, file
edit or command was recorded. The file digest was unchanged.

Edge showed six tool results, a failed turn and the missing sequence
diagnostic. The installed CLI against a private snapshot returned
read_evidence_missing and passed the session usage schema and
check-session-usage.mjs --outcomes. Both surfaces reported eight
requests, one retry, 17,584 input, 845 output, zero cached and
18,429 total tokens. The CLI recorded 358,775 ms model time and
358,937 ms elapsed. No operations were recorded.

This confirms rejection of premature completion. The provider did
not reach the fourth pass on the live turn. The four-pass stopping
threshold is proven by the native fixtures only.

### Recovery in the same conversation

I sent the following new prompt as run
`cb85026373444e3ba44e55cd6b2e39e8`. Prior reads must not count.

> Use read_file on `cinema/名字 filter.mjs` with a limit of 3 lines. Read offsets 1 and 4 in this exact order: 1, 4. Report the first line of each page with its line number. Do not edit, search or run commands.

The provider ended that turn without reading anything. The backend
failed it at 123889 with read_evidence_missing. Neither the old pages
nor the new unverified answer qualified as current observations.

For a recognized request, the new provider projection omits the bodies
of earlier same-path single-read results while retaining metadata,
current observations, other files, instructions and stored history.
It also prevents a generic initial file preview replacing explicitly
requested offsets. No read is inferred or dispatched from the list.
A replay of messages 8872–8885 omitted the six previous bodies, retained
them locally and began with zero of two fresh observations. All six
targeted native contracts passed again.

The third checked restart retained 2,111 runs, 8,887 messages,
123,896 events and 1,253 operations. The runtime SHA-256 was
5acd03977819709475ea5f410ddc5caef8b3e842efe70a1699ae2e276ea63a0e.
Preview operation `6eba5fffbbf0a5b50d7d25f0f49f723f` returned HTTP 200.
Edit prompt restored the exact follow-up, which I verified before sending
it once in run `37f9af0976984993b54f98476f5d52d1`.

The retry read offsets 1 and 4 in order, but both receipts recorded
one line instead of three (events 123924 and 123942). Event 123980
failed the turn with `read_evidence_missing`. The guard rejected the
partial work. Successful recovery with the requested limit is still open.

The CLI audit of the session snapshot verified timing, dispatch limits
and totals for three failed turns, 12 requests and one retry. Usage was
28,378 input tokens, 1,174 output tokens and zero reported cache tokens.
Elapsed time across the three turns was 559,188 ms.

## Correcting a proposal before execution

A proposal for the named file with the wrong offset or explicit limit
now receives a tool error before dispatch. The agent can correct the
arguments within the turn. Rejections count toward a three-proposal
ceiling and never advance verification. The contract checks wrong and
corrected arguments, missing limits, exhaustion and a limit on the
answer that must not constrain a file read. All six native contracts
above passed in 57.12 seconds.

The checked restart retained 2,114 runs, 8,896 messages, 123,987 events
and 1,254 operations. Runtime SHA-256
`d94d914f5f701f62a9f37fb0971c761dd48fd16d4001b6209122a9c3bb979e07`.
The approved loopback preview operation
`df0bd7c4e7e28edc36c6c387554af593` returned HTTP 200. In the same
Edge session, Edit prompt restored the exact two-page follow-up above.
A single Send started `8af142d4609d416087513260887503b9`.

Events 124016 and 124034 recorded three lines at offsets 1 and 4,
respectively. Extracting the nested content from tool messages 8901
and 8903 and comparing it to the first and second three lines on disk
matched exactly, including whitespace. The source SHA-256 remained
`971f4c582ee010fbcccf6ab17c8d58d1eea03ee15b2f1bdca6f311b5ee72d565`.
Both proposals were correct immediately. The live turn therefore
does not prove recovery from a rejected proposal in the same turn.

Event 124074 completed the turn with zero operations. Edge showed
line 1 as `export function matchesName(name, query) {` and line 4 as
`if (trimmed === '') return true;`, matching the file apart from
indentation. The turn used 9,222 input, 405 output and zero cached
tokens over three requests in 181.4 seconds. The first request took
62.75 seconds to first token.

The Edge metrics panel and the CLI snapshot audit agreed on four turns,
three failures, one retry and 15 requests, with 37,600 input, 1,579
output and zero cached tokens (39,179 total). Elapsed time was 740,635 ms.
`Tools/check-session-usage.mjs` with `--outcomes` exited 0 and verified
timing, dispatch limits and all 15 totals. No HTTP failures were present.

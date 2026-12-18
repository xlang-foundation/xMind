# R1 and R2 — queue recovery on macOS, 2026-12-18

A single receipt could omit the reason shown by the session queue. Both now
evaluate the same preceding queue metadata. A recovered CLI or editor
request can distinguish an earlier held prompt, failed turn, changed or
unverified workspace and unavailable provider key. The receipt excludes
prompt text and attachments.

## Reproduce in external Edge

On macOS arm64, open the existing Vue benchmark C++ conversation
`53571cb5d4128b4db2d7c2fb849a1ea9` with Default access and CantorServe
`gpt-oss-120b-4080x2`. Start a no-tools question about why the mixed-sign
tests require exit 2. While it runs, queue a comment edit to intervals.mk,
then a no-tools question asking for an example of another shell exit status.
Switch to the preview conversation, verify no queue appears there, return,
cancel only the edit and reload. Only the second question remained.

| Submission | Journal outcome |
| --- | --- |
| Initial question | ecb7c543d4f44f8f91aa94308bc53aee completed |
| inbox_2f43343d2e4a4a0b8f3abe146deb01ab | Cancelled without a run ID |
| inbox_272b2b25387346149d7fc62edf08a5a8 | Claimed once by 1195cbac184eddb1c4d354d63c8d64e1, completed |

Messages 9051–9054 contain two question and answer pairs. The follow-up
used exit 1. Neither turn executed an operation. The SHA-256 of intervals.mk
remained `58504488e958092b9ae77c79c1e9e42d26af7bdb873f187a564a9269cb35431c`.

On an isolated journal snapshot, query each ID with
`xmind inbox SESSION ID --json`. Both matched the journal without content.
The session usage schema and Tools/check-session-usage.mjs --outcomes
checks passed for six turns and twelve requests. Eleven reported totals.
The two new turns used one request each and reported 2,689 and 2,899 tokens.

## Scope

All four native contracts passed in 42.82 s using
`ctest -R '^native_(session_inbox|application_cli|http_cli|web_request_queue)_contract$' --output-on-failure`.
The shared UI and editor suites passed 908 checks. Fixtures covered held
and malformed receipts and lost responses. The real Edge run exercised
normal queue recovery and cancellation. Linux, Windows and a live VS Code
host remain outside this check.

## Disconnect after confirmed cancellation

In the browser controller and VS Code host tests, queue two held prompts.
Confirm cancellation of the first by ID, then disconnect the queue list
read. Both tests failed before the fix. The browser retained the cancelled
row and the editor omitted the text recovery action. Both now remove only
the confirmed row and deliver the original text once before refreshing.
A legacy DELETE body cannot provide this confirmation. Without verified
receipts the client still requires a list refresh.

Run from the repository root with Node 26 and the existing web assets.

```sh
XMIND_BROWSER_TEST_ASSETS=.agentflow/macos-web-capability/ui node --test \
  Native/tests/application_session_usage.test.mjs \
  extensions/vscode/tests/{client,extension-host,renderer}.test.js \
  views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

911 passed. A fresh embedded xlang3 ASGI fixture served client.js and
browser.js byte-for-byte from the updated assets. The initial fixture
invocation omitted the owner field and exited before serving. The rerun
used an ephemeral fixture token. The existing UI process retained the
previous assets in memory. This disconnect was simulated in the tests,
not performed against the live Edge or editor sessions.

## Live deployment and C++ queue test

On macOS arm64, stopped the owned cinema preview in Edge and confirmed no
active runs, pending operations or queued inputs. The embedded xlang3
snapshot passed SQLite quick_check. Across restart, counts stayed at
2,187 runs, 9,056 messages, 125,191 events and 1,261 operations.
The live service on port 52337 served chat.js, layout.js, client.js and
browser.js matching 60bc1571. Restored the same preview through /server
with Default approval. Edge displayed 1,593 records on port 5173.

In the same C++ conversation with CantorServe, request one run of
`make -f intervals.mk check` without source edits. Queue a comment edit
and then a question about whether the command proves a clean rebuild.
Cancel the first row while waiting for the model. Edge displayed
“Queued prompt cancelled.” After reload only the second row remained.
The cancelled input `inbox_240055202fae47f6a92b8e9dd7e5fdf5` had no run.

Approved only /usr/bin/make with the requested arguments under Default.
Run `3b170c76c962437c9d0ac5ded5969274`, operation
`083a95fb20c7a82b8fd9fa7cb33c9987`, events 125222–125233.
Exit 0 in 1,402 ms, 2,099 stdout bytes ending in PASS 1006 interval checks,
210 stderr bytes from 15 expected input rejections. Both clang++ commands
ran. The recipe does not explicitly clean the workspace. The source,
test source and makefile hashes matched before and after the command.

Independent checks on the resulting binaries in the existing vue-benchmark
workspace at Vue revision 50aaa3c75d4caed0a73b85e870ed907a76f9ec44
passed. Reproduce from that workspace after the build.

```sh
node <<'JS'
const {spawnSync}=require('node:child_process'),assert=require('node:assert/strict');
function run(input,status,stdout,stderr=''){
const r=spawnSync('./intervals_demo',[],{input,encoding:'utf8',timeout:3000});
assert.deepEqual([r.status,r.stdout,r.stderr],[status,stdout,stderr],input)}
const t=spawnSync('./intervals_test',[],{encoding:'utf8',timeout:5000});console.log(t.status,t.stdout,t.stderr);assert.equal(t.status,0);assert.match(t.stdout,/PASS \d+ interval checks/);
for(const x of ['+-2','-+2','2147483648','-2147483649','+','-','0x10','0B10','1e3','2.5','5\0x'])run('1 '+x+'\n',2,'','invalid input\n');
run('-2147483648 +2147483647\n',0,'4294967295\n');
let seed=314;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%81)-40;
for(let n=0;n<64;n++){let input='',used=new Set;for(let k=0;k<n%14;k++){const a=rng(),b=rng();input+=a+' '+b+'\n';for(let i=a;i<b;i++)used.add(i)}run(input,0,used.size+'\n')}
console.log('76 independent CLI checks passed')
JS
```

Edge and the CLI agreed on 9,420 input, 435 output and 0 cached tokens
across two requests. The expanded rows showed 4,383/51/0 and 5,037/384/0.
Turn time was 198.5 s, including 189.6 s of model time. The longest wait
link opened request 2 with first token at 77.8 s. The next question
`inbox_cb799ef5e332432fa41e26afec686818` ran once as
`939f2e4aa5fb199b2efc8ccd73e7d415` with no tools and 3,533 tokens.
It correctly declined to infer a clean build but overlooked compilation.

## Missing compiler evidence

Ask “From the recorded make output, quote the compiler lines and identify
which binaries they rebuilt. Did you see a clean step? Use only the existing
output, no tools. If the log is unavailable, say so.” Run
`bc5b753c1dae4ccf9620ec02e29263ec` reported only intervals_test.
The full stdout starts with the intervals_demo compiler command.
Journal message 9061 supplied just the last 768 bytes from offset 1,331.

The POSIX command contract reproduced the missing line at 9.68 s and
passed in 20.76 s after including a bounded first line and exact omitted
byte count for complete successful UTF-8 workspace commands. The 768-byte
tail remains intact. Run `ctest -R '^native_posix_commands_contract$'
--output-on-failure` in the native build. The negative cases reject
expanded output for truncated, failed or mismatched captures.

After stopping the preview, the database snapshot passed quick_check.
Restarting with native SHA-256
`ab1a3eb6bef9dbcb331430ec90700c0587211b464339a6fec238321905ff40d6`
preserved 2,192 runs, 9,068 messages, 125,785 events and 1,263 operations.
Restored the preview through the same Edge session and forked immediately
before the build request into `b4e7614bbfe0740cd9722053a1237007`.

In the fork, run `79d0fc73cd474522b2cc72b29bb361d4` called make once.
Operation `9d5a8e35110ffd97ef23bd7b551611d7` exited 0 in 1,275 ms.
The full stdout and stderr matched the original command byte-for-byte.
Message 9095 now showed the first 69 bytes (the intervals_demo build),
1,262 omitted bytes, and the 768-byte tail starting at offset 1,331.
Both independent checks passed again. This tests POSIX output projection
on macOS. Windows has a separate command path. Linux execution and a
live disconnect during the cancellation refresh still need verification.

Both follow-ups ran in order without tools. Run
`726d1b50144393690659522b5d35af78` declined to infer a clean rebuild.
Run `4bc82f4b5249d808e1dd1dd92950975f` quoted both exact compiler commands
and identified both binaries. It overstated that a clean step would
necessarily have appeared. The full makefile confirms no explicit clean
step here, but an excerpt cannot rule out omitted or silent steps.

Edge Metrics and the snapshot CLI usage check agreed on 3 turns, 4
requests, 14,970 input, 751 output, 0 cached and 15,721 total tokens.
Model time was 307,614 ms of 315,490 ms elapsed, including 239,011 ms
waiting for first tokens. One process operation, no retries. The original
incomplete answer remains available in the parent conversation.

## Limits of partial output

The original follow-up inferred that cleanup would necessarily have been
printed. A complete process capture can still produce a partial model
observation. CantorServe text requests now distinguish these cases using
the matched command or validation result flags. The fixed instruction
contains no output text. It applies once per request, including retries
and questions about earlier commands.

The added regression failed before the change in 0.45 s. After the fix,
`ctest -R '^native_(posix_commands|requested_source)_contract$'
--output-on-failure` passed both tests in 20.97 s on macOS arm64.
Checked completed results, truncated captures, stdout and stderr excerpts,
historical excerpts, mismatched IDs, unrelated tools and stored text.

Native SHA-256
`aef868302b5566f91a0e9a44b763059662ddf7025c12b0cf81459d5fcf3d7a2b`.
Restart preserved 2,197 runs, 9,102 messages, 126,473 events and 1,265
operations. The snapshot passed quick_check and all four web assets
matched. Restored the cinema preview with Default approval in Edge.

In external Edge fork just before the question about the two compiler
lines. Use the same CantorServe model and prompt. In session
`6360e5c94a12297eff8d9ca0b7ce4b4d`, the contents of messages 9127–9133
matched 9093–9099, including the tool result and question.
Run `06046d62ec664a169cefc8e5c8f424cf` quoted both lines and said the
output did not demonstrate a clean rebuild. It did not repeat the claim
that a clean step would always appear. Edge showed 2,060 input, 154
output and 0 cached tokens in 48.00 s.

Ask “Can we rule out a cleanup step during this run based only on what
you saw? Give me the reason in one sentence, without using tools.”
Run `b2ee9911a4b4427caad9625efce9591f` explicitly said cleanup could
not be ruled out from the visible log. Both follow-ups had zero operations.
Edge Metrics and the CLI usage audit on a snapshot agreed on 2 turns,
2 requests, 4,288 input, 201 output, 0 cached and 4,489 total tokens.
Elapsed time was 86,079 ms with no retries. This is a single live
comparison with one model. Guidance does not guarantee model behavior.

# Send and approval recovery after the source selection change

## Setup

The [original exercise](20261215-edge-prompt-recovery.md) used the
same session and workspace. Its first recipe already verifies exact
output, including trailing blank lines. This repeat uses the original
timeout and recovered prompt with a different missing regression.
It is a recovery exercise with operator feedback, separate from any
unassisted score.

On the Mac in external Edge, use session
`3d0573ef8d9175829290c10f45999d73` and the existing vue-benchmark
workspace. Default permissions, CantorServe gpt-oss-120b-4080x2.
The build and renderer hashes are in the [upgrade record](20261218-empty-response-formats.md).
Observed model limits were 300 seconds for first output, 480 seconds
per call, 60 seconds idle and 1,800 seconds for the run. These differ
from the December 15 budgets. Do not compare speed across the builds.

| File | Starting SHA-256 |
| --- | --- |
| intervals.mk | cde47e74ada19d5fdb5f294823a97c84df87560e6c081a0b437eadae46264091 |
| intervals.cpp | e6724b578a42a1a6776bb2e464db6befb5e99db3e27b91f994f42daa9ad68c00 |
| intervals.hpp | 262cc1a11815c2bf9986c612abff61999cf7dcc5465ab2beed5cdac85f267974 |
| intervals_test.cpp | ffe1195bb9d09a29f825e0b70776f5bb62deebf85d81b8c91c9db25bbfce6fd3 |
| intervals_demo | 4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab |
| intervals_test | f99aec8b4b7520086884259bbdb84e9c1ffd8776190510730d1dd4a2d202c01d |

## Turn 43

Select failed run `b74d74a4710b44d88fb939bab3496a2c` under Run details
and click Edit prompt. Verify the restored text before pressing Send once.

> Run make -f intervals.mk check once. Report just the test count and exit status from this run. Do not edit source files.

The first snapshot with Stop, Queue and the running ID
`c0359a19cc994351b796bd7d0ea6bc6a` was available after 729 ms,
including computer use overhead. This is one sample. While waiting
for the first token I queued the following once.

> Edit intervals.mk to add a regression check that a binary-prefixed endpoint like 0b10 is rejected with exit status 2. Keep all existing checks. Run make -f intervals.mk check and report what you verified.

Reload restored the same turn and a single queued prompt. A second
reload during command approval kept operation
`7ad37abd4df8c6af369ec161feedd030` and its expiry countdown.
I approved /usr/bin/make with literal arguments -f intervals.mk check
in the benchmark directory. One execution returned 0. All six hashes
above were unchanged. Edge reported 1,006 checks and exit 0, matching
the captured output and independent execution. The expanded table
matched usage events 122178 and 122221.

| Request | Input | Output | Cached | First token | Model time |
| --- | ---: | ---: | ---: | --- | --- |
| Command | 5,287 | 48 | 0 | 82.7s | 84.1s |
| Report | 5,393 | 54 | 0 | 84.8s | 86.2s |

Edge showed 10,782 total tokens in 3m 5.2s, including approval time.

## Turn 44

Turn 43 ended at event 122226. The queue receipt
`inbox_7e1bdc79eb4647b99849effd76eb8f9d` was claimed on revision 1 by
run `5af930f2da8a2ee71255a9c5cea9e8ae` at 122227. It read intervals.mk
at 122230 before the first model request. I deliberately denied the
valid single-case proposal `807b5d348547cb8575ef112a9d4795f2` to
test a change in requirements. It made no write and ran no command.
The Makefile SHA-256 was unchanged. Edge reported one request with
5,222 input, 268 output, zero cached and 5,490 total in 1m 55.9s.

## Turn 45

Draft revision preserved the queued request and appended the following
text after I filled in the feedback.

> The proposed edit was denied. Recheck the current files and earlier actions before proposing a revised edit.
>
> Review feedback: Cover both lowercase and uppercase prefixes. Test 1 0b10 and 0B10 4 separately. Each must return exactly 2.

Run `62b7fea3850640da852cfc42586e308c` read the unmodified Makefile at
122264 before request 122266.

I denied operation `d2f9b1b375dfbf21744262b9deaba260` because it used
`1 0B10` instead of `0B10 4`. Neither proposal changed the file.
Edge showed 5,390 input, 304 output, zero cached and 5,694 total in
2m 1.3s. Draft revision repeated the entire denial notice.

## Turn 46

I removed the duplicate notice from the draft and appended this to
turn 45 with a single space before sending.

> The previous proposal put both malformed values second. For the uppercase case put the malformed value FIRST. The two exact lines of input must be `1 0b10` and `0B10 4`.

Run `06507e7c69d649d08b26383055628dfe` read the original file at
122304 before request 122306. I reloaded Edge with the updated chat.js
(SHA-256 619855dee37ffbf6742e537684880f61e60b9f926b4648768500063cd5e44e2e)
and approved edit `f1e1cf69a09d35d5d07e419ed7522910`. Removing lines
29–32 from the output stream restored the original hash. The new
Makefile SHA-256 was adf915b6767c4d72bbda225087bc4a047d92688481448660c618289e2f67fd48.

While the next request was running, I selected turn 45 and clicked
Draft revision again. The draft exactly matched turn 45 followed by
two newlines, "Additional review feedback:" and a space. I cleared
only that test draft and restored turn 46 without submitting.

I approved `589250f211a3048fa9a293d7cc67ee38` in Edge for the same
make command and directory as turn 43. The command succeeded. The
other five hashes remained unchanged after compilation.

## Independent verification

From the repository root, run the following against the reviewed files.
The last probe replaces the executable only in an in-memory recipe.
It verifies the exact bytes and checks that 0, 1 and 3 fail while 2
passes for both recipes. All eight combinations behaved as expected.

```sh
d="$PWD/.agentflow/macos-web-capability"
w="$d/vue-benchmark"
sed '29,32d' "$w/intervals.mk" | shasum -a 256
"$w/intervals_test"
node Tools/check-interval-input.mjs "$w/intervals_demo" \
  4db7ebce05c3ed5551d6eec93a5db4333bcb01249d563302e36dd81ad1444fab --binary-prefix
node - "$w/intervals.mk" <<'JS'
const assert=require('node:assert/strict');
const lines=require('node:fs').readFileSync(process.argv[2],'utf8').split('\n');
for(const pair of ['0B10 4','1 0b10']){
 const line="\t(printf '"+pair+"\\n' | ./intervals_demo); test $$? -eq 2";
 assert.equal(lines.filter(l=>l===line).length,1);
 for(const code of [0,1,2,3]){
  const input='.PHONY: probe\nprobe:\n'+line.replace('./intervals_demo','(cat; exit '+code+')')+'\n';
  const r=require('node:child_process').spawnSync('/usr/bin/make',['-s','-f','-','probe'],{input,encoding:'utf8'});
  assert.equal(r.stdout,pair+'\n');
  assert.equal(r.status,code===2?0:2);
 }
 console.log(pair,'passes only on status 2');
}
JS
```

The independent run passed 1,006 checks plus 12 valid and 31 invalid
inputs. These independent cases are separate from xMind's test count.

All 896 checks passed with the updated assets, including unchanged
feedback, changed diagnostics, slash quoting and draft preservation.

```zsh
XMIND_BROWSER_TEST_ASSETS="$d/ui" node --test extensions/vscode/tests/{client,extension-host,renderer}.test.js views/browser/tests/{classic-script,connection,controller,layout}.test.cjs
```

## Reconciliation

Expand Total 14,803 on turn 46. The final reply reported exit 0,
1,006 checks and both exact input pairs. The run completed at
event 122613 with one submission, one write and one command.

| Usage event | Input | Output | Cache | First token | Model time |
| --- | ---: | ---: | ---: | --- | --- |
| 122328 | 5,223 | 431 | 0 | 103.3s | 124.7s |
| 122353 | 5,469 | 30 | 0 | 82.2s | 83.3s |
| 122608 | 3,232 | 418 | 0 | 69.8s | 95.7s |

Edge showed 13,924 input and 879 output in 5m 38.2s including
approvals. Session metrics matched the saved history of 24 completed,
12 failed and 10 cancelled turns. Of 86 model calls, 79 had usage
receipts. These summed to 366,845 input, 11,464 output and zero cached.
The UI marked 378,309 total tokens as a lower bound. The remaining
seven requests have unknown usage. This assisted run leaves unassisted
and cross-platform qualification open.

## Locating incomplete token counts

After turn 46, reload the same session in Edge, open Metrics and
expand Incomplete token counts. The seven links below matched the CLI
in reverse chronological order. Each request lacked all three counters.

| Turn | Request | Request or turn outcome |
| --- | --- | --- |
| 42 | 1 | Cancelled turn, unconfirmed request |
| 29 | 5 | Provider HTTP error, status 400 |
| 18 | 1 | Cancelled turn, unconfirmed request |
| 12 | 2 | Provider timeout waiting for headers |
| 8 | 1 | Cancelled turn, unconfirmed request |
| 6 | 1 | Interrupted, run failed on server restart |
| 1 | 1 | Cancelled turn, unconfirmed request |

Clicking the links for turns 29 and 12 opened the matching turn and
focused the correct request, showing HTTP 400 and the timeout phase
respectively. These are recorded outcomes. Missing counts alone do
not establish provider billing, cache misses or the cause of failure.

The embedded database driver lacked a backup method. I used VACUUM
INTO to make a temporary private snapshot, served it on an ephemeral
loopback port and removed it after verification. With the same local
history and authenticated CLI, reproduce from the repository root.

```sh
session=3d0573ef8d9175829290c10f45999d73
"$XMIND" --port "$PORT" --workspace "$w" usage "$session" --limits --timing --json
node Tools/check-session-usage.mjs "$XMIND" "$PORT" "$w" "$session" --outcomes
```

Both commands exited 0. The usage document passed the version 1
schema. Check requests with missing input, output or cache or partial
input. Each summary counter reported 79 observations and partial true.
Total elapsed time was 7,706,017 ms and recorded model time was
7,337,617 ms. The browser assets for this repeat had these SHA-256 hashes.

| Asset | SHA-256 |
| --- | --- |
| chat.js | a587221cfad1d2eef86f1b5dc37abfdc61d408bb42490d87ba540686d5a132e4 |
| chat.css | 13690f22629a4c6f613f1a7e23bd22e1bbdcdf68701eea29c3fa61ea783a2bb0 |

# Full-width search and queued repair in Edge on macOS

## Baseline

Use the existing vue-benchmark workspace, cinema preview on loopback
port 5173, Default permissions and CantorServe gpt-oss-120b-4080x2.
The live site in external Edge listed 1,593 entries. Typing Bai Fan showed
one match. Pasting Ｂａｉ　Ｆａｎ (full-width Latin characters and U+3000)
showed zero. Both Node test files initially passed, 13 tests altogether.
Inventory before1619.sha covered 14,975 tracked and non-ignored files
including the nested xlang3 checkout.

## Real conversation

Session 295fa78a1bddd757f8c9637048a4972a used the Mac runtime from
[trial 1618](20261217-session-usage.md#historical-watch-compatibility-on-macos).
All prompts and approval decisions were made in Edge.

1. Ask for a regression test in cinema/filter.test.mjs and a test run,
   leaving the implementation alone. Run 367a09411c094c0c89a866f6fa8ea4a7
   attempted create_file on the existing file. The workspace refused the
   overwrite. Both the next stream and its JSON retry were empty.
2. Restate the expected match. Run cca10e3e488e45a28665e2524d582032
   failed with two empty responses. Neither attempt edited a file.
3. Ask to read the existing test file first. Run e3463d7d77914ca2926e7bfd5880ef47
   proposed a test expecting false. Deny the edit. The turn was cancelled
   and the original test file SHA-256 remained
   bf6cbfb6ec3ba81c2fefc193855c90ae7e80b23ff07da5d5c05bc3229733c04a.
4. Clarify that a full-width query should match. Run d8cc7d515b0e4045b1da0cdb6bc1e34c
   proposed six appended lines expecting true. Approve the edit. Independent
   execution of both suites gave 13 passes and one failure at line 53.
   The implementation still matched its initial SHA-256. The test file now
   had SHA-256 3c0b00f6dc94d3a53a312d1b0820627fabb94401fc465943f6587c4ad8a0c6ba.
   Approve the agent's node --test cinema/filter.test.mjs command.
   Edge showed exit 1 with 9 passes and 1 failure, actual false and expected true.
5. During request 3 of the fourth turn, queue a repair of cinema/名字 filter.mjs
   with both suites, leaving the tests intact. Reload Edge before the reply.
   The command result and one cancel control for the queued prompt returned.
   Inbox ID inbox_f6e2ab4e3e794fc6b9ae9c93f541b661.

The fourth turn completed in 4m 45s and correctly identified the failed
assertion. The queue promoted the item once to d723c42f3961c6695fc44cb566582d02.
The read receipt shows 14 lines of cinema/名字 filter.mjs. While the repair
was still pending, checking every name against itself gave 1,593 matches.
Mapping ASCII letters and digits to their full-width forms by adding
0xFEE0 and replacing ordinary spaces with U+3000 gave zero matches.

## Product changes discovered during this workflow

The renderer test for two New session clicks initially observed two posts.
Change f6916036 disables repeated creation and Send until the creation
ticket settles, including failure. It ignores stale tickets and releases
the control on disconnect. The prior draft remains associated with its
conversation. With the [embedded fixture](20261217-editor-auth.md), trial
clients1620 passed 1,040 browser and editor tests in 51.86 seconds.
The before and after manifest SHA-256 was
74f7cdd28677286f8bfe02f09a5d4ae4739584e13b4562d4a405db3142cb1336.

The first rejected create had a generic conflict with no reason in the
Activity receipt. A typed POSIX conflict now identifies an existing path
before approval or an exclusive create collision. The model receives
read-before-edit guidance and no automatic permission to overwrite.
The Activity projection accepts only the fixed target_exists code for this
message. The layout suite passed 35 checks including private text exclusion.
Trial br1621 matched 2,924 tracked inputs. The before and after inventory
SHA-256 was 075a546d760b2933d1d8af38fba430cf4bb0372912680c16ad9b08180ba4f3d5.
All eleven [native checks](20261217-session-usage.md#historical-watch-compatibility-on-macos)
passed in 48.08 seconds. This change does not fix provider empty replies.

## Independent repair checks

On run d723c42f3961c6695fc44cb566582d02, approve the replacement in
cinema/名字 filter.mjs (operation 69a83ee29189009ba2f12fc053703b85).
The model mapped full-width spaces and alphanumerics for both strings.
Its character classes contain a redundant lowercase range. This does not
change the observed behavior. The implementation SHA-256 after the edit
was 2379c876e166ce1210f1768d42d26b9459c6ee390f275ace63d852c0369e2f1a.
Only the two intended files differed from before1619.sha.

From the benchmark root, run the following independent checks.

```sh
node --test cinema/filter.test.mjs cinema/filter.invalid.test.mjs
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchesName} from './cinema/名字 filter.mjs';
const stars=JSON.parse(readFileSync('cinema/stars.json'));
const wide=s=>s.replace(/[A-Za-z0-9]/g,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0)).replace(/ /g,'\u3000');
assert.equal(stars.length,1593);
for(const {name} of stars) {
  assert.ok(matchesName(name,name));
  assert.ok(matchesName(name,wide(name)));
}
JS
```

All 14 tests passed. All 1,593 width variants matched. After reload in
external Edge, the queries Ｂａｉ　Ｆａｎ, Ｂai　Ｆan and Bai Fan each returned
a single link to Bai Fan. Clearing the field restored all 1,593 results.

## Agent result and installed Mac verification

The agent proposed node --test with the two paths above. After reviewing
the working directory and arguments, allow operation
6bfbc3ea819d71255abf37bf05013d3a. Edge displayed exit 0, 14 passes and
no failures. The final answer agreed. The repair turn took 4m 54.4s,
three requests and 11,694 tokens. Both completed turns required prior
clarification. This is a recovery case, not a first-attempt success.

Trial 1622 installed xmind SHA-256
2e5d01e6e4a91b91bcf68516805776844dc2b737f5b476fe2df79dd3fa9ae0c0
and the three changed browser scripts from f6916036 and a0a94e83 after
the session settled. The prior run, operation, event and inbox rows all
survived. Repeat the [usage and watch checks](20261217-session-usage.md#complete-edge-session-and-watch-replay)
with the session ID above. The two reports matched all 12 requests and
the Edge panel before and after the restart. Five turns included two
failures, one cancellation and two completions. There were two retries,
33,705 input, 1,734 output and 35,439 total tokens. All twelve requests
reported zero cache reads. Model time was 862,785 ms and total turn time
908,680 ms. The CLI checks left 94,943 events, 1,485 runs and 770 operations.

After restoring the preview through Edge, the full-width query still
returned one result. Double-click New session in vue-benchmark. The
composer showed Creating… and then Send. The sidebar increased from 89
to 90 sessions. The database comparison confirmed exactly one new empty
session and zero runs in it. Return to the completed conversation and
open Metrics. The fresh path-conflict message has native and renderer
coverage only. This trial did not install an updated VS Code package or
test Linux or Windows.

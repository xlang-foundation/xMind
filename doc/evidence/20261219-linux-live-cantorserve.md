# Linux ARM64 coding session through Edge and CantorServe

On December 19, 2026 Pacific, Linux xMind generated a TypeScript change
and a Node test suite. The final response reported four passes and zero
failures, matching both the command receipt and the independent rerun.
The task needed four turns. This is a recovery result, with three
failures recorded below.

## Setup and scope

- External Microsoft Edge ran on the Mac and connected to the Linux
  server through port 56385. The Linux guest ran the unified ARM64
  executable, native SQLite and embedded xlang3 from the
  [command checks](20261219-linux-command-recovery.md). The Mac's regular
  xMind service was separate. This is not Linux desktop automation.
- The diskless guest contained the Vue benchmark package.json and an
  unchanged copy of packages/shared/src/makeMap.ts at the workspace
  root. It had Node 26.12.0 and no full Vue checkout or installed Vue
  dependency tree. No changes were made to the host Vue files.
- The existing UI console test bridge had an opt-in second direction for
  this experiment. Guest connections to port 443 for serve.cantorai.com
  went only to that fixed host and port with TLS verified by the guest.
  There was no host filesystem mount. The live VM used a 25-minute
  lifetime in place of the short smoke-test watchdog. Application
  deadlines stayed unchanged. The anonymous models probe returned 401.
- In Edge, create a temporary key under xMind Vue Benchmark, choose
  CantorServe in Settings, fetch models and select GPT-OSS. Keep Default
  permissions. The key was entered in the guest UI after boot, protected
  with a guest-only key file in RAM, then revoked in the portal. A
  dashboard refresh showed Revoked. The recorded images contain no key.

## Turn ledger

| Turn | CantorServe model | Requests | Input | Output | Cached | Elapsed | Result |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | gpt-oss-120b-4080x2 | 3 | 6,063 | 290 | 0 | 149.8 s | Approved and applied the function. Empty streaming reply and empty document retry. |
| 2 | qwen3.8-27b-chat-32k | 1 | unknown | unknown | unknown | 60.0 s | Idle timeout before response headers. |
| 3 | qwen3.5-2b-code-32k | 1 | unknown | unknown | unknown | 0.4 s | HTTP 503. |
| 4 | gpt-oss-120b-4080x2 | 3 | 6,696 | 565 | 0 | 199.6 s | Generated tests, ran the approved command and reported its result. |

The Metrics tab showed four turns, eight requests, one retry and two
empty replies. Token counts were lower bounds of 12,759 input, 855
output and 13,614 total. Six requests reported zero cached input and
two had no counts. Total turn time was 409.8 seconds and model time
373.5 seconds. The two empty replies accounted for 69 output tokens.
These figures came from the visible UI. The RAM database was discarded
when the guest stopped, so no separate persisted-journal audit is claimed.

## Reproduction and findings

1. Ask for an exported makeTrimmedMap in makeMap.ts, preserving makeMap.
   Trim comma-separated keys, skip empty entries, add map.test.mjs with
   node:test coverage including __proto__, and run node --test map.test.mjs.
   Check that the first diff only appends the new function.
2. After the two empty replies, continue from the saved file in the same
   session, selecting the other models above. Their failures were
   distinct. Neither repeated the accepted edit.
3. The successful follow-up was “Create only map.test.mjs. Write a small
   node:test suite for makeTrimmedMap and makeMap imported from ./makeMap.ts.
   Test spaces, empty keys and __proto__. I will ask you to run it next.”
   Review the file and queue a follow-up to execute it. The active
   model itself proposed the command, despite the deferral. Cancel the
   duplicate queued prompt, confirm cancellation and check the literal
   command before approving once. No command executed without approval.
4. Linux ran /usr/bin/node with arguments --test and map.test.mjs in
   /tmp/vue-benchmark. The process took 468 ms and returned exit 0,
   four tests, four passes and zero failures. After disabling the
   provider bridge, a separate Node process reran the generated tests
   and another checked trimmed membership, empty-only input, case
   sensitivity, duplicate keys, __proto__, inherited toString and exact
   handling of whitespace by the original makeMap. Both returned 0.

The follow-up exposed a restriction parser gap. “I will ask you to run
it next” failed the new Mac assertion before the fix. The parser now
recognizes this standalone future request while keeping edits available.
The same assertion and negative cases passed on Mac and in the Linux
ARM64 requested_source contract. The live interaction predates that fix.

Local evidence lives under the existing macos-web-capability directory.
The experimental launch files are live771.mjs, channel771.mjs and
guest771.mjs. The image, driver, events and independent verification
log share the live1797731148 prefix. The pre-fix assertion is in
deferral774.before and the fixed Linux receipt is defer776.receipts.

| Artifact | SHA-256 |
| --- | --- |
| Input makeMap.ts | `1edafc6bdb5b18819fec2201fb4583be291ea91b09878f7b33d3ee2a02ed0dc4` |
| Edited makeMap.ts | `a3e4183fe09d41e384f2a90e42102c12729da88cb2a825ff60ad431154b465b6` |
| Generated map.test.mjs | `2fe1afc054dab72a43097ed25b0a4800a8afa10e687e1086731b6deda909bb82` |
| Independent verification log | `b11abdb7b64e184ce921aa95f37f14de49b6315c54382524d4a6bbfb6bb2e2fc` |
| Live guest image | `92a3c8c404c74a16aeb38b670820c351f3bc91da3c174fd3a919cb397bc655e4` |

After rebuilding the native targets the Mac suite passed 60/60 in 37.02
seconds (native777.log, matching before and after inventories). The
rebuilt Linux unified executable passed the Edge session, composer,
workspace, Activity and Metrics check (edge-20261220T015832Z-44579).
The running Mac service was left in place to preserve open conversations.

# Recover a failed model request after a confirmed write

When the latest eligible text-only turn fails after confirmed file
changes or commands, open **Review failure** and check **Recorded
actions**. Choose **Draft follow-up** with an empty composer. Review
the counts, original task and remaining work before choosing Send.
The button creates no request. If the composer already has a draft,
xMind keeps it. Reloading the failed turn lets the user reconstruct
the generated follow-up from recorded outcomes. This does not promise
persistence of arbitrary unsent edits through a browser reload.

The shared browser and editor renderer now offers this action for
provider transport errors and HTTP 408, 500, 502 and 504 as well as
503, provider timeouts and incomplete actions. Unresolved effects,
attachments, other sessions and older turns retain their existing
restrictions. Authentication, permission and rate limit errors remain
separate. No new auto-retry or permission grant was added.

## Procedure

Follow the [native handoff setup](20261220-repair-handoff.md) using
`resume` with Tools/check-mac-handoff.mjs or `handoff-resume` in the
private TLS section of Tools/check-linux-web.zsh. Use current UI assets
on both platforms. Edge 159.0.4402.72 runs on the Mac.

1. The native CLI requests clamp.cjs and leaves its creation pending.
   Approve that file in Edge. The controlled peer checks the actual
   written file and tool response before returning HTTP 504.
2. Check the failure and count of recorded changes. Type an unsent
   draft, click Draft follow-up and verify that text is untouched.
   Clear the composer and draft a follow-up. Check the count and task.
3. Reload at 390 by 850. Repeat the draft checks and compare the
   regenerated prompt. Verify the same session and failed run.
4. Append a read-only confirmation request and press Send. The peer
   checks the follow-up and requests read_file. Confirm the actual
   file result, final response and completed session after reload.
5. Check the journal and CLI usage for one successful creation, two
   turns with two model requests each, the original failed status
   and a completed follow-up. Run the five Node tests independently.

## Results

The original Mac run 1184 reproduced the missing button after the
504 in session f532d581750c9c39b4a462107dae187b. The updated UI passed
both cases below. The Mac Vue and xlang3 checkout hashes were unchanged.

| Case | Session | Only file operation |
| --- | --- | --- |
| Mac 1185 | 746178e39f01c94ed46b99294aaeb85c | 3922d82d3ce4e464c283bc08301f625f |
| Linux ARM64 1186 | 06eeb7bed85c0219b954e1eed546c9ec | 30361c7946278edaaafbdc0e4431b385 |

All 1,265 Mac browser and editor tests passed with zero skips (1187).
The 3,109-entry manifest and additional fixture and binary hashes
matched. The installed Mac service served renderer SHA-256
811137c9e2bea018f216d6163cfa879ea1df38caf488a0cc08f204adac4db3dc.
Edge verified the local UI after restart (1188). The native binaries
match the [origin test](20261220-origin-approval.md). The controlled
504 was an inference failure. The earlier live 504 occurred during
model discovery. Live recovery through CantorServe remains unverified.

## Lost Send acknowledgement after a write

Set `EDGE_TEST_LOST_REPLY=1` for the same Mac resume or Linux
handoff-resume exercise above. The browser driver intercepts the native
POST response through CDP, verifies the accepted ID, holds it for 1.2 s
and resets the connection. The test requires Edge to see the reset
and the first status lookup to report completion. A slow fixture that
is still running fails this timing precondition.

Linux 1194 and 1195 finished the task in the journal while Edge timed
out waiting for its answer. Mac 1196 reproduced the issue with the
delayed reset. The browser selected the completed ID and skipped
observation because there was no active run to watch. The initial
route.fetch experiment (1191) returned 401. Mac 1192 and 1193 recovered
without the deliberate delay and did not establish terminal timing.

The browser now reads a snapshot for an already terminal admission.
The updated Edge 159.0.4402.72 checks observed one POST, one connection
reset, the same accepted ID, an empty composer, the saved answer before
and after reload and a single file creation across the two turns.
The independent five project tests passed on each backend.

| Backend | Session | Recovered run |
| --- | --- | --- |
| Mac 1197 | d7d0a4ffed07fb15f76c2fe99c0b0de8 | 5f943d9da8294632a6fe8d6db6e5df7f |
| Linux ARM64 1198 | 9c6ee3ec9992360de95db6ac95045f97 | 55cff0d97cdf41419f4961540881be05 |

All 1,265 browser and editor tests passed with zero skips (1199).
The 3,109 manifest entries and 19 additional checks matched. The local
Mac service served browser.js SHA-256
adec84585ca75d326ba59680453e6c95208e8fda5ef42fbf73359ef7d04add8d
and passed the Edge startup check (1200). This used a controlled
provider and Mac Edge for both backends.

## Lost acknowledgement on failure or denial

Repeat the same resume exercise with each environment value below.
The first turn still creates clamp.cjs and fails with HTTP 504.

- `EDGE_TEST_LOST_REPLY=failed` makes the peer return HTTP 502 after
  reading the file. The selected turn must show 502 before and after
  reload, with no stale 504, private provider diagnostic or follow-up
  based on the preceding write.
- `EDGE_TEST_LOST_REPLY=denied` asks for a reversed-bounds fix. With
  the first tab's admission response held, a second tab selects the
  same run and denies the proposed edit. Only then does Edge reset
  the first response. The first tab must show the denial in the
  conversation, including after reload, without a pending approval
  or stale failure. CLI diagnostics and the single cancellation event
  must agree on permission_denied.

| Backend and case | Session | Recovered run |
| --- | --- | --- |
| Mac denial 1207 | f79aec43c92564bcd1c81a90039d67cd | c419dfce386b48bb8463f65c7838ccd0 |
| Mac failure 1208 | 2841bbabdc6a52187fdc4db1e6efee6e | a56e7938fa6a49f78adaac9777630e01 |
| Linux ARM64 denial 1209 | bfd12099edb74aaace6c42bb14a2f50c | 8d7bf7ce074a4d27a712fe1bea482321 |
| Linux ARM64 failure 1210 | ab939e38798d82f4e98da8b699d0af3d | bbcb7acc2ee64b0480d7c64d8c7286f4 |

All four cases used Edge 159.0.4402.72 on Mac. Each had one follow-up
POST, one observed connection reset, two requests per turn, one
successful creation, unchanged file contents and five passing tests.
The 3,109 manifest entries and both driver and guest input checks
matched. Mac attempts 1202–1206 exposed fixture problems including
a single-page browser context, a read-only prompt incompatible with
the proposed edit and looking for a failure card on cancellation.
Their logs remain separate from passing evidence.

In check 1211 the live UI model discovery request returned HTTP 504
after 30.47 seconds. The selected model stayed unchanged and Send
remained enabled. The controlled denial covers two tabs in one
workspace. Cross-workspace Stop and live provider recovery remain open.

## Saved HTTP failures in conversation history

The final failed request supplies the status and request duration in
history. A validated provider code can distinguish quota, concurrency,
rate limiting and model availability. A retry time is shown only for a
qualifying 429 or 503. A prior failed attempt cannot supply the reason
for a later result. Provider message bodies stay out of these summaries.

On the running Mac service, Edge 159.0.4402.72 reopened the
[real C++ request](20261220-send-during-discovery.md#mac-service-and-live-provider)
at widths 1480 and 390. History and the selected failure notice both
read “Service unavailable · HTTP 503 · Request 30.08s”. The text fit
at both widths. The view made zero run submissions and the session's
run identity, outcome, final event sequence and operation count remained
unchanged (history1289). This checks saved evidence only.

Repeat the controlled tests above with EDGE_TEST_LOST_REPLY set to
`failed`, `1` and `denied`. Require EDGE HTTP HISTORY PASS in addition to
the existing Edge and journal checks. The first activity must retain
HTTP 504 after the follow-up and reload. In the two-failure case the
second activity must retain HTTP 502. The Linux retry-time case also
requires the HTTP 503 history line to agree with the selected failure
notice and the local Retry-After time in request details on both loads.
The retry-time run recorded one inference call in session
`a970eabb4cf344a0f10ba2f51b9bd80f` (switch1288.retry-time).

The shared renderer and browser suite passed 1,270 tests with zero skips.
The Mac service served chat.js SHA-256
`f9d353a62910ad9736b3f8142ea3c77d03ba54fee73cd6b8e4cda4971c2645ba`.

| Runtime | Follow-up | Evidence stem | Session |
| --- | --- | --- | --- |
| Mac | Failed | switch1287 | b3c2f6d03ef8cdb7763edddbeb17f3f3 |
| Linux ARM64 | Failed | switch1288.handoff-resume | 0c3ca64b7649c80891a78c3ecce3df99 |
| Mac | Completed | switch1292 | 56a1c752ea82cee349a94b338aafa7a0 |
| Linux ARM64 | Completed | switch1294.handoff-resume | 96e3bcdc5bcc0af3d3ebd371c25221d6 |
| Mac | Denied | switch1293 | 997415eda44c3276943f258747d90693 |
| Linux ARM64 | Denied | switch1295.handoff-resume | 80db5a5c65ce0f7b0da8833afd129181 |

## Retry time on restored drafts

After an HTTP 429 or 503 with a valid future Retry-After, the shared
composer lets the user draft a follow-up or restore the original
prompt. It displays the local retry time and disables Send and Enter
for that draft. At expiry only the controls change. The user still
chooses whether to submit. A local timer never submits a message.

The check applies to the restored text and additional lines appended
to it in the same conversation, provider and model. Replacing or
rewriting the text, selecting a different model or using another
client creates an independent submission. This is a composer safeguard,
not enforcement of provider-wide limits. It never blocks receipt checks
or local commands. Quota exhaustion has separate guidance.

Use the native handoff procedure above with EDGE_TEST_LOST_REPLY=retry.
The controlled peer returns 503 with a 12-second wait after the actual
file creation. Trial retry1742 reproduced the enabled Send button on
the old UI. The updated test checks the restored draft, presses Enter
before the deadline and repeats after reload at 390 px. Append the
inspection request and wait for Send to become available. Confirm the
original turn is still selected, then click Send explicitly. The peer
checks the arrival time and the new read of the export. The journal
must contain exactly one creation, two turns and four model requests.

| ARM64 backend | Trial | Session |
| --- | --- | --- |
| Mac | retry1745 | bf6f6a34899e8ca1caab42d05f9d0319 |
| Linux guest | switch1746.handoff-resume | 50538fc14e4321a0da3a37d0fa44148a |

Both passed in headless Edge 159.0.4402.72 on Mac. The original 504
scenario with a dropped acknowledgement passed again in retry1747
and switch1748.handoff-resume. All 1,287 browser and editor tests
passed with zero skips in suites1744.

Repeat the [installed editor outage check](20261220-service-readiness.md#restored-editor-and-pending-work)
with 0.1.175 and EDITOR_TEST_QUEUE=restart. After cancelling both
held prompts, clear the draft and choose Edit prompt on the original
failed run. Press Enter before the controlled provider's 20-second
deadline. Check the deadline against CLI usage and verify that the
draft stays intact and the same run remains selected until Send
becomes available. Submit the independent question explicitly.
Mac editor1751 and Linux sidebar-20261220T173449Z-7604 passed.
Linux also passed rollback and uninstall. Mac used the isolated editor
profile and emitted Node DEP0169. The Linux x64 package was built only.

The Mac service initially returned an older in-memory chat.js. After
backups and an idle restart, both database counts matched and the
served script matched the tested SHA-256
`03863823c8e8365c69f044ce51cdb21d2f51f260cf970f6336a2dff987ef7673`.

## Same-line changes during Retry-After

On 0.1.176, Mac retry1783 reproduced an enabled Send button after
appending a space and another sentence to a restored follow-up during
a controlled HTTP 503 wait. The test stopped at the enabled button.
It did not send the early request.

Repeat the Edge handoff exercise with EDGE_TEST_LOST_REPLY=retry on
0.1.177. Restore the follow-up after a recorded file change, append
a same-line instruction, press Enter, replace it with an unrelated
question, then restore the text surrounded by spaces. Repeat after
reloading at 390 px width. Expect only the unrelated question to be
sendable before the deadline. Verify the original run remains selected
until an explicit submission, that the peer receives no early retry and
that the recovered answer and operation history survive reload.

| Backend | External Edge 159.0.4402.72 on Mac | Session |
| --- | --- | --- |
| macOS ARM64 | retry1788 passed | 9a5bf193c050431d4678e1923020f034 |
| Linux ARM64 guest | switch1789 passed | 1b3dbcc836375857db69a071e5f597d2 |

The composer checks for the restored text at a whitespace boundary.
It leaves the actual draft intact. A new prompt like “Buildkite status”
can still be sent during a wait for “Build”. Renderer tests cover both
429 and 503, including tabs and Unicode whitespace. This check is local
to a restored draft. It does not impose a provider-wide cooldown.

Run the installed editor procedure above with EDITOR_TEST_QUEUE=restart
and append “ Answer briefly.” after choosing Edit prompt. Confirm Enter
preserves the edited text, an independent prompt enables Send, restoring
the first prompt reactivates the wait and the journal shows only the
explicitly submitted recovery. Mac editor1790 and Linux gui1791 passed
on 0.1.177. Linux also passed rollback to 0.1.176 and uninstall.

The first suite invocation, suites1784, omitted the UI and embedded
host configuration (97 missing asset errors and 21 missing host setup
errors). For suites1787 set XMIND_BROWSER_TEST_ASSETS, HOST, MODULES,
STDLIB and PACKAGES (each with the XMIND_BROWSER_TEST_ prefix) to the
staged UI, native ASGI fixture and fixed Mac SDK directories. Run
`node --test --test-concurrency=1 extensions/vscode/tests/*.test.js views/browser/tests/*.test.cjs`.
All 1,287 passed with zero skips. The installed Mac renderer separately
passed 351 tests. Linux x64 was packaged only. The Mac service retained
both database counts across idle restart after before1792 backups.
The served chat.js matched the tested SHA-256
`50d733cfa671ecf85de7fc74235881c92fa0c8050365ce92b8a3770a4c837009`.
The separate live CantorServe readiness request returned HTTP 503 in
30.29 seconds. The deterministic recovery checks use a local peer.

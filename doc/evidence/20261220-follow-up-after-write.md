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
provider and Mac Edge for both backends. Terminal failure and
cancellation under lost acknowledgement still need separate UI checks.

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

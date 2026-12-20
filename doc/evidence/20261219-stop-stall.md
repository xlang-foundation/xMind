# Stop a stalled model request with a queued follow-up

External Edge on macOS connected to the Mac and Linux ARM64 test owners
with Default access and CantorServe gpt-oss-120b-4080x2. Both used the
[read-only startup fix](20261219-readonly-provider.md) for provider
selection. Only the Mac owner was read-only. The Linux guest retained
its usual approval gates. Neither owner required a provider URL.

| Measurement | [Linux](20261219-linux-stop-stall.receipts) | [Mac](20261219-mac-stop-stall.receipts) |
| --- | ---: | ---: |
| First visible Stop acknowledgement | 434 ms | 388 ms |
| Interrupted request elapsed | 26.394 s | 15.762 s |
| Cancelled turn elapsed | 47.181 s | 51.261 s |
| New turn elapsed | 66.593 s | 86.666 s |
| New turn input / output / cache | 1168 / 53 / 0 | 1174 / 49 / 0 |

Stop timing spans the computer-use click through the first Edge
accessibility snapshot. Linux showed Cancelling and a cancelled activity.
Mac showed the cancelled turn summary. Each single observation met the
one-second local acknowledgement target. These samples do not measure
provider-side cancellation, backend settlement latency or a percentile.

The real provider connection had returned HTTP 200. The relay withheld
further frames until the client disconnected. Each journal confirmed
one read of the same tsconfig.json, zero operations, one cancelled run
without an assistant answer or retry, one queued item claimed by the
next run and one completed answer. The original turn retained the
known 652 input, 43 output and zero cached tokens as lower bounds.
The interrupted request had no usage or first output. Both second
turns reported the correct moduleResolution value of bundler. There
was no second file read. Reload retained the two distinct results.

## Repeat

Follow the [network stall setup](20261219-network-stall.md), using
--stop-stall instead of --stall for the Linux launcher. For Mac rebuild
the test-only routing executable from the current Ninja build and append
--stop-stall to the check-mac-stall.mjs command. In this mode Mac listens
on 56386 and Linux listens on 56385. The Mac routing executable SHA-256
was 849403457b1f4dc3de3548aa044c52d5aa30bb3c7415e0f193bb4380aeed4871.
The normal Linux binary digest is in the guest receipt.

1. Start a fresh conversation on each owner. Send the first prompt once.

   > Check only the root tsconfig.json. Which target and module settings are configured? Quote the exact values. No edits or commands.

2. Wait for the file read to finish and the next model call to begin.
   Queue the following prompt once.

   > Check the root tsconfig.json instead for moduleResolution. Quote that setting in one sentence. No edits or commands.

3. Verify one queued prompt, reload, and verify the same pending work.
   Before the 60-second idle deadline, click Stop on the active turn.
   Record the time to the first visible acknowledgement. Leave the queued
   item alone. Check that the follow-up gets a distinct run ID.
4. Wait for the answer and reload. Inspect both usage summaries and the
   cancelled request. Revoke the disposable key and verify its status.
   Close the test tabs and signal the harnesses as in the network setup.
   Require the journal checks and both host checks to pass. Both passed
   here and CantorServe confirmed revocation.

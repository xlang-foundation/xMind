# Timing a failed model request in Edge

The selected failure card shows elapsed time and the UTC completion
timestamp for a recorded HTTP error. It compares the HTTP status with
the terminal failure and requires ordered start, response, finish and
failure events. Start and finish must name the same attempt. A newer
attempt clears the old timing. No provider body or request ID is needed.

## macOS ARM64

After backing up both databases and restarting the idle local runtime,
the before and after table digests matched. Reloading Vue session
765b5669 in external Edge restored the saved CantorServe HTTP 503
for run 29db9838. The journal recorded start 1797747721147 and finish
1797747751248 in Unix milliseconds, with the response between them.
The card showed “Model request took 30.10s · Finished 2026-12-20
06:22:31.248 UTC”. This was replay of a real failure. It did not
resubmit the request or establish provider recovery.

## Linux ARM64

Repeat the [cleared draft exercise](20261219-linux-edge-receipt.md#clearing-the-composer-after-lost-replies)
with --cleared and Default access. After allowing the reviewed Vue
server command, wait for the queued read to fail against the local HTTPS
fixture. Compare the selected failure card before and after reload,
stop the server on port 5179 and finish the guest journal checks.

Session fff5e558a933b3916d022ecfe736384c showed HTTP 503 and “Model
request took 0.01s · Finished 2026-12-20 06:33:48.049 UTC” both times.
The guest dropped the run and queue acknowledgments and their first
successful lookups. It verified the journal, unchanged Vue source and
clean guest exit. Archive vue-live-20261220T063311Z-4137.cpio had SHA-256
d68fef7db647935268a9fab61e18a030386188925299d9bbd4dcd13534c1a1de.

The [Mac browser and editor suite](20261219-linux-mac-streams.md)
passed 1,231 tests with no skips. Run the timing regression alone with

```sh
node --test --test-name-pattern='failed HTTP requests' extensions/vscode/tests/renderer.test.js
```

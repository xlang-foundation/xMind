# Send while a discarded model lookup is still pending

## Reproduce in Edge

Use the [Linux cleared composer exercise](20261219-linux-edge-receipt.md#clearing-the-composer-after-lost-replies)
with `--cleared-discovery`. Start with one fresh tab and wait for the
initial one-model catalogue. Before creating the conversation, open
Settings and click Fetch models once. Close while busy, reopen, check
that Fetch models is enabled and close again. Immediately start the normal
Send and Queue exercise. The second catalogue response contains a different
model and takes 12 seconds. Afterward the picker should still show
outage-test. The verifier requires the two accepted POSTs to occur between
the pending and late catalogue markers.

This test uses the guest's disposable HTTPS peer. Closing Settings retires
the local lookup and frees the command queue. An outstanding native HTTP
request can still finish. The profile controller rejects its late catalogue
and skips retries on late failure.

## Results

Linux ARM64 session bde2fa31e20b27ad3e30528393f24227 passed on the Mac
in external Edge. Both acknowledgement losses were reconciled before
the late response. The picker retained outage-test. The queued question
read tsconfig.json and recorded the intended HTTP 503. Stop retired the
server on port 5179. The guest verified an unchanged Vue source digest.

```text
VUE CATALOGUE pending 1797746913664
VUE DROPPED run POST 202
VUE DROPPED run GET 200
VUE DROPPED queue POST 202
VUE DROPPED queue GET 200
VUE CATALOGUE retired reply 1797746925665
```

The first fixture wrote a diagnostic to the framed data channel and exited
with Invalid guest frame. Diagnostics now use stderr. A second trial
completed both submissions after the delayed reply. It provided no timing
proof, so the verifier now enforces order.

On macOS the original live catalogue refresh timed out. After deployment
Edge restored conversation 765b5669 and its failed run. During a live
CantorServe lookup, closing and reopening Settings restored Fetch models
and kept gpt-oss-120b-4080x2 selected. No chat retry was sent. Both
database snapshots matched across the restart. Live model availability
remains unverified.

The Mac browser and editor suite passed 1,227 tests. The focused checks
below cover background completion, duplicate submission, dismissal,
late results, pre-dispatch discard and release of the browser queue.
The VS Code extension itself was syntax checked, with no desktop
extension-host exercise in this run.

```sh
node --test --test-name-pattern='model discovery dialog|discard before dispatch|discarded discovery cannot|discarding slow saved' extensions/vscode/tests/{renderer,provider-profile-controller}.test.js views/browser/tests/controller.test.cjs
```

## Immediate replacement and VS Code startup

Use the same guest exercise with `--cleared-refetch`. After discarding
the pending lookup, reopen Settings and click Fetch models immediately.
Wait for the two-model confirmation before Send. The replacement list
deliberately puts alternate-test first. After Stop, inspect the model
picker for alternate-test and selected outage-test, with no retired-test.

Linux ARM64 session 2ad2e26a08ad7adefc30917a584c4305 passed in Edge on
the Mac. The guest emitted these markers in order. The proxy dropped
the acknowledgements after native acceptance. The replacement marker
records the peer writing its list, not end-to-end latency.

```text
VUE CATALOGUE pending 1797747244130
VUE CATALOGUE replacement 1797747245338
VUE DROPPED run POST 202
VUE DROPPED run GET 200
VUE DROPPED queue POST 202
VUE DROPPED queue GET 200
VUE CATALOGUE retired reply 1797747256132
```

The guest verified the unchanged Vue source, one queued read with the
expected controlled 503 and process cleanup. This exercise includes
reloads to recover both acknowledgements. The same-host test below
separately checks out-of-order delivery without reloading.

On macOS run the following from the repository root.

```sh
node --test --test-name-pattern='slow saved catalogue|reopened model lookup' extensions/vscode/tests/extension-host.test.js
```

Before the change, the restored-session test timed out before admission.
After moving automatic lookup off the editor message queue, admission
reached the fixture. Its first acknowledgement had a hard-coded run ID
and xMind correctly withheld acceptance. The fixture now echoes the
actual submitted ID. The tests check the session, profile, revision and
model, native rejection of a first conversation while discovery is
pending, and a reopened lookup that finishes ahead of two older replies.
No model enrollment should occur.

All 1,230 browser and editor tests passed with the native browser fixture.
The editor checks used the VS Code host harness on macOS. They do not
verify a packaged extension or live CantorServe generation.

# Lost Send and Queue replies in Edge

External Edge on macOS drove Linux ARM64 in the local VM. The Linux xMind
binary SHA-256 was `77811633500e8d0549ab3538fd4c4c2b1e009f7f3450a86e4ea0a4585e21e5cb`.
Use the [Vue guest procedure](20261219-linux-vue-live.md#reproduction)
with `--receipt`, Default permissions and CantorServe gpt-oss-120b-4080x2.
The test proxy runs in the guest and truncates the accepted HTTP 202
reply and first successful HTTP 200 lookup for each action.

1. Send “Run node --check scripts/build.js once and report the exit code. Do not edit files.”
   Check that the draft remains visible. Click Check run and verify the
   same run ID and cleared composer.
2. While the run is active, queue “Did the syntax check pass? Answer from the previous result in one sentence. Do not use tools or run anything again.”
   Verify the retained draft, click Check queue and require one queued
   prompt and an empty composer. Refresh before granting approval.
3. Review and allow only `/usr/bin/node --check scripts/build.js` in
   `/tmp/vue-benchmark`. Wait for both replies. Reload and check history.
   Revoke the disposable credential, then stop the guest via the host
   SIGTERM handler to run the read-only journal checks.

## Observed on December 19 Pacific time

Session `67b89fb1f4debc6c778acb1aea2b705c` preserved the active run and
one queued item across refresh. The first model reply was empty. The
automatic retry reached approval. Operation `9ec508090b7c4c170115c23137c85361`
exited 0 in 429 ms. The follow-up answered “The syntax check passed with
exit code 0.” Both answers and usage remained visible after reload.

| Run | Requests | Input | Output | Cache | Time |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1bf6d6a036a84a0d8f1d90b5b2a77393 | 3 | 3354 | 93 | 0 | 72.9 s |
| 95cced8c024a206dbd2575b91e2f6574 | 1 | 1682 | 36 | 0 | 30.38 s |

Guest console `vue-live-20261220T032358Z-56968` recorded all four
interruptions, one accepted POST per action and 55 run and 48 queue
lookups including polling. SQLite confirmed exactly two user messages,
two completed runs, one claimed inbox item
`inbox_6bb91f66312b442f98057a3f4ff078fd` linked to the second run,
one approved process with matched start and completion events, complete
output and a retired process tree. Vue source digest remained unchanged.
Both guest and input integrity checks passed. CantorServe showed Revoked.

After this run the proxy gained an attempted POST counter and excluded
run list polling. On macOS Node 26.12.0, with the guest stopped,
`node --test Tools/check-receipt-fault.test.mjs` passed both loopback
tests, including detection of a duplicate rejected with HTTP 409.
The live run establishes accepted counts only. Repeat with the stricter
counter and separately exercise the Mac runtime under reply loss.

## Strict attempt counter replay

The [second guest receipt](20261219-linux-edge-retry.receipts) records
the same Linux binary and Vue digest in `vue-live-20261220T033327Z-57749`.
The setup and prompts above were unchanged. This time the proxy counted
requests before forwarding, including attempts that might fail. It
recorded one attempt and one acceptance each for Send and Queue.
There were 51 successful run lookups and 48 inbox lookups including
polling. The first successful lookup of each type was truncated.

Edge kept both drafts until their respective Check actions and recovered
run `ae017fa1c54a4e19931428c31cfd4340`. Refresh preserved one queued
prompt. After an empty streamed response, the JSON retry reached approval.
Operation `20c49ba6b5cf008012bd46317fc84f1c` ran once in 443 ms and
exited 0. Inbox item `inbox_9bdafb2e39034f1fb2708101cb5d099b` became run
`967bd011024dbc803c51e3dfcd317952`. Its answer confirmed the previous
result without another tool call.

| Edge request | Input | Output | Cache | Total | Model time |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.1 Retried | 1036 | 36 | 0 | 1072 | 22.21 s |
| 1.2 Tool | 1083 | 35 | 0 | 1118 | 21.76 s |
| 1.3 Reply | 1236 | 23 | 0 | 1259 | 22.74 s |
| 2.1 Reply | 1684 | 52 | 0 | 1736 | 32.89 s from SQLite |

The first three rows were expanded in Edge. The second turn was checked
using its single-request summary. Both summaries persisted after reload.
The first showed 3355 input, 94 output, 0 cached, 3449 total and 1m 13.2s.
The second showed 1684 input, 52 output, 0 cached, 1736 total and 32.90s.
These match the guest journal including elapsed times of 73172 and
32898 ms. The empty request contributed 1072 tokens to the first total.
CantorServe showed the temporary credential as Revoked before shutdown.
Guest and input integrity checks passed. This closes the attempt-count
gap in the first run for this scenario only.

## Clearing the composer after lost replies

This is a controlled fault test. The guest uses its own temporary HTTPS
peer, a generated test credential and no upstream provider relay. It
does not require signing in or copying a CantorServe credential. The
guest's test certificate and key are part of the private disposable
image. Trust is confined to the guest. The production endpoint is unchanged.

Use the same verified Vue base image as the live test. Stage the current
browser assets in the validation directory. Select OpenSSL with support
for req -addext. With the guest stopped, run the following on the Mac.

```sh
node --test Tools/check-receipt-fault.test.mjs
OPENSSL=/opt/homebrew/opt/openssl@3/bin/openssl zsh Tools/check-linux-vue-live.zsh \
  "$out" "$vue_stem" "$zig" "$image" "$ca_bundle" --cleared
```

Open the printed loopback URL in external Edge. Confirm outage-test,
Default permissions and /tmp/vue-benchmark. Create one new conversation.
Follow the [cleared Mac prompts and reload steps](20261219-mac-edge-receipt.md#reload-after-clearing-an-unconfirmed-send-or-queue).
Review /usr/bin/node and every argument. In this Linux scenario use the
same guest tab for the explicit stop after the controlled 503. Close the
tab after the process ends. Send TERM to the printed host PID to grade the
journal. Require both VUE CLEARED PASS and XMIND GUEST PASS.

The successful December 19 Pacific run was vue-live-20261220T053921Z-90556.
Its guest session was 0b674eb78ece25bc476905324c434371. Edge displayed
Check previous run and Check previous queue entry after separate reloads,
with the composer blank each time. The proxy dropped the first HTTP 202
and first successful lookup for both actions. It counted two run POSTs
(start and explicit stop) and one queue POST. The journal verifier checked
the exact three prompts, one approved launch, one claim tied to the second
run, the tsconfig.json digest, one failed request with HTTP 503, the stop
and process retirement. Edge showed the same 41-line read on failure.
The guest verified the source digest was unchanged. This is one passing
fault scenario. It does not qualify a successful live model answer.

| Input | SHA-256 |
| --- | --- |
| Linux xmind | e5ad8c523a819f72b9c6d77eee2e70ad19ca6f40a90a8eeae885b246bc7146f7 |
| Guest image | 245b409cd8877f4deabe5d083447e6bfbaabf3b514b825a75ea122800097b3eb |
| Vue source before and after | b89e1cc783baddaed0ec3e94d9ed6bd7e6f25bca10804c2f39c636e1b2f9f35d |

The first fixture (053726Z-90246) failed because xMind requires HTTPS.
The second (053801Z-90372) produced the visible 503 but failed the journal
check. Its test peer omitted X-Request-ID, so the transport did not record
a correlated HTTP response. The passing peer supplied a fresh 32-digit
hex ID. Both failures remain in the local validation logs.

For the Mac comparison run the same read-only checker against the real
journal, full session ID and Vue path using the launcher's Node executable.

```sh
node Tools/check-vue-cleared.mjs "$db" "$session" "$workspace"
```

It passed for session 7955e4cd on macOS. That run used live CantorServe
and an actual 503. The three proxy tests also passed on the host.

## Recording an HTTP failure without a request ID

The current --cleared scenario intentionally omits X-Request-ID again.
Run the procedure above. The Linux verifier now requires exactly one
model.http_response between the start and finish of the queued request.
Its payload must contain just the numeric status 503. The independent
usage checker requires one failed model request, no retries and unavailable
input, output, cache and first-token values. The local start and stop
turns must have no model requests.

The Mac adapter regression failed before the change with “Uncorrelated
HTTP error must emit exactly one status without headers or body”.
Run native_chat_provider_contract with CTest. It checks missing, duplicate,
malformed and reflected authorization headers and retains the original
correlated 429 test. An initial run failed because the fixture's expected
route list omitted the four new requests. After adding the expected routes
the full native Mac suite passed 60/60 in 46.29 seconds. All five tests in
Tools/check-edge-usage.test.mjs passed.

In Linux ARM64 run vue-live-20261220T054422Z-92916, Edge showed one
failed request, HTTP 503 and unknown token usage on turn two. Both
dropped submissions were recovered in session 5777c952be3aeb0ae53966216a9de5be.
VUE CLEARED PASS, unchanged source digest, guest exit zero and manifest
verification all passed. The peer was a controlled local HTTPS outage.

The live Mac session 765b5669 used CantorServe gpt-oss-120b-4080x2 after
the idle restart. Edge and the journal agreed on HTTP 503. Here the
provider supplied a request ID. The single model attempt lasted 30,125 ms
with zero retries, no first token and unknown usage. Both workspace
snapshots matched after restart. There was no successful inference.
The WinHTTP change still needs Windows execution.

| Artifact | SHA-256 |
| --- | --- |
| Mac xmind | e78a012ddfaa383f806d73bc5bbf26df89ad0264da5c517b012fe8f330120c0b |
| Linux xmind | 3f7fc91cb293442142a758f0a8d417c4f87afe4c4d6e289237a3dc912c071a53 |
| Guest image | 4ed5b32eb58b1dd76ec63f74b3da1a213d08f3f908b501ea42a9149beecc60c0 |
